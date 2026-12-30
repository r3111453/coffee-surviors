/* Generated manifest is prepended at deployment. */
const CACHE='coffee-surviors-content-v1';
const paths=Object.keys(FILES);
const pending=new Map();
const base=new URL(self.registration.scope);
// Resolve the scoped directory once per worker, not once per manifest entry.
// Generated SHA-256 hex and encoded MIME are already URL-safe path segments.
const cacheRoot=new URL('__coffee_cache__/',base).href;
const key=item=>cacheRoot+item.hash+'/'+encodeURIComponent(item.type);
// A live request may use verified bytes even when Cache Storage is unavailable.
// Install and full download must still fail, including when sharing that request.
async function getFile(path,{requireStored=true,probeHTTP=requireStored?null:'only-if-cached',bulkCache,manual=false}={}){
 const hash=key(FILES[path]);
 let task=pending.get(hash);
 if(!task){
  task={path,manual,live:!requireStored};
  task.result=loadFile(path,probeHTTP,bulkCache,task).finally(()=>pending.delete(hash));
  pending.set(hash,task);
 }else if(!requireStored){
  task.live=true;
  // Pending reads share a digest and MIME type, but not necessarily a URL.
  if(path!==task.path&&lazy(path))task.preferred??=path;
 }
 const result=await task.result;
 if(requireStored&&'storageError' in result)throw result.storageError;
 return result.response;
}
// Bound silence for manual downloads and replacement installs. An update
// that stops receiving bytes should release the installing slot for a retry.
// Leave first installs and gameplay alone. Keep the original stream for cache.
async function readFile(url,path,options,task){
 const bounded=(task?.manual||task?.replacement)&&!task.live&&options.cache!=='only-if-cached'&&typeof AbortController!=='undefined';
 const controller=bounded?new AbortController():null;
 let timer,reading=false;
 function watch(){
  if(timer!==undefined)clearTimeout(timer);
  if(!task.live)timer=setTimeout(()=>{
   // A game may have joined this digest since the last chunk.
   if(!task.live)controller.abort();
  },90000);
 }
 try{
  if(controller)watch();
  const response=await fetch(url,controller?{...options,signal:controller.signal}:options);
  if(!response.ok||response.status===206){
   const error=Error('Download failed: '+path);
   if(response.status===404||response.status===410)error.missing=true;
   throw error;
  }
  const copy=response.clone();
  if(controller){
   clearTimeout(timer);
   // Older browsers without streaming support retain the header-only limit.
   if(!task.live&&copy.body?.pipeThrough&&typeof TransformStream!=='undefined'){
    reading=true;
    watch();
    const stream=copy.body.pipeThrough(new TransformStream({
     transform(chunk,sink){
      if(chunk.byteLength)watch();
      sink.enqueue(chunk);
     }
    }));
    return {response,bytes:await new Response(stream).arrayBuffer()};
   }
  }
  return {response,bytes:await copy.arrayBuffer()};
 }catch(error){
  if(!controller?.signal.aborted)throw error;
  const timeout=Error((reading?'等待下載內容逾時：':'等待伺服器回應逾時：')+path);
  timeout.timedOut=true;
  throw timeout;
 }finally{
  if(controller)clearTimeout(timer);
 }
}
async function verifiedResponse(url,path,options,task){
 const {response,bytes}=await readFile(url,path,options,task);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==FILES[path].hash){
  const error=Error('Version mismatch: '+path);
  error.mismatch=true;
  throw error;
 }
 return response;
}
const fileURL=path=>new URL(path.split('/').map(encodeURIComponent).join('/'),base);
// Build only on demand. Keep duplicate media groups, not a full reverse
// index or a scan of the entire manifest for every live miss during updates.
let duplicates;
function mediaAliases(path){
 if(!duplicates){
  const first=new Map();
  duplicates=new Map();
  for(const other of paths){
   if(!lazy(other))continue;
   const hash=FILES[other].hash;
   if(!first.has(hash))first.set(hash,other);
   else if(!duplicates.has(hash))duplicates.set(hash,[first.get(hash),other]);
   else duplicates.get(hash).push(other);
  }
 }
 const item=FILES[path],aliases=[];
 for(const other of duplicates.get(item.hash)??[]){
  if(other===path||FILES[other].type!==item.type)continue;
  aliases.push(other);
  if(aliases.length===2)break;
 }
 return aliases;
}
// Spend the existing two probes on the actual gameplay URL first. Check
// again after the first miss in case a tab joined while it was in flight.
function* orderedAliases(aliases,task){
 const first=task.preferred??aliases[0];
 if(!first)return;
 yield first;
 const second=task.preferred&&task.preferred!==first?task.preferred:aliases.find(alias=>alias!==first);
 if(second)yield second;
}
async function localAlias(path,aliases){
 for(const alias of aliases){
  try{
   return await verifiedResponse(fileURL(alias),path,{cache:'only-if-cached',mode:'same-origin'});
  }catch{
   // Missing, stale or partial. Never serve unverified bytes.
  }
 }
}
// Try the second URL only on explicit removal, never on overload or invalid bytes.
async function networkAlias(path,aliases,task){
 for(const alias of aliases){
  try{
   return await verifiedResponse(fileURL(alias),path,{cache:'no-store',mode:'same-origin',redirect:'error'},task);
  }catch(error){
   if(error.timedOut)throw error;
   if(!error.missing)return;
  }
 }
}
async function loadFile(path,probeHTTP,bulkCache,task){
 const item=FILES[path];
 let cache,readFailure;
 try{
  cache=bulkCache??await caches.open(CACHE);
  const hit=await cache.match(key(item));
  if(hit)return {response:hit};
 }catch(storageError){
  // A failed lookup is not a miss. Leave any existing entry untouched.
  readFailure={storageError};
 }
 const url=fileURL(path);
 let response;
 // A shell or media file may survive eviction only in the HTTP cache.
 // Probe locally before revalidation can replace an old tab's matching bytes.
 // Cache Storage and the HTTP cache can fail independently. The early
 // return below still prevents writes and certification after a read error.
 if(probeHTTP){
  try{
   response=await verifiedResponse(url,path,{cache:probeHTTP,mode:'same-origin'},task);
  }catch(error){
   if(error.timedOut)throw error;
   // Miss, stale bytes or unsupported cache mode. Verify the host response below.
  }
 }
 // Once a replacement is known, the host may no longer serve this tab's
 // version. Try pre-control HTTP copies before downloading different bytes.
 // Include manual downloads by this same active worker: they can share
 // a pending read with gameplay. Never probe ahead for a replacement worker.
 let aliases;
 const active=self.registration.active;
 if(!response&&probeHTTP&&active&&active===self.serviceWorker&&
    (self.registration.installing||self.registration.waiting)&&lazy(path)){
  aliases=mediaAliases(path);
  response=await localAlias(path,orderedAliases(aliases,task));
 }
 if(!response){
  // A replacement worker shares HTTP URLs with the active game. Keep
  // its last HTTP copy intact even if a hash entry was evicted. Store
  // new files only under its verified content key until activation.
  const staging=bulkCache&&active&&active!==self.serviceWorker;
  if(staging)task.replacement=true;
  try{response=await verifiedResponse(url,path,{cache:staging?'no-store':'no-cache'},task);}
  catch(error){
   if(probeHTTP&&lazy(path)){
    if(!aliases){
     aliases=mediaAliases(path);
     response=await localAlias(path,orderedAliases(aliases,task));
    }
    // A live read can join a manual download even during the local probe.
    // Check demand now. Bulk-only mismatches still need a known update.
    const replaced=error.mismatch&&active&&active===self.serviceWorker&&
     (task.live||self.registration.installing||self.registration.waiting);
    if(!response&&(error.missing||replaced))response=await networkAlias(path,orderedAliases(aliases,task),task);
   }
   if(!response)throw error;
  }
 }
 if(readFailure)return {response,...readFailure};
 try{await cache.put(key(item),response.clone());}
 catch(storageError){return {response,storageError};}
 return {response};
}
// Remember full-download mode separately from hash keys and player data.
const fullMode=new URL('__coffee_cache__/full-download-v1',base).href;
const lazy=path=>/^(assets|splash|app-icons)\//.test(path);
async function rememberFull(cache,known){
 if(known.has(fullMode))return;
 await cache.put(fullMode,new Response('1'));
 // A successful put can still leave the named cache missing the marker or
 // earlier content. Check once on opt-in, never rewrite an existing marker.
 await checkComplete(known,await caches.open(CACHE));
 if(!known.has(fullMode))throw Error('Incomplete cache: full-download-v1');
}
async function inventory(cache,known=new Set()){
 for(const request of await cache.keys())known.add(request.url);
 return known;
}
// An earlier entry can disappear while later writes still succeed. Reopen by
// name after a bulk write so a detached cache cannot certify a complete release.
async function checkComplete(known,cache){
 known.clear();
 await inventory(cache,known);
 for(const path of paths){
  if(!known.has(key(FILES[path])))throw Error('Incomplete cache: '+path);
 }
}
// Restore only a previous opt-in. A failed first download must never opt in.
// Reopen by name because the bulk handle may no longer be attached.
async function restorePreference(cache){
 if(!cache)cache=await caches.open(CACHE);
 if(!(await cache.match(fullMode)))await cache.put(fullMode,new Response('1'));
 return cache;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const shell=paths.filter(path=>!lazy(path));
 const bulkCache=shell.length?await caches.open(CACHE):null;
 // A shell write can evict a previous full-download preference before the
 // inventory. Restore it even on failure so a retry still requires all media.
 // A prior full download can outlive the worker registration.
 const full=bulkCache&&await bulkCache.match(fullMode);
 let cache;
 try{
  // Reuse verified pre-control downloads and repair unchanged shell files.
  // First install has no old worker to protect. Avoid a separate local
  // miss for every cold file, then revalidate only on failed verification.
  const probeHTTP=self.registration.active?'only-if-cached':'force-cache';
  // Pair only small, known-size files on cold install. Keep large bundles,
  // background updates and full media downloads sequential on low-end devices.
  const small=path=>FILES[path]?.size<=256*1024;
  const load=path=>getFile(path,{bulkCache,probeHTTP});
  for(let i=0;i<shell.length;i++){
   const path=shell[i];
   if(self.registration.active||!small(path)||!small(shell[i+1])){
    await load(path);
    continue;
   }
   // Never let a sibling write outlive a rejected installation.
   const pair=await Promise.allSettled([load(path),load(shell[++i])]);
   for(const result of pair)if(result.status==='rejected')throw result.reason;
  }
 }finally{
  cache=full?await restorePreference():await caches.open(CACHE);
 }
 // Verify both the shell and any repaired preference after the last write.
 const known=await inventory(cache);
 if(full&&!known.has(fullMode))throw Error('Incomplete cache: full-download-v1');
 for(const path of shell){
  if(!known.has(key(FILES[path])))throw Error('Incomplete cache: '+path);
 }
 if(!self.registration.active&&!known.has(fullMode))return;
 if(!known.has(fullMode)){
  // Earlier workers wrote no marker. Adopt only a complete set of lazy hashes.
  const assets=paths.filter(lazy);
  if(assets.length&&assets.every(path=>known.has(key(FILES[path]))))await rememberFull(cache,known);
  return;
 }
 await fillCache(cache,known,false);
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Media elements request byte slices even when all audio is available offline.
// Keep only verified whole files in Cache Storage, never partial responses.
function audioRange(path,headers){
 if(!FILES[path].type.startsWith('audio/'))return;
 const range=headers.get('range');
 // Ignore a multi-range byte request and send the verified 200 instead of
 // building multipart bodies or letting an old tab read a different release.
 if(/^bytes=/i.test(range)&&range.includes(',')){
  return getFile(path,{requireStored:false}).then(response=>response.clone());
 }
 const match=/^bytes=(\d*)-(\d*)$/i.exec(range);
 if(!match||(!match[1]&&!match[2]))return;
 const start=match[1]?Number(match[1]):null;
 const end=match[2]?Number(match[2]):null;
 if(start!==null&&end!==null&&end<start)return;
 return getFile(path,{requireStored:false}).then(async response=>{
  // Never let a resume bypass the active version. Only a matching strong
  // ETag on identity bytes can validate offsets. Otherwise restart with 200.
  const validator=headers.get('if-range');
  if(validator!==null&&(!/^"[^"]*"$/.test(validator)||
     validator!==response.headers.get('etag')||response.headers.has('content-encoding'))){
   return response.clone();
  }
  const body=await response.clone().blob();
  const size=body.size;
  const first=start===null?Math.max(0,size-end):start;
  const last=start===null||end===null?size-1:Math.min(end,size-1);
  if(first>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  // The blob is decoded. Do not copy wire encoding or the full Content-Length.
  return new Response(body.slice(first,last+1),{status:206,headers:{
   'Accept-Ranges':'bytes','Content-Type':FILES[path].type,
   'Content-Length':String(last-first+1),'Content-Range':'bytes '+first+'-'+last+'/'+size
  }});
 });
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return;
 let path;
 try{path=decodeURIComponent(url.pathname.slice(base.pathname.length))||'index.html';}
 catch{return;}
 if(!Object.prototype.hasOwnProperty.call(FILES,path))return;
 if(event.request.headers.has('range')){
  const partial=audioRange(path,event.request.headers);
  if(partial)event.respondWith(partial);
  return;
 }
 // Only fetch consumers need a private stream. Background checks discard the result.
 event.respondWith(getFile(path,{requireStored:false}).then(response=>response.clone()));
});

// One sequential download per worker, even if several tabs request it.
const listeners=new Set();
let downloading;
function notify(message){
 for(const port of listeners)port.postMessage(message);
}
// Both an install and a manual retry can lose an earlier opt-in during a
// media write. Remember it before the final inventory clears the working set.
async function fillCache(cache,known,manual){
 const total=paths.length,wasFull=known.has(fullMode);
 let done=0,changed=false,refreshed,lastReport=0;
 try{
  for(const path of paths){
   if(!manual&&!lazy(path))continue;
   const url=key(FILES[path]);
   if(!known.has(url)){
    // The host may change even before an update is discovered. For ordinary
    // active downloads use one cache-first fetch, including on a cold miss.
    // With a known replacement, probe locally before contacting the new host.
    // A full-mode install may be repairing an evicted, unchanged asset.
    // Verify the HTTP copy locally before trying the replacement host.
    let probeHTTP=manual?null:'only-if-cached';
    if(manual&&self.serviceWorker){
     const {active,waiting,installing}=self.registration;
     // A waiting worker can receive a first full-download request after
     // installation. Reuse verified HTTP bytes even if the host is offline.
     if(waiting===self.serviceWorker)probeHTTP='only-if-cached';
     else if(active===self.serviceWorker)probeHTTP=(waiting||installing)?'only-if-cached':'force-cache';
    }
    await getFile(path,{probeHTTP,bulkCache:cache,manual});
    changed=true;
    // Count every path for progress, but reopen no aliases after a successful write.
    known.add(url);
   }
   if(!manual)continue;
   ++done;
   // On slow links a batch of 32 can exceed the panel's silence limit.
   // Report only after actual progress so a stalled fetch still times out.
   const now=Date.now();
   if(done===1||done%32===0||done===total||now-lastReport>=30000){
    notify({done,total});
    lastReport=now;
   }
  }
  if(changed){
   refreshed=await caches.open(CACHE);
   await checkComplete(known,refreshed);
  }
  await rememberFull(refreshed??cache,known);
 }catch(error){
  if(wasFull)await restorePreference(refreshed);
  throw error;
 }
}
async function downloadAll(){
 try{
  const cache=await caches.open(CACHE);
  await fillCache(cache,await inventory(cache),true);
  notify({complete:true,canAudit:true});
 }catch(e){
  notify({error:String(e.message)});
 }finally{
  listeners.clear();
  downloading=undefined;
 }
}
// Separate from download listeners: a repair here could evict the waiting
// release again. Check the current manifest without fetching or writing.
async function auditDownload(port){
 try{
  const known=new Set();
  await checkComplete(known,await caches.open(CACHE));
  if(!known.has(fullMode))throw Error('Incomplete cache: full-download-v1');
  port.postMessage({complete:true});
 }catch(error){
  port.postMessage({error:String(error.message)});
 }
}
self.addEventListener('message',event=>{
 if(event.data?.type==='coffee-audit-download'&&event.ports[0]){
  event.waitUntil(auditDownload(event.ports[0]));
  return;
 }
 if(event.data?.type!=='coffee-download-all')return;
 if(event.ports[0])listeners.add(event.ports[0]);
 if(!downloading)downloading=downloadAll();
 event.waitUntil(downloading);
});
