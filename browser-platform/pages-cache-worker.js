/* Generated manifest is prepended at deployment. */
const CACHE='coffee-surviors-content-v1';
const pending=new Map();
const base=new URL(self.registration.scope);
const key=item=>new URL('__coffee_cache__/'+item.hash+'/'+encodeURIComponent(item.type),base).href;
async function getFile(path){
 const hash=key(FILES[path]);
 if(!pending.has(hash))pending.set(hash,loadFile(path).finally(()=>pending.delete(hash)));
 return (await pending.get(hash)).clone();
}
async function loadFile(path){
 const item=FILES[path], cache=await caches.open(CACHE);
 const hit=await cache.match(key(item));
 if(hit)return hit;
 const response=await fetch(new URL(path,base),{cache:'no-cache'});
 if(!response.ok)throw Error('Download failed: '+path);
 const bytes=await response.clone().arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==item.hash)throw Error('Version mismatch: '+path);
 await cache.put(key(item),response.clone());
 return response;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 for(const path of Object.keys(FILES).filter(p=>!p.startsWith('assets/')&&!p.startsWith('splash/')&&!p.startsWith('app-icons/')))await getFile(path);
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==base.origin||!url.pathname.startsWith(base.pathname)||event.request.headers.has('range'))return;
 const path=decodeURIComponent(url.pathname.slice(base.pathname.length))||'index.html';
 if(!Object.prototype.hasOwnProperty.call(FILES,path))return;
 event.respondWith(getFile(path));
});
self.addEventListener('message',event=>{
 if(event.data?.type!=='coffee-download-all')return;
 event.waitUntil((async()=>{
  const port=event.ports[0];let done=0;
  try{for(const path of Object.keys(FILES)){await getFile(path);port?.postMessage({done:++done,total:Object.keys(FILES).length});}port?.postMessage({complete:true});}
  catch(e){port?.postMessage({error:String(e.message)});}
 })());
});
