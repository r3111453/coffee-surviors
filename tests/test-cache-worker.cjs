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
    async keys(){return Array.from(entries.keys(),url=>({url}));},
    async match(key){hits.push(key);return entries.get(key)?.clone();},
    async put(key,response){entries.set(key,response);}
  };
  let broken=true;
  vm.runInNewContext(source,{
    self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
    FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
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
  assert.equal(hits.length,71,'resume should not reopen the first 35 verified responses');
  const ready=[];
  await start(ready);
  assert.equal(ready.at(-1).complete,true);
  assert.equal(hits.length,71,'a complete cache needs only a key inventory');
  assert.equal(network.length,71);
  assert.equal(entries.size,71); // 70 content entries and the full-download marker
  assert.equal(await entries.get(scope+'__coffee_cache__/full-download-v1').clone().text(),'1');
  const load=()=>new Promise(resolve=>handlers.fetch({
    request:new Request(scope),respondWith:resolve
  })).then(r=>r.text());
  assert.deepEqual(await Promise.all([load(),load()]),['file-0','file-0']);
  assert.equal(network.length,71);
});

test('audio ranges share verified content and never replace the full cached body',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const handlers={},entries=new Map();
  const bytes=Buffer.from([0,255,2,3,4,5]);
  const item={hash:createHash('sha256').update(bytes).digest('hex'),type:'audio/mpeg',size:bytes.length};
  let requests=0;
  vm.runInNewContext(source,{
    self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
    FILES:{'assets/test.mp3':item},URL,Response,Headers,crypto,
    caches:{open:async()=>({
      async match(key){return entries.get(key)?.clone();},
      async put(key,response){assert.equal(response.status,200);entries.set(key,response);}
    })},
    async fetch(){
      requests++;
      return new Response(bytes,{headers:{'Content-Type':'audio/mpeg','Content-Encoding':'gzip',ETag:'"current"'}});
    }
  });
  const read=(range,extra={})=>{
    let result;
    handlers.fetch({request:new Request(scope+'assets/test.mp3',{headers:range?{Range:range,...extra}:{}}),
      respondWith(promise){result=promise;}});
    return result;
  };
  const cases=[['bytes=0-1',0,1],['bytes=2-',2,5],['bytes=-2',4,5],['bytes=4-99',4,5],['bytes=-99',0,5]];
  await Promise.all(cases.map(async([range,start,end])=>{
    const r=await read(range);
    assert.equal(r?.status,206);
    assert.equal(r.headers.get('Content-Range'),'bytes '+start+'-'+end+'/6');
    assert.equal(r.headers.get('Content-Length'),String(end-start+1));
    assert.equal(r.headers.get('Content-Type'),'audio/mpeg');
    assert.equal(r.headers.get('Content-Encoding'),null);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,end+1));
  }));
  for(const range of ['bytes=6-','bytes=-0']){
    const r=await read(range);
    assert.equal(r.status,416);
    assert.equal(r.headers.get('Content-Range'),'bytes */6');
  }
  assert.deepEqual(Buffer.from(await (await read()).arrayBuffer()),bytes);
  for(const validator of ['"old"','W/"current"','Wed, 21 Oct 2015 07:28:00 GMT']){
    const full=await read('bytes=0-1',{'If-Range':validator});
    assert.equal(full.status,200);
    assert.equal(full.headers.get('Content-Range'),null);
    assert.deepEqual(Buffer.from(await full.arrayBuffer()),bytes);
  }
  for(const range of ['bytes=-','items=1-','bytes=3-2','bytes=abc','bytes=0-1,3-4','BYTES=0-1, -2, 4-']){
    const full=await read(range,{'If-Range':'"old"'});
    assert.equal(full.status,200);
    assert.equal(full.headers.get('Content-Range'),null);
    assert.deepEqual(Buffer.from(await full.arrayBuffer()),bytes);
  }
  const cached=[...entries.values()][0];
  assert.equal((await read('bytes=1-2',{'If-Range':'"current"'})).status,200);
  cached.headers.delete('Content-Encoding');
  const resumed=await read('bytes=1-2',{'If-Range':'"current"'});
  assert.equal(resumed.status,206);
  assert.deepEqual(Buffer.from(await resumed.arrayBuffer()),bytes.subarray(1,3));
  assert.equal(requests,1);
});

test('adopt complete legacy downloads, reject interrupted lazy updates and reuse rollback bytes',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const entries=new Map(),network=[];
  const cache={
    async keys(){return [...entries.keys()].map(url=>new Request(url));},
    async match(url){return entries.get(url)?.clone();},
    async put(url,response){entries.set(url,response);}
  };
  function release(version,broken=false){
    const handlers={};
    const bodies={'index.html':'shell-'+version,'assets/map':'map-'+version,'splash/icon':'shared'};
    const files=Object.fromEntries(Object.entries(bodies).map(([path,body])=>
      [path,{hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'}]));
    vm.runInNewContext(source,{
      self:{registration:{scope,active:entries.size>0},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,{cache}){
        if(cache==='only-if-cached')throw Error('HTTP cache miss');
        const path=url.href.slice(scope.length);
        network.push(path);
        return new Response(broken&&path==='assets/map'?'truncated':bodies[path]);
      }
    });
    return {
      install:()=>new Promise(resolve=>handlers.install({waitUntil:resolve})),
      read:path=>new Promise(resolve=>handlers.fetch({
        request:new Request(scope+path),respondWith:resolve
      })).then(r=>r.text())
    };
  }
  const a=release('A');
  await a.install();
  assert.deepEqual(network.splice(0),['index.html']);
  await a.read('assets/map');
  // An incomplete cache must not opt a player into full downloads.
  await release('A2').install();
  assert.deepEqual(network.splice(0),['assets/map','index.html']);
  await a.read('splash/icon');
  // Simulate an existing complete cache without a marker on a shell-only update.
  await release('A').install();
  network.length=0;
  await assert.rejects(release('B',true).install(),/Version mismatch/);
  assert.equal(await a.read('assets/map'),'map-A');
  assert.deepEqual(network.splice(0),['index.html','assets/map']);
  const b=release('B');
  await b.install();
  assert.deepEqual(network.splice(0),['assets/map']);
  assert.equal(await b.read('assets/map'),'map-B');
  await a.install();
  assert.equal(await a.read('assets/map'),'map-A');
  assert.deepEqual(network,[]);
});

test('quota failure allows verified gameplay but cannot complete a download or install',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const handlers={},entries=new Map();
  const body='map-data',path='assets/map';
  const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
  let full=true,broken=false,requests=0;
  const cache={
    async keys(){return [...entries.keys()].map(url=>({url}));},
    async match(url){return entries.get(url)?.clone();},
    async put(url,response){
      if(full)throw new DOMException('disk full','QuotaExceededError');
      entries.set(url,response);
    }
  };
  vm.runInNewContext(source,{
    self:{registration:{scope,active:true},addEventListener(type,fn){handlers[type]=fn;}},
    FILES:{[path]:item},URL,Response,crypto,caches:{open:async()=>cache},
    async fetch(url,options){
      if(options.cache==='only-if-cached')throw TypeError('HTTP cache miss');
      requests++;
      return new Response(broken?'stale':body);
    }
  });
  const read=()=>new Promise(resolve=>handlers.fetch({
    request:new Request(scope+path),respondWith:resolve
  })).then(r=>r.text());
  const messages=[];
  const download=()=>new Promise(resolve=>handlers.message({
    data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
  }));
  const install=()=>new Promise(resolve=>handlers.install({waitUntil:resolve}));
  // Both callers share the same in-flight request but require different durability.
  const [map]=await Promise.all([read(),download()]);
  assert.equal(map,body);
  assert.equal(requests,1);
  assert.match(messages.at(-1).error,/disk full/);
  assert.equal(entries.size,0);
  broken=true;
  await assert.rejects(read(),/Version mismatch/);
  broken=false;
  entries.set(scope+'__coffee_cache__/full-download-v1',new Response('1'));
  await assert.rejects(install(),/disk full/);
  assert.equal(entries.size,1);
  full=false;
  await download();
  assert.equal(messages.at(-1).complete,true);
  assert.equal(await read(),body);
  assert.equal(requests,4);
});

for(const failure of ['open','match']){
  test('cache '+failure+' failure preserves verified online play and fails closed for offline use',async()=>{
    const scope='https://example.test/coffee-surviors/';
    const handlers={},entries=new Map();
    const body='shell-v1';
    const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/html'};
    let unavailable=true,content=body,requests=0;
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){
        if(unavailable)throw Error('match unavailable');
        return entries.get(url)?.clone();
      },
      async put(url,response){entries.set(url,response);}
    };
    vm.runInNewContext(source,{
      self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{'index.html':item},URL,Response,crypto,
      caches:{async open(){
        if(unavailable&&failure==='open')throw Error('open unavailable');
        return cache;
      }},
      async fetch(){requests++;return new Response(content);}
    });
    const read=()=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope),respondWith:resolve
    })).then(r=>r.text());
    const install=()=>new Promise(resolve=>handlers.install({waitUntil:resolve}));
    const messages=[];
    const download=()=>new Promise(resolve=>handlers.message({
      data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
    }));
    const [first,second]=await Promise.all([read(),read(),assert.rejects(install(),/unavailable/)]);
    assert.deepEqual([first,second],[body,body]);
    assert.equal(requests,1);
    await download();
    assert.match(messages.at(-1).error,/unavailable/);
    assert.equal(entries.size,0);
    content='shell-v2';
    await assert.rejects(read(),/Version mismatch/);
    unavailable=false;
    content=body;
    await download();
    assert.equal(messages.at(-1).complete,true);
    const before=requests;
    await install();
    assert.equal(await read(),body);
    assert.equal(requests,before);
  });
}

test('live assets recover only matching whole HTTP cache entries and share the verified result',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const path='assets/map',body='map-A';
  const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
  for(const scenario of ['match','miss','stale','partial','both stale']){
    const handlers={},entries=new Map(),calls=[];
    vm.runInNewContext(source,{
      self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{[path]:item},URL,Response,crypto,
      caches:{open:async()=>({
        async match(key){return entries.get(key)?.clone();},
        async put(key,response){entries.set(key,response);}
      })},
      async fetch(url,{cache,mode}){
        calls.push([url.href,cache,mode]);
        if(cache==='only-if-cached'){
          if(scenario==='miss')throw TypeError('cache miss');
          if(scenario==='partial')return new Response(body,{status:206});
          return new Response(scenario==='match'?body:'map-B');
        }
        return new Response(scenario==='both stale'?'map-B':body);
      }
    });
    const read=()=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope+path),respondWith:resolve
    })).then(response=>response.text());
    if(scenario==='both stale'){
      await assert.rejects(read(),/Version mismatch/);
      assert.equal(entries.size,0);
    }else{
      assert.deepEqual(await Promise.all([read(),read()]),[body,body]);
      assert.equal(entries.size,1);
      assert.equal(await read(),body);
    }
    const expected=[[scope+path,'only-if-cached','same-origin']];
    if(scenario!=='match')expected.push([scope+path,'no-cache',undefined]);
    assert.deepEqual(calls,expected);
  }
});

test('active full download preserves pre-control media before and after update discovery',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const path='assets/map',body='map-A';
  const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
  for(const scenario of ['active','waiting','waiting hit','waiting refresh','normal','refresh','reject','stale','quota']){
    const handlers={},entries=new Map(),calls=[],messages=[];
    const active={},waiting=['normal','refresh','reject'].includes(scenario)?null:{};
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(key){return entries.get(key)?.clone();},
      async put(key,response){
        if(scenario==='quota')throw Error('storage full');
        entries.set(key,response);
      }
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active,waiting},serviceWorker:scenario.startsWith('waiting')?waiting:active,
        addEventListener(type,fn){handlers[type]=fn;}},
      FILES:scenario==='reject'?{[path]:item,'assets/twin':item}:{[path]:item},URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,{cache}){
        calls.push(cache);
        if(url.href===scope+'assets/twin'&&cache==='no-store')return new Response(body);
        if(scenario.startsWith('waiting')){
          if(cache==='only-if-cached')return new Response(scenario==='waiting hit'?body:'stale');
          return new Response(scenario==='waiting refresh'?body:'map-B');
        }
        if(cache==='force-cache'&&scenario==='normal')return new Response(body);
        if(cache==='no-cache'&&scenario==='refresh')return new Response(body);
        return new Response(cache==='only-if-cached'&&scenario!=='stale'&&scenario!=='reject'?body:'map-B');
      }
    });
    await new Promise(resolve=>handlers.message({
      data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
    }));
    if(scenario==='normal'||scenario==='refresh'){
      assert.equal(messages.at(-1).complete,true);
      assert.equal(entries.size,2);
      assert.deepEqual(calls,scenario==='normal'?['force-cache']:['force-cache','no-cache']);
    }else if(scenario==='reject'){
      assert.match(messages.at(-1).error,/Version mismatch/);
      assert.equal(entries.size,0);
      assert.deepEqual(calls,['force-cache','no-cache','only-if-cached']);
    }else if(scenario==='waiting hit'||scenario==='waiting refresh'){
      assert.equal(messages.at(-1).complete,true);
      assert.equal(entries.size,2);
      assert.deepEqual(calls,scenario==='waiting hit'?['only-if-cached']:['only-if-cached','no-store']);
    }else if(scenario==='active'){
      assert.equal(messages.at(-1).complete,true);
      assert.equal(entries.size,2);
      assert.deepEqual(calls,['only-if-cached']);
    }else if(scenario==='quota'){
      assert.match(messages.at(-1).error,/storage full/);
      assert.equal(entries.size,0);
    }else{
      assert.match(messages.at(-1).error,/Version mismatch/);
      assert.equal(entries.size,0);
      assert.deepEqual(calls,scenario==='stale'?['only-if-cached','no-cache']:['only-if-cached','no-store']);
    }
  }
});

for(const phase of ['download','update']){
  test(phase+' checks each new digest and media type once per pass',async()=>{
    const scope='https://example.test/coffee-surviors/';
    const handlers={},entries=new Map(),reads=[],writes=[],messages=[];
    const hash=createHash('sha256').update('same').digest('hex');
    const marker=scope+'__coffee_cache__/full-download-v1';
    if(phase==='update')entries.set(marker,new Response('1'));
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){reads.push(url);return entries.get(url)?.clone();},
      async put(url,response){writes.push(url);entries.set(url,response);}
    };
    const files={
      'assets/a.txt':{hash,type:'text/plain'},
      'assets/a.bin':{hash,type:'application/octet-stream'},
      'splash/copy.txt':{hash,type:'text/plain'}
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active:true},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(){return new Response('same');}
    });
    if(phase==='update')await new Promise(resolve=>handlers.install({waitUntil:resolve}));
    else{
      await new Promise(resolve=>handlers.message({
        data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
      }));
      assert.equal(messages.at(-2).done,3);
      assert.equal(messages.at(-1).complete,true);
    }
    assert.equal(reads.length,2);
    assert.equal(new Set(reads).size,2);
    assert.deepEqual(writes.filter(url=>url!==marker),reads);
    const alias=await new Promise(resolve=>handlers.fetch({
      request:new Request(scope+'splash/copy.txt'),respondWith:resolve
    }));
    assert.equal(await alias.text(),'same');
  });
}

for(const phase of ['download','update']){
  test(phase+' detects disappearing cache entries and resumes with bounded cache opens',async()=>{
    const scope='https://example.test/coffee-surviors/';
    const marker=scope+'__coffee_cache__/full-download-v1';
    const handlers={},entries=new Map(),messages=[],network=[];
    if(phase==='update')entries.set(marker,new Response('1'));
    const files={};
    for(let i=0;i<40;i++){
      const path='assets/'+i;
      files[path]={hash:createHash('sha256').update(path).digest('hex'),type:'text/plain'};
    }
    let opens=0,drop=true;
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url)?.clone();},
      async put(url,response){
        entries.set(url,response);
        if(drop&&url.includes(files['assets/39'].hash)){
          drop=false;
          entries.delete(scope+'__coffee_cache__/'+files['assets/0'].hash+'/text%2Fplain');
        }
      }
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active:true},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>{opens++;return cache;}},
      async fetch(url){
        const path=url.href.slice(scope.length);
        network.push(path);
        return new Response(path);
      }
    });
    const run=()=>new Promise(resolve=>phase==='update'?handlers.install({waitUntil:resolve}):handlers.message({
      data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
    }));
    if(phase==='update')await assert.rejects(run(),/Incomplete cache/);
    else{
      await run();
      assert.match(messages.at(-1).error,/Incomplete cache/);
      assert.equal(entries.has(marker),false);
    }
    assert.equal(opens,2,'one bulk handle and a fresh final inventory');
    assert.equal(network.length,40);
    network.length=0;
    await run();
    assert.deepEqual(network,['assets/0']);
    assert.equal(entries.size,41);
    if(phase==='download')assert.equal(messages.at(-1).complete,true);
    opens=0;
    await run();
    assert.equal(opens,1,'no second scan for an already complete cache');
  });
}

for(const active of [false,true]){
  test((active?'update':'first install')+' checks the named cache after shell writes and retries only missing files',async()=>{
    const scope='https://example.test/coffee-surviors/';
    const handlers={},entries=new Map(),network=[];
    const paths=['index.html','app.js','style.css','assets/map'];
    const files=Object.fromEntries(paths.map(path=>[path,{
      hash:createHash('sha256').update(path).digest('hex'),type:'text/plain'
    }]));
    let opens=0,drop=true;
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url)?.clone();},
      async put(url,response){
        entries.set(url,response);
        if(drop&&url.includes(files['style.css'].hash)){
          drop=false;
          entries.delete(entries.keys().next().value);
        }
      }
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>{opens++;return cache;}},
      async fetch(url){
        const path=url.href.slice(scope.length);
        network.push(path);
        return new Response(path);
      }
    });
    const install=()=>new Promise(resolve=>handlers.install({waitUntil:resolve}));
    await assert.rejects(install(),/Incomplete cache: index.html/);
    assert.deepEqual(network.splice(0),paths.slice(0,3));
    assert.equal(opens,2,'one shared shell handle and one fresh inventory');
    await install();
    assert.deepEqual(network,['index.html']);
    assert.equal(entries.size,3);
    assert.equal(opens,4);
  });
}

for(const loss of ['marker','asset']){
  test('full download rechecks '+loss+' loss on marker write and avoids redundant writes',async()=>{
    const scope='https://example.test/coffee-surviors/';
    const marker=scope+'__coffee_cache__/full-download-v1';
    const hash=createHash('sha256').update('map').digest('hex');
    const asset=scope+'__coffee_cache__/'+hash+'/text%2Fplain';
    const entries=new Map(),handlers={},messages=[];
    let writes=0,requests=0;
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url)?.clone();},
      async put(url,response){
        entries.set(url,response);
        if(url===marker&&++writes===1)entries.delete(loss==='marker'?marker:asset);
      }
    };
    vm.runInNewContext(source,{
      self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{'assets/map':{hash,type:'text/plain'}},URL,Response,crypto,
      caches:{open:async()=>cache},fetch:async()=>{requests++;return new Response('map');}
    });
    const run=()=>new Promise(resolve=>handlers.message({
      data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
    }));
    await run();
    assert.match(messages.at(-1).error,/Incomplete cache/);
    assert.ok(!messages.some(m=>m.complete));
    await run();
    assert.equal(messages.at(-1).complete,true);
    assert.ok(entries.has(marker)&&entries.has(asset));
    await run();
    assert.equal(messages.at(-1).complete,true);
    assert.equal(requests,loss==='marker'?1:2);
    assert.equal(writes,loss==='marker'?2:1);
  });
}

test('full-mode update restores a marker lost while writing new media',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const marker=scope+'__coffee_cache__/full-download-v1';
  const hash=createHash('sha256').update('map').digest('hex');
  const entries=new Map([[marker,new Response('1')]]),handlers={};
  let drop=true;
  const cache={
    async keys(){return [...entries.keys()].map(url=>({url}));},
    async match(url){return entries.get(url)?.clone();},
    async put(url,response){
      entries.set(url,response);
      if(drop){entries.delete(marker);drop=false;}
    }
  };
  vm.runInNewContext(source,{
    self:{registration:{scope,active:true},addEventListener(type,fn){handlers[type]=fn;}},
    FILES:{'assets/map':{hash,type:'text/plain'}},URL,Response,crypto,
    caches:{open:async()=>cache},fetch:async()=>new Response('map')
  });
  await new Promise(resolve=>handlers.install({waitUntil:resolve}));
  assert.equal(entries.size,2);
  assert.equal(await entries.get(marker).text(),'1');
});

for(const active of [true,false])for(const failure of ['none','shell','media','repair']){
  test((active?'update':'re-registration')+' shell writes cannot silently disable full mode, interruption: '+failure,async()=>{
    const scope='https://example.test/coffee-surviors/';
    const marker=scope+'__coffee_cache__/full-download-v1';
    const entries=new Map([[marker,new Response('1')]]),handlers={},network=[];
    const files=Object.fromEntries(['index.html','app.js','assets/map'].map(path=>[path,{
      hash:createHash('sha256').update(path).digest('hex'),type:'text/plain'
    }]));
    const loseRepair=failure==='repair';
    let broken=failure==='shell'?'app.js':failure==='media'?'assets/map':'';
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url)?.clone();},
      async put(url,response){
        entries.set(url,response);
        if(url.includes(files['index.html'].hash)||(loseRepair&&url===marker))entries.delete(marker);
      }
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url){
        const path=url.href.slice(scope.length);
        network.push(path);
        return new Response(path===broken?'interrupted':path);
      }
    });
    const install=()=>new Promise(resolve=>handlers.install({waitUntil:resolve}));
    if(loseRepair){
      await assert.rejects(install(),/Incomplete cache: full-download-v1/);
      assert.deepEqual(network,['index.html','app.js']);
      return;
    }
    if(broken){
      await assert.rejects(install(),/Version mismatch/);
      assert.ok(entries.has(marker),'retry must retain the prior opt-in');
      network.length=0;
      broken='';
    }
    await install();
    assert.deepEqual(network,Object.keys(files).slice(failure==='none'?0:failure==='shell'?1:2));
    assert.ok(entries.has(marker));
    assert.equal(entries.size,4);
  });
}

for(const phase of ['install','download']){
  for(const failure of ['digest','inventory']){
    test(phase+' retains prior offline preference after media loss and '+failure+' failure',async()=>{
      const scope='https://example.test/coffee-surviors/';
      const marker=scope+'__coffee_cache__/full-download-v1';
      const entries=new Map([[marker,new Response('1')]]),handlers={},network=[],messages=[];
      const files=Object.fromEntries(['assets/a','assets/b'].map(path=>[path,{
        hash:createHash('sha256').update(path).digest('hex'),type:'text/plain'
      }]));
      let interrupted=true;
      const cache={
        async keys(){return [...entries.keys()].map(url=>({url}));},
        async match(url){return entries.get(url)?.clone();},
        async put(url,response){
          entries.set(url,response);
          if(interrupted&&url.includes(files['assets/a'].hash))entries.delete(marker);
          if(interrupted&&failure==='inventory'&&url.includes(files['assets/b'].hash))entries.delete(url);
        }
      };
      vm.runInNewContext(source,{
        self:{registration:{scope,active:true},addEventListener(type,fn){handlers[type]=fn;}},
        FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
        async fetch(url,{cache}){
          if(cache==='only-if-cached')throw Error('HTTP cache miss');
          const path=url.href.slice(scope.length);
          network.push(path);
          return new Response(interrupted&&failure==='digest'&&path==='assets/b'?'bad':path);
        }
      });
      const install=()=>new Promise(resolve=>handlers.install({waitUntil:resolve}));
      const error=failure==='digest'?/Version mismatch/:/Incomplete cache/;
      if(phase==='install')await assert.rejects(install(),error);
      else{
        await new Promise(resolve=>handlers.message({
          data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
        }));
        assert.match(messages.at(-1).error,error);
        assert.ok(!messages.some(m=>m.complete));
      }
      assert.ok(entries.has(marker),'next install must still require missing media');
      assert.deepEqual(network.splice(0),Object.keys(files));
      interrupted=false;
      await install();
      assert.deepEqual(network,['assets/b']);
      assert.equal(entries.size,3);
    });
  }
}

for(const scenario of ['live','staging','manual','manual staging','stale','partial','limit']){
  test('recover pre-control aliases only from matching local media: '+scenario,async()=>{
    const scope='https://example.test/coffee-surviors/';
    const body='old map',item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    const files={'assets/map':item,'build/copy':item,'assets/icon':{...item,type:'image/png'},
      'assets/other':{...item,hash:'different'},'assets/first':item,'splash/a #%.txt':item,'assets/third':item};
    const active={},handlers={},entries=new Map(),calls=[],messages=[];
    const cache={
      async match(key){return entries.get(key)?.clone();},
      async put(key,response){entries.set(key,response);},
      async keys(){return [...entries.keys()].map(url=>({url}));}
    };
    if(scenario.startsWith('manual')){
      entries.set(scope+'__coffee_cache__/'+item.hash+'/image%2Fpng',new Response(body));
      entries.set(scope+'__coffee_cache__/different/text%2Fplain',new Response('other'));
    }
    vm.runInNewContext(source,{
      self:{registration:{scope,active,...(scenario.endsWith('staging')?{installing:{}}:{waiting:{}})},
        serviceWorker:active,addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,{cache,mode}){
        const path=url.href.slice(scope.length);
        calls.push([path,cache,mode]);
        if(path==='assets/map'&&cache==='no-cache')return new Response('new map');
        if(path==='splash/a%20%23%25.txt'&&scenario!=='limit'){
          return new Response(scenario==='stale'?'new map':body,{status:scenario==='partial'?206:200});
        }
        if(path==='assets/third')return new Response(body);
        throw TypeError('miss');
      }
    });
    const read=()=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope+'assets/map'),respondWith:resolve
    })).then(r=>r.text());
    if(scenario.startsWith('manual')){
      await new Promise(resolve=>handlers.message({
        data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
      }));
      assert.equal(messages.at(-1).complete,true);
      assert.equal(await read(),body);
    }else if(scenario==='live'||scenario==='staging'){
      assert.deepEqual(await Promise.all([read(),read()]),[body,body]);
      assert.equal(await read(),body);
    }else{
      await assert.rejects(read(),/Version mismatch: assets\/map/);
      assert.equal(entries.size,0);
    }
    assert.deepEqual(calls,[
      ['assets/map','only-if-cached','same-origin'],
      ['assets/first','only-if-cached','same-origin'],['splash/a%20%23%25.txt','only-if-cached','same-origin'],
      // Waiting replacement and no usable local copy: one bounded network attempt.
      ...(['stale','partial','limit'].includes(scenario)?[['assets/map','no-cache',undefined],['assets/first','no-store','same-origin']]:[])
    ]);
  });
}

for(const failure of ['open','match']){
  test('media survives '+failure+' failure offline without writes or accepting stale HTTP bytes',async()=>{
    const scope='https://example.test/coffee-surviors/';
    const path='assets/map',body='map-A',handlers={};
    const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    let writes=0,network=0,local=body;
    vm.runInNewContext(source,{
      self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{[path]:item},URL,Response,crypto,
      caches:{async open(){
        if(failure==='open')throw Error('open unavailable');
        return {async match(){throw Error('match unavailable');},async put(){writes++;}};
      }},
      async fetch(url,{cache,mode}){
        if(cache!=='only-if-cached'){network++;throw TypeError('offline');}
        assert.equal(mode,'same-origin');
        return new Response(local);
      }
    });
    const read=()=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope+path),respondWith:resolve
    })).then(r=>r.text());
    assert.equal(await read(),body);
    assert.equal(network,0);
    local='map-B';
    await assert.rejects(read(),/offline/);
    assert.equal(network,1);
    assert.equal(writes,0);
  });
}

test('full-mode install repairs missing media locally and never replaces stale HTTP bytes',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const marker=scope+'__coffee_cache__/full-download-v1';
  const path='assets/terrain.png';
  const hash=createHash('sha256').update('new').digest('hex');
  const target=scope+'__coffee_cache__/'+hash+'/image%2Fpng';
  for(const scenario of ['hit','stale','corrupt']){
    const handlers={},calls=[],entries=new Map([[marker,new Response('1')]]);
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url)?.clone();},
      async put(url,response){entries.set(url,response);}
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active:{}},serviceWorker:{},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{[path]:{hash,type:'image/png'}},URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,options){
        calls.push([url.href,options.cache,options.mode]);
        if(options.cache==='only-if-cached')return new Response(scenario==='hit'?'new':'old');
        return new Response(scenario==='stale'?'new':'broken');
      }
    });
    const install=new Promise(resolve=>handlers.install({waitUntil:resolve}));
    if(scenario==='corrupt'){
      await assert.rejects(install,/Version mismatch/);
      assert.equal(entries.has(target),false);
    }else{
      await install;
      assert.equal(await entries.get(target).text(),'new');
    }
    const expected=[[scope+path,'only-if-cached','same-origin']];
    if(scenario!=='hit')expected.push([scope+path,'no-store',undefined]);
    assert.deepEqual(calls,expected);
    assert.ok(entries.has(marker));
  }
});

test('shell install verifies pre-control bytes and preserves active HTTP copies on replacement',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const path='build/main.js';
  const hash=createHash('sha256').update('current').digest('hex');
  const target=scope+'__coffee_cache__/'+hash+'/text%2Fjavascript';
  for(const active of [null,{}])for(const scenario of ['hit','miss','stale','partial','corrupt']){
    const handlers={},calls=[],entries=new Map();
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url)?.clone();},
      async put(url,response){entries.set(url,response);}
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active},serviceWorker:{},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{[path]:{hash,type:'text/javascript'}},URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,{cache,mode}){
        calls.push([url.href,cache,mode]);
        if(cache==='force-cache'||cache==='only-if-cached'){
          if(scenario==='miss'&&active)throw TypeError('local miss');
          if(scenario==='partial')return new Response('current',{status:206});
          return new Response(['hit','miss'].includes(scenario)?'current':'previous');
        }
        return new Response(scenario==='corrupt'?'broken':'current');
      }
    });
    const install=new Promise(resolve=>handlers.install({waitUntil:resolve}));
    if(scenario==='corrupt'){
      await assert.rejects(install,/Version mismatch/);
      assert.equal(entries.size,0);
    }else{
      await install;
      assert.equal(await entries.get(target).text(),'current');
    }
    const expected=[[scope+path,active?'only-if-cached':'force-cache','same-origin']];
    if(scenario!=='hit'&&(scenario!=='miss'||active))expected.push([scope+path,active?'no-store':'no-cache',undefined]);
    assert.deepEqual(calls,expected);
  }
});

for(const scenario of ['missing','gone','partial','wrong','busy','offline','two missing','two gone','all missing','last stale','last partial','alias busy']){
  test('bounded same-origin media fallback: '+scenario,async()=>{
    const scope='https://example.test/coffee-surviors/';
    const body='verified',item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    const files={'assets/map':item,'build/copy':item,'assets/icon':{...item,type:'image/png'},
      'assets/unrelated':{...item,hash:'other'},'assets/a #.txt':item,'assets/b':item,'assets/c':item};
    const handlers={},entries=new Map(),network=[];
    const cache={
      async match(key){return entries.get(key)?.clone();},
      async put(key,response){entries.set(key,response);}
    };
    vm.runInNewContext(source,{
      self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,{cache,mode,redirect}){
        if(cache==='only-if-cached')throw TypeError('local miss');
        network.push([url.href.slice(scope.length),cache,mode,redirect]);
        if(scenario==='offline')throw TypeError('offline');
        if(network.length===1)return new Response('',{status:scenario==='busy'?503:scenario==='gone'?410:404});
        if(network.length===2&&scenario==='alias busy')return new Response('',{status:503});
        if(scenario==='all missing'||(network.length===2&&/^(two |last )/.test(scenario)))
          return new Response('',{status:scenario==='two gone'?410:404});
        if(scenario==='last stale')return new Response('changed');
        if(scenario==='last partial')return new Response(body,{status:206});
        return new Response(scenario==='wrong'?'different':body,{status:scenario==='partial'?206:200});
      }
    });
    const read=()=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope+'assets/map'),respondWith:resolve
    })).then(r=>r.text());
    if(['missing','gone','two missing','two gone'].includes(scenario)){
      assert.deepEqual(await Promise.all([read(),read()]),[body,body]);
      assert.equal(await read(),body);
      assert.equal(entries.size,1);
    }else{
      await assert.rejects(read(),scenario==='offline'?/offline/:/Download failed: assets\/map/);
      assert.equal(entries.size,0);
    }
    const expected=[['assets/map','no-cache',undefined,undefined]];
    if(!['busy','offline'].includes(scenario))expected.push(['assets/a%20%23.txt','no-store','same-origin','error']);
    if(/^(two |all |last )/.test(scenario))expected.push(['assets/b','no-store','same-origin','error']);
    assert.deepEqual(network,expected);
  });
}

for(const mode of ['cold','upgrade','failure']){
  test('bound small shell pairs to first install and drain before rejection: '+mode,async()=>{
    const scope='https://example.test/coffee-surviors/';
    const handlers={},entries=new Map(),calls=[];
    const bodies=['a','b','large','unknown','c','d','assets/map'];
    const files=Object.fromEntries(bodies.map(path=>[path,{
      hash:createHash('sha256').update(path).digest('hex'),type:'text/plain',
      size:path==='large'?300000:path==='unknown'?undefined:1
    }]));
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url);},
      async put(url,response){entries.set(url,response);}
    };
    let release;
    const held=new Promise(resolve=>{release=resolve;});
    vm.runInNewContext(source,{
      self:{registration:{scope,active:mode==='upgrade'},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:files,URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url){
        const path=url.href.slice(scope.length);
        calls.push([path,entries.size]);
        if(path==='a')await held;
        if(path==='b'&&mode==='failure')throw Error('interrupted');
        return new Response(path);
      }
    });
    let settled=false;
    const install=new Promise(resolve=>handlers.install({waitUntil:resolve})).finally(()=>{settled=true;});
    install.catch(()=>{});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(settled,false);
    // A failed force-cache probe is retried once with no-cache.
    const expected={upgrade:['a'],cold:['a','b'],failure:['a','b','b']};
    assert.deepEqual(calls,expected[mode].map(path=>[path,0]));
    release();
    if(mode==='failure'){
      await assert.rejects(install,/interrupted/);
      assert.equal(entries.size,1);
      assert.equal(calls.some(([path])=>path!=='a'&&path!=='b'),false);
    }else{
      await install;
      assert.deepEqual(calls.map(([path])=>path),bodies.slice(0,-1));
      assert.deepEqual(calls.slice(2).map(([,size])=>size),mode==='upgrade'?[2,3,4,5]:[2,3,4,4]);
    }
  });
}

for(const scenario of ['waiting','staging','undiscovered','installing','wrong sibling','partial sibling']){
  test('changed media with no local copy: '+scenario,async()=>{
    const scope='https://example.test/coffee-surviors/',body='map A';
    const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    const active={},installing=scenario==='staging'?{}:null;
    const waiting=scenario==='undiscovered'||installing?null:{},handlers={},entries=new Map(),network=[];
    vm.runInNewContext(source,{
      self:{registration:{scope,active,waiting,installing},serviceWorker:scenario==='installing'?{}:active,
        addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{'assets/map':item,'assets/twin':item,'assets/extra':item},URL,Response,crypto,
      caches:{open:async()=>({
        async match(key){return entries.get(key)?.clone();},
        async put(key,response){entries.set(key,response);}
      })},
      async fetch(url,{cache,mode,redirect}){
        if(cache==='only-if-cached')throw TypeError('miss');
        network.push([url.href.slice(scope.length),cache,mode,redirect]);
        if(network.length===1)return new Response('map B');
        return new Response(scenario==='wrong sibling'?'map B':body,{status:scenario==='partial sibling'?206:200});
      }
    });
    const read=()=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope+'assets/map'),respondWith:resolve
    })).then(r=>r.text());
    if(scenario==='waiting'||scenario==='staging'||scenario==='undiscovered'){
      assert.deepEqual(await Promise.all([read(),read()]),[body,body]);
      assert.equal(await read(),body);
      assert.equal(entries.size,1);
    }else{
      await assert.rejects(read(),/Version mismatch: assets\/map/);
      assert.equal(entries.size,0);
    }
    const expected=[['assets/map','no-cache',undefined,undefined]];
    if(scenario!=='installing')expected.push(['assets/twin','no-store','same-origin','error']);
    assert.deepEqual(network,expected);
  });
}

for(const scenario of ['joined','stale','quota','busy']){
  test('live map joins a manual download before update discovery: '+scenario,async()=>{
    const scope='https://example.test/coffee-surviors/',body='map A';
    const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    const active={},handlers={},entries=new Map(),calls=[],messages=[];
    let release,entered;
    const gate=new Promise(resolve=>{release=resolve;});
    const started=new Promise(resolve=>{entered=resolve;});
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(key){return entries.get(key)?.clone();},
      async put(key,response){
        if(scenario==='quota')throw Error('storage full');
        entries.set(key,response);
      }
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active},serviceWorker:active,addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{'assets/map':item,'assets/twin':item},URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,{cache}){
        calls.push([url.href.slice(scope.length),cache]);
        if(cache==='only-if-cached'){
          entered();
          await gate;
          throw TypeError('miss');
        }
        if(cache==='no-store')return new Response(scenario==='stale'?'wrong':body);
        return new Response('map B',{status:scenario==='busy'?503:200});
      }
    });
    const bulk=new Promise(resolve=>handlers.message({
      data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
    }));
    // Join after the primary mismatch, while the local alias probe is pending.
    assert.equal(await Promise.race([started.then(()=>true),bulk.then(()=>false)]),true);
    const read=()=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope+'assets/map'),respondWith:resolve
    })).then(r=>r.text());
    const live=Promise.all([read(),read()]);
    release();
    if(scenario==='busy'||scenario==='stale')await assert.rejects(live,/Download failed|Version mismatch/);
    else assert.deepEqual(await live,[body,body]);
    await bulk;
    if(scenario==='joined'){
      assert.equal(messages.at(-1).complete,true);
      assert.equal(await read(),body);
      assert.equal(entries.size,2);
    }else{
      assert.match(messages.at(-1).error,scenario==='quota'?/storage full/:/Download failed|Version mismatch/);
      assert.equal(entries.size,0);
    }
    const expected=[['assets/map','force-cache'],['assets/map','no-cache'],['assets/twin','only-if-cached']];
    if(scenario!=='busy')expected.push(['assets/twin','no-store']);
    assert.deepEqual(calls,expected);
  });
}

for(const scenario of ['local','network','late','stale','partial','busy']){
  test('prioritize a joining live URL outside the first two identical media copies: '+scenario,async()=>{
    const scope='https://example.test/coffee-surviors/',body='old map';
    const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    const active={},handlers={},entries=new Map(),calls=[];
    let release,entered;
    const gate=new Promise(resolve=>{release=resolve;});
    const started=new Promise(resolve=>{entered=resolve;});
    const cache={
      async match(key){return entries.get(key)?.clone();},
      async put(key,response){entries.set(key,response);}
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active,waiting:{}},serviceWorker:active,addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{'assets/map':item,'assets/a':item,'assets/b':item,'assets/play #':item},URL,Response,crypto,
      caches:{open:async()=>cache},
      async fetch(url,{cache}){
        const path=url.href.slice(scope.length);
        calls.push([path,cache]);
        if(cache==='only-if-cached'){
          if(path===(scenario==='late'?'assets/a':'assets/map')){entered();await gate;}
          if(path==='assets/play%20%23'&&['local','late'].includes(scenario))return new Response(body);
          throw TypeError('miss');
        }
        if(cache==='no-cache')return new Response('new map',{status:scenario==='busy'?503:200});
        if(path==='assets/play%20%23')return new Response(scenario==='stale'?'wrong':body,{status:scenario==='partial'?206:200});
        return new Response('',{status:404});
      }
    });
    const read=path=>new Promise(resolve=>handlers.fetch({
      request:new Request(scope+path),respondWith:resolve
    })).then(r=>r.text());
    const first=read('assets/map');
    await started;
    const both=Promise.all([first,read('assets/play%20%23')]);
    release();
    if(['local','late','network'].includes(scenario)){
      assert.deepEqual(await both,[body,body]);
      assert.equal(await read('assets/map'),body);
      assert.equal(entries.size,1);
    }else{
      await assert.rejects(both,/Download failed|Version mismatch/);
      assert.equal(entries.size,0);
    }
    const local=calls.filter(([,mode])=>mode==='only-if-cached').map(([p])=>p);
    assert.deepEqual(local,['assets/map',...(scenario==='late'?['assets/a']:[]),'assets/play%20%23',
      ...(['local','late'].includes(scenario)?[]:['assets/a'])]);
    assert.deepEqual(calls.filter(([,mode])=>mode!=='only-if-cached'),['local','late'].includes(scenario)?[]:
      [['assets/map','no-cache'],...(scenario==='busy'?[]:[['assets/play%20%23','no-store']])]);
  });
}

test('slow verified downloads report real progress before the panel silence limit',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const handlers={},entries=new Map(),files={},messages=[];
  let now=0,requests=0;
  for(let i=0;i<65;i++){
    const name='assets/'+i;
    files[name]={hash:createHash('sha256').update(name).digest('hex'),type:'text/plain'};
  }
  const cache={
    async keys(){return Array.from(entries.keys(),url=>({url}));},
    async match(key){return entries.get(key)?.clone();},
    async put(key,response){entries.set(key,response);}
  };
  vm.runInNewContext(source,{
    self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
    FILES:files,URL,Response,crypto,caches:{open:async()=>cache},Date:{now:()=>now},
    async fetch(url){
      requests++;
      now+=7000;
      return new Response(url.href.slice(scope.length));
    }
  });
  const run=()=>new Promise(resolve=>handlers.message({
    data:{type:'coffee-download-all'},
    ports:[{postMessage:m=>messages.push({...m,now,writes:entries.size})}],waitUntil:resolve
  }));
  await run();
  assert.equal(messages.at(-1).complete,true);
  let last=0;
  for(const tick of messages.slice(0,-1)){
    assert.equal(tick.done,tick.writes,'only report completed writes');
    assert.ok(tick.now-last<180000,'active transfer should not time out');
    last=tick.now;
  }
  assert.ok(messages.length<25,'avoid sending a message per file');
  messages.length=0;
  await run();
  assert.equal(requests,65);
  assert.deepEqual(messages.slice(0,-1).map(m=>m.done),[1,32,64,65]);
  assert.equal(messages.at(-1).complete,true);
});

test('manual header deadline spares a live game joining the same digest',async()=>{
  const scope='https://example.test/coffee-surviors/',body='map A';
  const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
  const active={},handlers={},entries=new Map(),messages=[];
  let deadline,signal,release,started,cleared=false;
  const gate=new Promise(resolve=>{release=resolve;});
  const pending=new Promise(resolve=>{started=resolve;});
  const cache={
    async keys(){return [...entries.keys()].map(url=>({url}));},
    async match(key){return entries.get(key)?.clone();},
    async put(key,response){entries.set(key,response);}
  };
  vm.runInNewContext(source,{
    self:{registration:{scope,active},serviceWorker:active,addEventListener(type,fn){handlers[type]=fn;}},
    FILES:{'assets/map':item,'assets/twin':item},URL,Response,crypto,AbortController,caches:{open:async()=>cache},
    setTimeout(fn,ms){assert.equal(ms,90000);deadline=fn;return 1;},
    clearTimeout(id){assert.equal(id,1);cleared=true;},
    async fetch(url,options){
      signal=options.signal;
      started();
      await gate;
      signal.throwIfAborted();
      return new Response(body);
    }
  });
  const bulk=new Promise(resolve=>handlers.message({
    data:{type:'coffee-download-all'},ports:[{postMessage:m=>messages.push(m)}],waitUntil:resolve
  }));
  assert.equal(await Promise.race([pending.then(()=>true),bulk.then(()=>false)]),true);
  const live=new Promise(resolve=>handlers.fetch({request:new Request(scope+'assets/twin'),respondWith:resolve}));
  deadline();
  assert.equal(signal.aborted,false);
  release();
  assert.equal(await (await live).text(),body);
  await bulk;
  assert.ok(cleared);
  assert.equal(messages.at(-1).complete,true);
  assert.equal(entries.size,2);
});

test('live read joining after a partial body keeps the manual stream alive',async()=>{
  const scope='https://example.test/coffee-surviors/';
  const item={hash:createHash('sha256').update('map').digest('hex'),type:'text/plain'};
  let deadline,signal,stream,started,stored,requests=0,armed=0;
  const pending=new Promise(resolve=>{started=resolve;});
  const cache={async match(){},async put(key,response){stored=response;}};
  const context=vm.createContext({
    self:{registration:{scope},addEventListener(){}},
    FILES:{'assets/map':item,'assets/twin':item},URL,Response,crypto,AbortController,TransformStream,
    caches:{open:async()=>cache},
    setTimeout(fn,ms){assert.equal(ms,90000);deadline=fn;if(++armed===3)started();return 1;},
    clearTimeout(){deadline=null;},
    async fetch(url,options){
      requests++;
      signal=options.signal;
      return new Response(new ReadableStream({start(controller){
        stream=controller;
        controller.enqueue(Buffer.from('m'));
      }}));
    }
  });
  vm.runInContext(source,context);
  const bulk=vm.runInContext("getFile('assets/map',{manual:true})",context);
  // Deadlines for headers, body start and the first non-empty chunk.
  assert.equal(await Promise.race([pending.then(()=>true),bulk.then(()=>false)]),true);
  assert.ok(stream&&deadline);
  const live=vm.runInContext("getFile('assets/twin',{requireStored:false})",context);
  deadline();
  assert.equal(signal.aborted,false);
  stream.enqueue(Buffer.from('ap'));
  stream.close();
  await bulk;
  assert.equal(await (await live).text(),'map');
  assert.equal(await stored.text(),'map');
  assert.equal(requests,1);
  assert.equal(deadline,null);
});

test('bulk audit reuses the scoped prefix and accepts existing v1 content keys',async()=>{
  const scope='https://example.test/games/a%20b/coffee-surviors/';
  let resolutions=0;
  class CountingURL extends URL{
    constructor(...args){super(...args);resolutions++;}
  }
  const files={},entries=[],handlers={};
  const types=['image/svg+xml','audio/mpeg','text/javascript','text/plain; charset=utf-8'];
  for(let i=0;i<128;i++){
    const hash=createHash('sha256').update(String(i>>1)).digest('hex');
    const type=types[i%types.length];
    files['assets/'+i]={hash,type};
    entries.push(new URL('__coffee_cache__/'+hash+'/'+encodeURIComponent(type),scope));
  }
  entries.push(new URL('__coffee_cache__/full-download-v1',scope));
  vm.runInNewContext(source,{
    self:{registration:{scope},addEventListener(type,fn){handlers[type]=fn;}},
    FILES:files,URL:CountingURL,caches:{open:async()=>({keys:async()=>entries.map(entry=>({url:entry.href}))})}
  });
  const before=resolutions;
  const audit=()=>new Promise(resolve=>handlers.message({
    data:{type:'coffee-audit-download'},ports:[{postMessage:resolve}],waitUntil(){}
  }));
  assert.equal((await audit()).complete,true);
  assert.equal(resolutions,before,'audit should not parse a URL for every key');
  entries.shift();
  assert.match((await audit()).error,/Incomplete cache: assets\/0$/);
});

for(const scenario of ['valid','stale','partial','unavailable']){
  test('replacement probes local media twins before transferring bytes: '+scenario,async()=>{
    const scope='https://example.test/coffee-surviors/',body='next map';
    const item={hash:createHash('sha256').update(body).digest('hex'),type:'text/plain'};
    const marker=scope+'__coffee_cache__/full-download-v1';
    const entries=new Map([[marker,new Response('1')]]),handlers={},calls=[];
    const cache={
      async keys(){return [...entries.keys()].map(url=>({url}));},
      async match(url){return entries.get(url)?.clone();},
      async put(url,response){entries.set(url,response);}
    };
    vm.runInNewContext(source,{
      self:{registration:{scope,active:{}},serviceWorker:{},addEventListener(type,fn){handlers[type]=fn;}},
      FILES:{'assets/map':item,'assets/twin':item},URL,Response,crypto,caches:{open:async()=>cache},
      async fetch(url,{cache,mode}){
        const name=url.href.slice(scope.length);
        calls.push([name,cache]);
        if(cache==='only-if-cached'){
          assert.equal(mode,'same-origin');
          if(name==='assets/map'||scenario==='unavailable')throw TypeError('miss');
          return new Response(scenario==='stale'?'old':body,{status:scenario==='partial'?206:200});
        }
        return new Response(body);
      }
    });
    await new Promise(resolve=>handlers.install({waitUntil:resolve}));
    const expected=[['assets/map','only-if-cached'],['assets/twin','only-if-cached']];
    if(scenario!=='valid')expected.push(['assets/map','no-store']);
    assert.deepEqual(calls,expected);
    assert.equal(entries.size,2);
    assert.equal(await entries.get(scope+'__coffee_cache__/'+item.hash+'/text%2Fplain').text(),body);
  });
}
