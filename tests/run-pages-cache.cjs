// Real Service Worker lifecycle on an isolated loopback origin. No game credentials or assets.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const platform=path.resolve(__dirname,'../browser-platform');
const scope='/coffee-surviors/';
const entry='offline-api-preview.html';
const progress={hero:JSON.stringify({level:24,equipment:[7],items:[9],gold:361,quests:[1],unknown:{x:42}})};

function stage(tmp,version){
  const root=path.join(tmp,version);
  fs.mkdirSync(path.join(root,'assets'),{recursive:true});
  fs.writeFileSync(path.join(root,'.nojekyll'),'');
  fs.writeFileSync(path.join(root,entry),'<!doctype html><html><head><title>'+version+'</title></head><body></body></html>');
  fs.writeFileSync(path.join(root,'version.txt'),version);
  fs.writeFileSync(path.join(root,'assets','a #%.txt'),'shared');
  fs.writeFileSync(path.join(root,'assets','map.txt'),'map-'+version);
  fs.writeFileSync(path.join(root,'assets','test.wav'),Buffer.from([0,255,2,3,4,5]));
  if(version==='C')for(const name of ['twin.txt','z.txt'])fs.writeFileSync(path.join(root,'assets',name),'map-C');
  for(const file of ['local-store.mjs','local-api.mjs'])
    fs.copyFileSync(path.join(platform,file),path.join(root,file));
  execFileSync('python3',['-c','import runpy, sys, pathlib; runpy.run_path(sys.argv[1])["apply"](pathlib.Path(sys.argv[2]))',
    path.join(platform,'apply-pages-cache.py'),root]);
  const files=new Map();
  for(const name of [entry,'version.txt','assets/a #%.txt','assets/test.wav','assets/map.txt','local-store.mjs','local-api.mjs','sw.js'])
    files.set(name,fs.readFileSync(path.join(root,name)));
  if(version==='C')for(const name of ['assets/twin.txt','assets/z.txt'])files.set(name,fs.readFileSync(path.join(root,name)));
  return files;
}

async function profile(page,operation){
  return page.evaluate(async({operation,progress})=>{
    const {openLocalStore}=await import('./local-store.mjs');
    const {createLocalApi}=await import('./local-api.mjs');
    const store=await openLocalStore();
    const api=await createLocalApi({store,migrateDocument:doc=>{
      if(operation==='interrupt')throw Error('simulated migration failure');
      if(doc.schema)return {doc,changed:[]};
      return {doc:{...doc,schema:'2'},changed:['schema']};
    }});
    const send=async(action,body,token)=>{
      const response=await api.handle(new Request(new URL('api/'+action,location.href),{
        method:action==='save'?'PUT':'POST',headers:{'x-session':token||''},body:JSON.stringify(body)
      }),action);
      if(!response.ok && operation!=='interrupt')throw Error(action+' failed: '+response.status);
      return response.json();
    };
    try{
      const credentials={name:'fixture',password:'cache-fixture-only'};
      if(operation==='seed'){
        const {token}=await send('register',credentials);
        await send('save',{rev:0,doc:progress,wid:'fixture-01'},token);
      }else if(operation!=='read')await send('login',credentials);
      const {value:{doc,rev,migrationBackup}}=await store.read('local-profile');
      return {doc,rev,backup:migrationBackup||null};
    }finally{api.close();}
  },{operation,progress});
}

async function update(page){
  return page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.ready;
    const result=new Promise(resolve=>{
      reg.addEventListener('updatefound',()=>{
        const worker=reg.installing;
        worker.onstatechange=()=>{
          if(['installed','redundant'].includes(worker.state))resolve(worker.state);
        };
      },{once:true});
    });
    await reg.update();
    return result;
  });
}

async function main(){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cache-gate-'));
  let browser,server;
  try{
    const a=stage(tmp,'A'),b=stage(tmp,'B');
    let site=a,corrupt='',bytes=0;
    const assetRequests=[];
    let holdVersion,versionRequested,stallMap=false;
    server=http.createServer(async(req,res)=>{
      const url=new URL(req.url,'http://localhost');
      if(url.pathname==='/observer'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<title>observer</title>');return;}
      const name=decodeURIComponent(url.pathname.slice(scope.length));
      if(!url.pathname.startsWith(scope)||!site.has(name)){res.writeHead(404);res.end();return;}
      if(name.startsWith('assets/'))assetRequests.push(name);
      if(name==='assets/map.txt'&&stallMap){
        if(stallMap===true)return;
        res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        res.write('m');
        if(stallMap==='body')return;
        // Total duration exceeds the test deadline, each gap is shorter.
        for(const byte of site.get(name).toString().slice(1)){
          await new Promise(resolve=>setTimeout(resolve,350));
          if(res.destroyed)return;
          res.write(byte);
        }
        res.end();
        return;
      }
      const body=name===corrupt?Buffer.from('interrupted'):site.get(name);
      if(name==='version.txt'&&holdVersion){
        versionRequested();
        await holdVersion;
      }
      bytes+=body.length;
      res.writeHead(200,{'Content-Type':name===entry?'text/html; charset=utf-8':name.endsWith('js')?'text/javascript':'text/plain',
        'Cache-Control':'no-cache'});
      res.end(body);
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+scope+entry;
    browser=await chromium.launch();
    const ctx=await browser.newContext();
    const open=async(label,version)=>{
      const page=await ctx.newPage();
      const before=bytes,started=performance.now();
      await page.addInitScript(()=>{sessionStorage.boots=String(Number(sessionStorage.boots||0)+1);});
      await page.goto(url);
      assert.equal(await page.title(),version);
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      console.log('Synthetic shell to controller',label,Math.round(performance.now()-started),'ms, HTTP body bytes',bytes-before);
      return page;
    };
    const first=await open('cold','A');
    assert.deepEqual(assetRequests,[],'first install must remain on demand');
    const old={doc:progress,rev:1,backup:null};
    assert.deepEqual(await profile(first,'seed'),old);
    await first.evaluate(()=>{window.battleMarker=1;});
    await first.locator('#coffee-offline-panel button').first().click();
    await first.getByText(/完整下載完成/).waitFor();
    const second=await open('warm','A');
    assert.deepEqual(await profile(second,'read'),old);
    const map=page=>page.evaluate(()=>fetch('./assets/map.txt').then(r=>r.text()));
    assetRequests.length=0;
    // Lose the existing full-mode preference on a shell write, then fail a
    // later shell digest. The retry must still require the new map offline.
    site=new Map(b);
    site.set('sw.js',Buffer.concat([b.get('sw.js'),Buffer.from(`
      const originalPut=Cache.prototype.put;
      Cache.prototype.put=async function(key,response){
        await originalPut.call(this,key,response);
        if(String(key).includes('/__coffee_cache__/')&&!String(key).endsWith('/full-download-v1'))
          await this.delete(new URL('__coffee_cache__/full-download-v1',self.registration.scope).href);
      };`)]));
    corrupt='version.txt';
    assert.equal(await update(first),'redundant');
    // A media write can also lose the marker and then fail. A subsequent
    // retry must still reject corrupt media instead of installing shell-only.
    const mapKey='/__coffee_cache__/'+require('node:crypto').createHash('sha256').update(b.get('assets/map.txt')).digest('hex')+'/';
    site.set('sw.js',Buffer.concat([b.get('sw.js'),Buffer.from(`
      const put=Cache.prototype.put;
      Cache.prototype.put=async function(key,response){
        if(String(key).includes('${mapKey}')){
          await this.delete(new URL('__coffee_cache__/full-download-v1',self.registration.scope).href);
          throw new DOMException('fixture media write failure','QuotaExceededError');
        }
        return put.call(this,key,response);
      };`)]));
    corrupt='';
    assert.equal(await update(first),'redundant');
    assert.deepEqual(assetRequests.splice(0),['assets/map.txt']);
    site=b;
    assert.deepEqual(await profile(second,'interrupt'),old);
    corrupt='assets/map.txt';
    assert.equal(await update(first),'redundant','reject changed lazy asset with wrong digest');
    assert.equal(await map(second),'map-A');
    assert.deepEqual(assetRequests,['assets/map.txt']);
    corrupt='';
    assert.equal(await update(first),'installed');
    assert.deepEqual(assetRequests,['assets/map.txt','assets/map.txt'],'only retry missing content');
    assert.equal(await map(first),'map-A');
    assert.equal(await first.evaluate(()=>sessionStorage.boots),'1');
    assert.equal(await first.evaluate(()=>window.battleMarker),1);
    // The host already serves B. A resumed map must still come from A.
    const mapRange=(page,range)=>page.evaluate(async range=>{
      const r=await fetch('./assets/map.txt',{headers:{Range:range}});
      return [r.status,r.headers.get('Content-Range'),await r.text()];
    },range);
    assert.deepEqual(await mapRange(first,'bytes=4-'),[206,'bytes 4-4/5','A']);
    assert.deepEqual(await mapRange(first,'bytes=0-1,4-'),[200,null,'map-A']);
    // Unsupported units and malformed offsets must not escape to the B host.
    for(const range of ['bytes=4-2','items=0-1','bytes=-','bytes=abc'])
      assert.deepEqual(await mapRange(first,range),[200,null,'map-A'],range);
    await first.close();
    const version=page=>page.evaluate(()=>fetch('./version.txt').then(r=>r.text()));
    assert.equal(await version(second),'A');
    assert.deepEqual(await profile(second,'read'),old);
    // Observe activation from outside the registration scope without keeping a client alive.
    const observer=await ctx.newPage();
    await observer.goto(new URL('/observer',url).href);
    const drain=async (page,watcher=observer)=>{
      await page.close();
      await watcher.waitForFunction(async prefix=>{
        const r=await navigator.serviceWorker.getRegistration(prefix);
        return r&&!r.waiting&&!r.installing&&r.active?.state==='activated';
      },scope);
    };
    await drain(second);
    await ctx.setOffline(true);
    const next=await open('offline','B');
    assert.equal(await version(next),'B');
    assert.equal(await map(next),'map-B');
    assert.equal(await next.evaluate(()=>fetch('./assets/a%20%23%25.txt').then(r=>r.text())),'shared');
    const beforeRange=bytes;
    assert.deepEqual(await mapRange(next,'bytes=4-2'),[200,null,'map-B']);
    assert.deepEqual(await mapRange(next,'bytes=-1'),[206,'bytes 4-4/5','B']);
    assert.deepEqual(await mapRange(next,'bytes=5-'),[416,'bytes */5','']);
    assert.equal(await map(next),'map-B');
    const partial=await next.evaluate(async()=>{
      const response=await fetch('./assets/test.wav',{headers:{Range:'bytes=1-3'}});
      return [response.status,response.headers.get('Content-Range'),...new Uint8Array(await response.arrayBuffer())];
    });
    assert.deepEqual(partial,[206,'bytes 1-3/6',255,2,3]);
    // A resumed media request must not escape the active release when offline.
    const resumedAudio=await next.evaluate(async()=>{
      const response=await fetch('./assets/test.wav',{headers:{Range:'bytes=1-3','If-Range':'"older"'}});
      return [response.status,response.headers.get('Content-Range'),...new Uint8Array(await response.arrayBuffer())];
    });
    assert.deepEqual(resumedAudio,[200,null,0,255,2,3,4,5]);
    // Multiple slices must not fall through to the network or mix releases.
    const multiAudio=await next.evaluate(async()=>{
      const response=await fetch('./assets/test.wav',{headers:{Range:'bytes=0-1, 4-5'}});
      return [response.status,response.headers.get('Content-Range'),...new Uint8Array(await response.arrayBuffer())];
    });
    assert.deepEqual(multiAudio,[200,null,0,255,2,3,4,5]);
    assert.equal(bytes,beforeRange);
    const migrated={rev:2,doc:{...progress,schema:'2'},backup:{rev:1,doc:progress}};
    assert.deepEqual(await profile(next,'login'),migrated);
    await next.reload();
    assert.deepEqual(await profile(next,'login'),migrated);
    await ctx.setOffline(false);
    site=a;
    assert.equal(await update(next),'installed');
    await drain(next);
    await ctx.setOffline(true);
    const previous=await open('rollback','A');
    assert.equal(await version(previous),'A');
    assert.equal(await map(previous),'map-A');
    assert.deepEqual(assetRequests,['assets/map.txt','assets/map.txt']);
    assert.deepEqual(await profile(previous,'read'),migrated);
    await ctx.close();
    // A worker can stop without a final port message or a redundant state.
    // Lose only the first completion after real downloads and cache writes.
    const silent=await browser.newContext();
    site=new Map(a);
    site.set('sw.js',Buffer.concat([a.get('sw.js'),Buffer.from(`
      const sendStatus=notify;
      let drop=true;
      notify=message=>{
        if(drop&&message.complete){drop=false;return;}
        sendStatus(message);
      };`)]));
    const stalled=await silent.newPage();
    await stalled.clock.install();
    await stalled.goto(url);
    await stalled.evaluate(()=>{window.battleMarker=1;});
    await stalled.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(stalled,'seed'),old);
    const resumeButton=stalled.locator('#coffee-offline-panel button').first();
    const progressLabel=stalled.locator('#coffee-offline-panel [role=status]');
    await resumeButton.click();
    await progressLabel.filter({hasText:/下載及驗證 7 \/ 7/}).waitFor({timeout:5000});
    await stalled.clock.fastForward(120000);
    assert.equal(await resumeButton.isDisabled(),true);
    await stalled.clock.fastForward(61000);
    assert.match(await progressLabel.textContent(),/未收到進度/);
    assert.equal(await resumeButton.isEnabled(),true);
    assetRequests.length=0;
    await resumeButton.click();
    await stalled.getByText(/完整下載完成/).waitFor({timeout:5000});
    await stalled.clock.fastForward(181000);
    assert.match(await progressLabel.textContent(),/完整下載完成/);
    assert.deepEqual(assetRequests,[]);
    assert.equal(await stalled.evaluate(()=>window.battleMarker),1);
    assert.deepEqual(await profile(stalled,'read'),old);
    await silent.close();
    console.log('Passed silent download interruption and same-tab retry without media transfer');

    // A player begins a full download only after B is already waiting.
    const late=await browser.newContext();
    site=a;
    const tab=await late.newPage();
    await tab.goto(url);
    await tab.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await map(tab),'map-A');
    assert.deepEqual(await profile(tab,'seed'),old);
    site=b;
    assert.equal(await update(tab),'installed');
    assetRequests.length=0;
    corrupt='assets/map.txt';
    const button=tab.locator('#coffee-offline-panel button').first();
    await button.click();
    await tab.getByText(/下載中斷.*Version mismatch/).waitFor();
    assert.equal(await map(tab),'map-A');
    assert.equal(await version(tab),'A');
    corrupt='';
    assetRequests.length=0;
    await button.click();
    await tab.getByText(/完整下載完成/).waitFor();
    assert.deepEqual(assetRequests,['assets/map.txt']);
    assert.equal(await version(tab),'A');
    const watch=await late.newPage();
    await watch.goto(new URL('/observer',url).href);
    await drain(tab,watch);
    await late.setOffline(true);
    const resumed=await late.newPage();
    await resumed.goto(url);
    assert.equal(await version(resumed),'B');
    assert.equal(await map(resumed),'map-B');
    assert.deepEqual(await profile(resumed,'read'),old);
    await late.close();

    // A first full download can span two manifests. A successful B write
    // must not hide the loss of an A-only map still needed by this tab.
    const overlap=await browser.newContext();
    site=a;
    const runningA=await overlap.newPage();
    await runningA.goto(url);
    await runningA.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await map(runningA),'map-A');
    assert.deepEqual(await profile(runningA,'seed'),old);
    const oldMapKey='/__coffee_cache__/'+require('node:crypto').createHash('sha256').update(a.get('assets/map.txt')).digest('hex')+'/';
    site=new Map(b);
    site.set('sw.js',Buffer.concat([b.get('sw.js'),Buffer.from(`
      const originalPut=Cache.prototype.put;
      Cache.prototype.put=async function(key,response){
        await originalPut.call(this,key,response);
        if(String(key).includes('${mapKey}')){
          const prior=(await this.keys()).find(req=>req.url.includes('${oldMapKey}'));
          if(!prior||!await this.delete(prior))throw Error('fixture did not evict A');
        }
      };`)]));
    assert.equal(await update(runningA),'installed');
    assetRequests.length=0;
    const downloadA=runningA.locator('#coffee-offline-panel button').first();
    await downloadA.click();
    const verdict=runningA.locator('#coffee-offline-panel [role=status]').filter({hasText:/下載中斷|完整下載完成/});
    await verdict.waitFor();
    assert.match(await verdict.textContent(),/下載中斷.*Incomplete cache: assets\/map.txt/);
    assert.equal(assetRequests.filter(name=>name==='assets/map.txt').length,1,'audit must not refetch A');
    assert.deepEqual(await profile(runningA,'read'),old);
    assert.equal(await version(runningA),'A');
    await overlap.setOffline(true);
    await downloadA.click();
    await runningA.getByText(/完整下載完成/).waitFor();
    assert.equal(await map(runningA),'map-A');
    const overlapObserver=await overlap.newPage();
    await overlap.setOffline(false);
    await overlapObserver.goto(new URL('/observer',url).href);
    await drain(runningA,overlapObserver);
    await overlap.setOffline(true);
    const offlineB=await overlap.newPage();
    await offlineB.goto(url);
    assert.equal(await map(offlineB),'map-B');
    assert.deepEqual(await profile(offlineB,'read'),old);
    await overlap.close();
    console.log('Passed active map eviction during waiting download, offline repair and switch');

    // B's map was fetched outside the controlled page. The host goes away
    // before the first full download, with A still serving a running game.
    const staged=await browser.newContext();
    site=a;
    const stillActive=await staged.newPage();
    await stillActive.goto(url);
    await stillActive.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(stillActive,'seed'),old);
    assert.equal(await map(stillActive),'map-A');
    await stillActive.evaluate(async()=>Promise.all(['./assets/a%20%23%25.txt','./assets/test.wav']
      .map(async path=>(await fetch(path)).arrayBuffer())));
    site=b;
    assert.equal(await update(stillActive),'installed');
    const warmer=await staged.newPage();
    await warmer.goto(new URL('/observer',url).href);
    assert.equal(await warmer.evaluate(async path=>(await fetch(path,{cache:'reload'})).text(),
      scope+'assets/map.txt'),'map-B');
    assetRequests.length=0;
    await staged.setOffline(true);
    await stillActive.locator('#coffee-offline-panel button').first().click();
    const outcome=stillActive.locator('#coffee-offline-panel [role=status]');
    await outcome.filter({hasText:/完整下載完成|下載中斷/}).waitFor();
    assert.match(await outcome.textContent(),/完整下載完成/);
    assert.equal(await map(stillActive),'map-A');
    assert.deepEqual(await profile(stillActive,'read'),old);
    await drain(stillActive,warmer);
    const offlineNext=await staged.newPage();
    await offlineNext.goto(url);
    assert.equal(await version(offlineNext),'B');
    assert.equal(await map(offlineNext),'map-B');
    assert.deepEqual(await profile(offlineNext,'read'),old);
    assert.deepEqual(assetRequests,[]);
    await staged.close();
    console.log('Passed offline full download with waiting HTTP-only media');

    // Inject a failed Cache.put only in this isolated synthetic worker.
    const limited=await browser.newContext();
    site=new Map(a);
    const blocked='/__coffee_cache__/'+require('node:crypto').createHash('sha256').update(a.get('assets/map.txt')).digest('hex')+'/';
    site.set('sw.js',Buffer.concat([a.get('sw.js'),Buffer.from(`
      const originalPut=Cache.prototype.put;
      Cache.prototype.put=async function(key,response){
        if(String(key).includes('${blocked}'))throw new DOMException('fixture full','QuotaExceededError');
        return originalPut.call(this,key,response);
      };`)]));
    const low=await limited.newPage();
    await low.goto(url);
    await low.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(low,'seed'),old);
    assert.equal(await map(low),'map-A');
    await low.locator('#coffee-offline-panel button').first().click();
    await low.getByText(/下載中斷.*fixture full/).waitFor();
    assert.equal(await map(low),'map-A');
    assert.deepEqual(await profile(low,'read'),old);
    assert.equal(await low.evaluate(async()=>!!await caches.match('./__coffee_cache__/full-download-v1')),false);
    await limited.close();

    // Simulate an acknowledged write whose entry is absent at the end of a pass.
    const lost=await browser.newContext();
    site=new Map(a);
    site.set('sw.js',Buffer.concat([a.get('sw.js'),Buffer.from(`
      const write=Cache.prototype.put;
      let drop=true,dropMarker=true;
      Cache.prototype.put=async function(key,response){
        if(dropMarker&&String(key).endsWith('/full-download-v1')){dropMarker=false;return;}
        if(drop&&String(key).includes('${blocked}')){drop=false;return;}
        return write.call(this,key,response);
      };`)]));
    const retry=await lost.newPage();
    await retry.goto(url);
    await retry.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(retry,'seed'),old);
    const retryButton=retry.locator('#coffee-offline-panel button').first();
    await retryButton.click();
    await retry.getByText(/下載中斷.*Incomplete cache/).waitFor();
    assert.equal(await retry.evaluate(async()=>!!await caches.match('./__coffee_cache__/full-download-v1')),false);
    const hasMap=()=>retry.evaluate(async part=>{
      const cache=await caches.open('coffee-surviors-content-v1');
      return (await cache.keys()).some(key=>key.url.includes(part));
    },blocked);
    assert.equal(await hasMap(),false);
    assetRequests.length=0;
    await retryButton.click();
    await retry.getByText(/下載中斷.*Incomplete cache: full-download-v1/).waitFor();
    assert.equal(await hasMap(),true);
    assert.equal(await retry.evaluate(async()=>!!await caches.match('./__coffee_cache__/full-download-v1')),false);
    const beforeMarkerRetry=bytes;
    await retryButton.click();
    await retry.getByText(/完整下載完成/).waitFor();
    assert.equal(bytes,beforeMarkerRetry,'repair the marker without downloading assets');
    assert.equal(await retry.evaluate(async()=>!!await caches.match('./__coffee_cache__/full-download-v1')),true);
    // force-cache may recover the map with no request to the server.
    assert.ok(assetRequests.length<=1&&assetRequests.every(name=>name==='assets/map.txt'));
    assert.equal(await hasMap(),true);
    await lost.setOffline(true);
    assert.equal(await map(retry),'map-A');
    assert.deepEqual(await profile(retry,'read'),old);
    await lost.close();
    console.log('Passed missing cache entry detection, selective retry and offline read');

    // A failed read must not bypass the manifest digest or overwrite old bytes.
    const unreadable=await browser.newContext();
    site=new Map(a);
    site.set('sw.js',Buffer.concat([a.get('sw.js'),Buffer.from(`
      const originalMatch=Cache.prototype.match;
      Cache.prototype.match=async function(key,options){
        if(String(key).includes('${blocked}'))throw Error('fixture read unavailable');
        return originalMatch.call(this,key,options);
      };`)]));
    const live=await unreadable.newPage();
    await live.goto(url);
    await live.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(live,'seed'),old);
    assert.equal(await map(live),'map-A');
    await live.locator('#coffee-offline-panel button').first().click();
    await live.getByText(/下載中斷.*fixture read unavailable/).waitFor();
    await unreadable.setOffline(true);
    assert.equal(await map(live),'map-A','use verified HTTP copy even when Cache Storage fails');
    await unreadable.setOffline(false);
    // Replace the HTTP copy too. A corrupt host alone must not invalidate
    // matching bytes for an old tab, but two bad copies must still fail.
    const outsideCache=await unreadable.newPage();
    await outsideCache.goto(new URL('/observer',url).href);
    corrupt='assets/map.txt';
    assert.equal(await outsideCache.evaluate(async path=>
      (await fetch(path,{cache:'reload'})).text(),scope+corrupt),'interrupted');
    await assert.rejects(map(live),/Failed to fetch/);
    corrupt='';
    assert.equal(await map(live),'map-A');
    assert.deepEqual(await profile(live,'read'),old);
    assert.equal(await live.evaluate(async()=>!!await caches.match('./__coffee_cache__/full-download-v1')),false);
    await unreadable.close();
    // A first visit can fetch media before the worker controls the game.
    // Keep an A tab alive after the host replaces the map at the same URL.
    const early=await browser.newContext();
    site=a;
    const monitor=await early.newPage();
    await monitor.goto(new URL('/observer',url).href);
    assert.equal(await monitor.evaluate(async path=>(await fetch(path)).text(),scope+'assets/map.txt'),'map-A');
    const playing=await early.newPage();
    await playing.goto(url);
    await playing.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(playing,'seed'),old);
    site=b;
    assert.equal(await update(playing),'installed');
    assetRequests.length=0;
    assert.equal(await map(playing),'map-A');
    assert.deepEqual(assetRequests,[],'recover matching HTTP bytes without contacting the new host');
    assert.deepEqual(await profile(playing,'read'),old);
    await drain(playing,monitor);
    const newer=await early.newPage();
    await newer.goto(url);
    assert.equal(await version(newer),'B');
    assert.equal(await map(newer),'map-B','reject stale HTTP bytes and revalidate');
    assert.deepEqual(assetRequests,['assets/map.txt']);
    await early.setOffline(true);
    assert.equal(await map(newer),'map-B');
    assert.deepEqual(await profile(newer,'read'),old);
    await early.close();
    // Losing just the A content entry leaves the full-download marker and
    // an HTTP copy. B must not evict that last copy while A is still playing.
    const partialLoss=await browser.newContext();
    site=a;
    const running=await partialLoss.newPage();
    await running.goto(url);
    await running.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(running,'seed'),old);
    await running.locator('#coffee-offline-panel button').first().click();
    await running.getByText(/完整下載完成/).waitFor();
    const lossObserver=await partialLoss.newPage();
    await lossObserver.goto(new URL('/observer',url).href);
    assert.equal(await lossObserver.evaluate(async path=>
      (await fetch(path,{cache:'reload'})).text(),scope+'assets/map.txt'),'map-A');
    // The unchanged file is unavailable on the host. Reuse its verified
    // HTTP copy while still fetching the changed map without overwriting A.
    const shared='assets/a #%.txt';
    const sharedURL=scope+shared.split('/').map(encodeURIComponent).join('/');
    assert.equal(await lossObserver.evaluate(async path=>
      (await fetch(path,{cache:'reload'})).text(),sharedURL),'shared');
    const sharedKey='/__coffee_cache__/'+require('node:crypto').createHash('sha256').update(a.get(shared)).digest('hex')+'/';
    // A stable shell URL can also be evicted while its HTTP copy survives.
    assert.equal(await lossObserver.evaluate(async path=>
      (await fetch(path,{cache:'reload'})).text(),scope+'version.txt'),'A');
    const versionKey='/__coffee_cache__/'+require('node:crypto').createHash('sha256').update(a.get('version.txt')).digest('hex')+'/';
    for(const key of [blocked,sharedKey,versionKey])assert.equal(await running.evaluate(async part=>{
      const cache=await caches.open('coffee-surviors-content-v1');
      return cache.delete((await cache.keys()).find(request=>request.url.includes(part)));
    },key),true);
    site=b;
    corrupt=shared;
    assetRequests.length=0;
    assert.equal(await update(running),'installed');
    corrupt='';
    assert.deepEqual(assetRequests,['assets/map.txt']);
    await partialLoss.setOffline(true);
    assert.equal(await version(running),'A','keep the old shell available offline during staging');
    assert.equal(await map(running),'map-A');
    assert.deepEqual(await profile(running,'read'),old);
    await drain(running,lossObserver);
    const recovered=await partialLoss.newPage();
    await recovered.goto(url);
    assert.equal(await version(recovered),'B');
    assert.equal(await map(recovered),'map-B');
    assert.equal(await recovered.evaluate(async path=>{
      const cache=await caches.open('coffee-surviors-content-v1');
      const entry=(await cache.keys()).find(request=>request.url.includes(path));
      return entry&&(await cache.match(entry)).text();
    },sharedKey),'shared');
    assert.deepEqual(await profile(recovered,'read'),old);
    await partialLoss.close();
    // The next release has two URLs for a map already in the HTTP cache.
    // Its primary URL is broken. Stage from the twin without touching the host.
    const c=stage(tmp,'C');
    {
      const context=await browser.newContext();
      site=a;
      const player=await context.newPage();
      await player.goto(url);
      await player.waitForFunction(()=>!!navigator.serviceWorker.controller);
      assert.deepEqual(await profile(player,'seed'),old);
      await player.locator('#coffee-offline-panel button').first().click();
      await player.getByText(/完整下載完成/).waitFor();
      const watcher=await context.newPage();
      await watcher.goto(new URL('/observer',url).href);
      site=c;
      assert.equal(await watcher.evaluate(async path=>(await fetch(path)).text(),scope+'assets/twin.txt'),'map-C');
      corrupt='assets/map.txt';
      assetRequests.length=0;
      assert.equal(await update(player),'installed');
      assert.deepEqual(assetRequests,[]);
      await context.setOffline(true);
      assert.equal(await map(player),'map-A');
      assert.deepEqual(await profile(player,'read'),old);
      await drain(player,watcher);
      const nextPlayer=await context.newPage();
      await nextPlayer.goto(url);
      assert.equal(await version(nextPlayer),'C');
      assert.equal(await map(nextPlayer),'map-C');
      assert.deepEqual(await profile(nextPlayer,'read'),old);
      await context.close();
      corrupt='';
      console.log('Passed full-mode staging from a local twin with zero media requests');
    }
    // Only a different path for the same old media was loaded before control.
    for(const mode of ['offline','online','download']){
      const aliases=await browser.newContext();
      site=c;
      const pre=await aliases.newPage();
      await pre.goto(new URL('/observer',url).href);
      assert.equal(await pre.evaluate(async path=>(await fetch(path)).text(),scope+'assets/twin.txt'),'map-C');
      const player=await aliases.newPage();
      await player.goto(url);
      await player.waitForFunction(()=>!!navigator.serviceWorker.controller);
      assert.deepEqual(await profile(player,'seed'),old);
      site=b;
      assert.equal(await update(player),'installed');
      assetRequests.length=0;
      if(mode==='download'){
        // Only B's map remains at the original HTTP URL. C's verified
        // twin and the shared media suffice to finish both versions.
        for(const path of ['assets/map.txt','assets/a%20%23%25.txt','assets/test.wav']){
          await pre.evaluate(async path=>(await fetch(path,{cache:'reload'})).arrayBuffer(),scope+path);
        }
        assetRequests.length=0;
        await player.locator('#coffee-offline-panel button').first().click();
        const result=player.locator('#coffee-offline-panel [role=status]');
        await result.filter({hasText:/完整下載完成|下載中斷/}).waitFor();
        assert.match(await result.textContent(),/完整下載完成/);
        assert.deepEqual(assetRequests,[],'full download should reuse both local versions');
      }
      await aliases.setOffline(mode==='offline');
      assert.equal(await map(player),'map-C');
      assert.deepEqual(assetRequests,[],'a waiting release must not cause a replacement map download');
      await aliases.setOffline(true);
      assert.equal(await map(player),'map-C');
      assert.deepEqual(await profile(player,'read'),old);
      await aliases.setOffline(false);
      assert.deepEqual(assetRequests,[]);
      await drain(player,pre);
      const switched=await aliases.newPage();
      await switched.goto(url);
      assert.equal(await map(switched),'map-B');
      assert.deepEqual(await profile(switched,'read'),old);
      await aliases.close();
    }
    console.log('Passed online and offline alias recovery in an old tab and subsequent switch');
    // No local copy exists. A newer host removed an old path but still
    // serves the same verified media at a second path in the old manifest.
    for(const phase of ['removed','changed','staging','undiscovered','both removed']){
      const both=phase==='both removed';
      const removed=phase==='removed'||both;
      const missing=await browser.newContext();
      site=c;
      const older=await missing.newPage();
      await older.goto(url);
      await older.waitForFunction(()=>!!navigator.serviceWorker.controller);
      assert.deepEqual(await profile(older,'seed'),old);
      site=new Map(b);
      if(removed)site.delete('assets/map.txt');
      if(both)site.set('assets/z.txt',c.get('assets/z.txt'));
      else site.set('assets/twin.txt',c.get('assets/twin.txt'));
      // Keep B installing while the current tab reads C's uncached map.
      let release;
      const requested=new Promise(resolve=>{versionRequested=resolve;});
      if(phase==='staging')holdVersion=new Promise(resolve=>{release=resolve;});
      let switching=phase==='undiscovered'?null:update(older);
      try{
        if(holdVersion){
          // Wait for the install handler to fetch B's shell, not just updatefound.
          await Promise.race([requested,switching]);
          assert.equal(await older.evaluate(async()=>{
            const reg=await navigator.serviceWorker.ready;
            return reg.installing?.state==='installing'&&!reg.waiting;
          }),true);
        }else if(switching)assert.equal(await switching,'installed');
        assetRequests.length=0;
        assert.equal(await map(older),'map-C');
      }finally{
        release?.();
        holdVersion=undefined;
        switching??=update(older);
        assert.equal(await switching,'installed');
      }
      assert.deepEqual(assetRequests,both?['assets/z.txt']:removed?['assets/twin.txt']:['assets/map.txt','assets/twin.txt']);
      await missing.setOffline(true);
      assert.equal(await map(older),'map-C');
      assert.deepEqual(await profile(older,'read'),old);
      await missing.setOffline(false);
      site=b;
      const lossWatch=await missing.newPage();
      await lossWatch.goto(new URL('/observer',url).href);
      await drain(older,lossWatch);
      const afterLoss=await missing.newPage();
      await afterLoss.goto(url);
      assert.equal(await version(afterLoss),'B');
      assert.equal(await map(afterLoss),'map-B');
      assert.deepEqual(await profile(afterLoss,'read'),old);
      await missing.close();
    }
    console.log('Passed missing and changed media recovery, offline reuse and waiting update');
    // The host may change before the browser discovers a new worker.
    const gap=await browser.newContext();
    site=a;
    const preload=await gap.newPage();
    await preload.goto(new URL('/observer',url).href);
    assert.equal(await preload.evaluate(async path=>(await fetch(path)).text(),scope+'assets/map.txt'),'map-A');
    const current=await gap.newPage();
    await current.goto(url);
    await current.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(current,'seed'),old);
    site=b;
    assetRequests.length=0;
    await current.locator('#coffee-offline-panel button').first().click();
    const status=current.locator('#coffee-offline-panel [role=status]');
    await status.filter({hasText:/完整下載完成|下載中斷/}).waitFor();
    assert.match(await status.textContent(),/完整下載完成/);
    assert.equal(assetRequests.includes('assets/map.txt'),false);
    assert.equal(await update(current),'installed');
    assert.deepEqual(assetRequests.filter(name=>name==='assets/map.txt'),['assets/map.txt']);
    await gap.setOffline(true);
    assert.equal(await map(current),'map-A');
    assert.deepEqual(await profile(current,'read'),old);
    await drain(current,preload);
    const upgraded=await gap.newPage();
    await upgraded.goto(url);
    assert.equal(await map(upgraded),'map-B');
    assert.deepEqual(await profile(upgraded,'read'),old);
    await gap.close();
    console.log('Passed full download before update discovery and offline switch');
    // Full download can be the first controlled access to A's old map.
    const bulk=await browser.newContext();
    site=a;
    const outside=await bulk.newPage();
    await outside.goto(new URL('/observer',url).href);
    assert.equal(await outside.evaluate(async path=>(await fetch(path)).text(),scope+'assets/map.txt'),'map-A');
    const active=await bulk.newPage();
    await active.goto(url);
    await active.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(active,'seed'),old);
    site=b;
    assert.equal(await update(active),'installed');
    assetRequests.length=0;
    await active.locator('#coffee-offline-panel button').first().click();
    const result=active.locator('#coffee-offline-panel [role=status]');
    await result.filter({hasText:/完整下載完成|下載中斷/}).waitFor();
    assert.match(await result.textContent(),/完整下載完成/);
    assert.equal(assetRequests.filter(name=>name==='assets/map.txt').length,1,'only B needs host map bytes');
    await bulk.setOffline(true);
    assert.equal(await map(active),'map-A');
    assert.deepEqual(await profile(active,'read'),old);
    await drain(active,outside);
    const replacement=await bulk.newPage();
    await replacement.goto(url);
    assert.equal(await version(replacement),'B');
    assert.equal(await map(replacement),'map-B');
    assert.deepEqual(await profile(replacement,'read'),old);
    await bulk.close();
    // A first install has no prior worker to fall back to. An acknowledged
    // but missing shell write must not leave an incomplete offline controller.
    const fresh=await browser.newContext();
    site=new Map(b);
    const shellKey='/__coffee_cache__/'+require('node:crypto').createHash('sha256').update(b.get(entry)).digest('hex')+'/';
    site.set('sw.js',Buffer.concat([b.get('sw.js'),Buffer.from(`
      const put=Cache.prototype.put;
      Cache.prototype.put=async function(key,response){
        if(String(key).includes('${shellKey}'))return;
        return put.call(this,key,response);
      };`)]));
    const probe=await fresh.newPage();
    await probe.goto(new URL('/observer',url).href);
    const register=()=>probe.evaluate(async prefix=>{
      const reg=await navigator.serviceWorker.register(prefix+'sw.js',{updateViaCache:'none'});
      const worker=reg.installing||reg.waiting||reg.active;
      return new Promise(resolve=>{
        function check(){
          if(['redundant','activated'].includes(worker.state))resolve(worker.state);
        }
        worker.addEventListener('statechange',check);
        check();
      });
    },scope);
    assert.equal(await register(),'redundant');
    site=b;
    assert.equal(await register(),'activated');
    await fresh.setOffline(true);
    await probe.goto(url);
    assert.equal(await probe.title(),'B');
    assert.equal(await version(probe),'B');
    // Registration and Cache Storage have independent lifetimes. Exercise
    // loss of just the registration in this disposable browser context.
    assert.deepEqual(await profile(probe,'seed'),old);
    await fresh.setOffline(false);
    await probe.locator('#coffee-offline-panel button').first().click();
    await probe.getByText(/完整下載完成/).waitFor();
    await probe.goto(new URL('/observer',url).href);
    assert.equal(await probe.evaluate(async prefix=>{
      const registration=await navigator.serviceWorker.getRegistration(prefix);
      return registration.unregister();
    },scope),true);
    site=a;
    assetRequests.length=0;
    corrupt='assets/map.txt';
    assert.equal(await register(),'redundant','reject a corrupt map after registration loss');
    corrupt='';
    assert.equal(await register(),'activated');
    assert.deepEqual(assetRequests,['assets/map.txt','assets/map.txt'],'reuse unchanged full-download media');
    await fresh.setOffline(true);
    await probe.goto(url);
    assert.equal(await version(probe),'A');
    assert.equal(await map(probe),'map-A');
    assert.deepEqual(await profile(probe,'read'),old);
    await fresh.close();
    // Accelerate only the worker's inactivity timeout. Leave the panel's
    // independent three-minute silence watchdog on real time.
    const slowContext=await browser.newContext();
    function accelerated(release){
      const result=new Map(release);
      result.set('sw.js',Buffer.concat([release.get('sw.js'),Buffer.from(`
      const schedule=self.setTimeout.bind(self);
      self.setTimeout=(fn,ms,...args)=>schedule(fn,ms===90000?800:ms,...args);
      `)]));
      return result;
    }
    site=accelerated(a);
    const slowPage=await slowContext.newPage();
    await slowPage.goto(url);
    await slowPage.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.deepEqual(await profile(slowPage,'seed'),old);
    await slowPage.evaluate(()=>{window.battleMarker=1;});
    assetRequests.length=0;
    stallMap=true;
    const resumeDownload=slowPage.locator('#coffee-offline-panel button').first();
    await resumeDownload.click();
    await slowPage.getByText(/下載中斷.*逾時/).waitFor({timeout:7000});
    assert.deepEqual(assetRequests,['assets/a #%.txt','assets/map.txt']);
    stallMap='body';
    await resumeDownload.click();
    await slowPage.getByText(/下載中斷.*內容逾時/).waitFor({timeout:7000});
    assert.deepEqual(assetRequests,['assets/a #%.txt','assets/map.txt','assets/map.txt']);
    stallMap='slow';
    await resumeDownload.click();
    await slowPage.getByText(/完整下載完成/).waitFor();
    assert.deepEqual(assetRequests,['assets/a #%.txt','assets/map.txt','assets/map.txt','assets/map.txt','assets/test.wav']);
    assert.equal(await slowPage.evaluate(()=>window.battleMarker),1);
    await slowContext.setOffline(true);
    assert.equal(await map(slowPage),'map-A');
    assert.deepEqual(await profile(slowPage,'read'),old);
    // A stalled full-mode replacement must release the installing slot.
    // Keep A playable and retry only the unfinished B asset.
    await slowContext.setOffline(false);
    site=accelerated(b);
    assetRequests.length=0;
    for(const stall of [true,'body']){
      stallMap=stall;
      let timer;
      try{
        const deadline=new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('replacement stalled: '+stall)),7000);
        });
        assert.equal(await Promise.race([update(slowPage),deadline]),'redundant');
      }finally{clearTimeout(timer);}
      assert.equal(await map(slowPage),'map-A');
      assert.equal(await slowPage.evaluate(()=>window.battleMarker),1);
      assert.deepEqual(await profile(slowPage,'read'),old);
    }
    stallMap='slow';
    assert.equal(await update(slowPage),'installed');
    assert.deepEqual(assetRequests,Array(3).fill('assets/map.txt'));
    assert.equal(await map(slowPage),'map-A');
    const slowObserver=await slowContext.newPage();
    await slowObserver.goto(new URL('/observer',url).href);
    await drain(slowPage,slowObserver);
    const resumedSlow=await slowContext.newPage();
    await slowContext.setOffline(true);
    await resumedSlow.goto(url);
    assert.equal(await resumedSlow.title(),'B');
    assert.equal(await map(resumedSlow),'map-B');
    assert.deepEqual(await profile(resumedSlow,'read'),old);
    await slowContext.close();
    console.log('Passed stalled background replacement, slow retry and safe offline activation');
    console.log("Passed stalled headers and body, slow chunks, incremental same-tab retry and offline save");

    console.log('Passed re-registration, media digest failure, incremental retry and offline save');
    console.log('Passed first-install shell loss, retry and offline entry');
    console.log('Passed active full download recovery and offline switch with pre-control map');
    console.log('Passed pre-control HTTP cache recovery and stale map replacement');
    console.log('Passed cache read failure, digest refusal and live recovery');
    console.log('Passed simulated quota failure during play and full download');
    console.log('Passed first full download with waiting update, corrupt map retry and offline save');
    console.log('Passed cache interruption, waiting tabs, offline restart, migration backup and rollback');
  }finally{
    await browser?.close();
    server?.close();
    server?.closeAllConnections();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
