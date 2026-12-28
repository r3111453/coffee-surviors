const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const source=readFileSync(require.resolve('../browser-platform/pages-cache-worker.js'),'utf8');

test('concurrent offline downloads share one pass, verify bytes and retry only missing assets',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const handlers={}, entries=new Map(), hits=[], network=[];
  const files={}, bodies=new Map();
  for(let i=0;i<70;i++){
    const path=i===0?'index.html':'assets/'+i+' #%.txt';
    const body='file-'+i;
    files[path]={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    bodies.set(path,body);
  }
  const cache={
    async match(key){hits.push(key);return entries.get(key)?.clone();},
    async put(key,response){entries.set(key,response);}
  };
  let broken=true;
  vm.runInNewContext(source,{
    self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
    FILES:files,URL,crypto,caches:{open:async()=>cache},
    async fetch(url){
      const path=decodeURIComponent(url.href.slice(scope.length));
      network.push(path);
      assert.ok(bodies.has(path));
      return new Response(broken&&path==='assets/35 #%.txt'?'bad':bodies.get(path));
    }
  });
  const start=messages=>new Promise(resolve=>handlers.message({
    data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
  }));
  const a=[],b=[];
  await Promise.all([start(a),start(b)]);
  assert.deepEqual(a,b);
  assert.match(a.at(-1).error,/Version mismatch/);
  assert.equal(hits.length,36);
  assert.equal(entries.size,35);
  broken=false;
  const c=[];
  await start(c);
  assert.equal(c.at(-1).complete,true);
  assert.equal(c.at(-2).done,70);
  assert.equal(network.length,71);
  assert.equal(entries.size,70);
  const load=()=>new Promise(resolve=>handlers.fetch({
    request:new Request(scope),respondWith:resolve
  })).then(r=>r.text());
  assert.deepEqual(await Promise.all([load(),load()]),['file-0','file-0']);
  assert.equal(network.length,71);
});
