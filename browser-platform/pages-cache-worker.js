/* Generated manifest is prepended at deployment. */
const CACHE='coffee-surviors-content-v1';
const paths=Object.keys(FILES);
const pending=new Map();
const base=new URL(self.registration.scope);
const key=item=>new URL('__coffee_cache__/'+item.hash+'/'+encodeURIComponent(item.type),base).href;
async function getFile(path){
 const hash=key(FILES[path]);
 if(!pending.has(hash))pending.set(hash,loadFile(path).finally(()=>pending.delete(hash)));
 return pending.get(hash);
}
async function loadFile(path){
 const item=FILES[path], cache=await caches.open(CACHE);
 const hit=await cache.match(key(item));
 if(hit)return hit;
 const response=await fetch(new URL(path.split('/').map(encodeURIComponent).join('/'),base),{cache:'no-cache'});
 if(!response.ok)throw Error('Download failed: '+path);
 const bytes=await response.clone().arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==item.hash)throw Error('Version mismatch: '+path);
 await cache.put(key(item),response.clone());
 return response;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 for(const path of paths.filter(p=>!p.startsWith('assets/')&&!p.startsWith('splash/')&&!p.startsWith('app-icons/')))await getFile(path);
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==base.origin||!url.pathname.startsWith(base.pathname)||event.request.headers.has('range'))return;
 let path;
 try{path=decodeURIComponent(url.pathname.slice(base.pathname.length))||'index.html';}
 catch{return;}
 if(!Object.prototype.hasOwnProperty.call(FILES,path))return;
 // Only fetch consumers need a private stream. Background checks discard the result.
 event.respondWith(getFile(path).then(response=>response.clone()));
});

// One sequential download per worker, even if several tabs request it.
const listeners=new Set();
let downloading;
function notify(message){
 for(const port of listeners)port.postMessage(message);
}
async function downloadAll(){
 const total=paths.length;
 let done=0;
 try{
  for(const path of paths){
   await getFile(path);
   ++done;
   if(done===1||done%32===0||done===total)notify({done,total});
  }
  notify({complete:true});
 }catch(e){
  notify({error:String(e.message)});
 }finally{
  listeners.clear();
  downloading=undefined;
 }
}
self.addEventListener('message',event=>{
 if(event.data?.type!=='coffee-download-all')return;
 if(event.ports[0])listeners.add(event.ports[0]);
 if(!downloading)downloading=downloadAll();
 event.waitUntil(downloading);
});
