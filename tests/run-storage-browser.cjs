const http = require('node:http');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const files = new Map([
  ['/', 'text/html; charset=utf-8'],
  ['/tests/storage-browser.html', 'text/html; charset=utf-8'],
  ['/browser-platform/local-store.mjs', 'text/javascript; charset=utf-8'],
  ['/browser-platform/local-api.mjs', 'text/javascript; charset=utf-8'],
  ['/tests/local-api-browser.html', 'text/html; charset=utf-8'],
  ['/offline-api-preview.html', 'text/html; charset=utf-8'],
  ['/build/main-fixture.js', 'text/javascript; charset=utf-8'],
  ['/offline-api/offline-bootstrap.mjs', 'text/javascript; charset=utf-8'],
  ['/offline-api/backup-manager.html', 'text/html; charset=utf-8'],
  ['/offline-api/backup-manager.mjs', 'text/javascript; charset=utf-8'],
  ['/offline-api/local-store.mjs', 'text/javascript; charset=utf-8'],
  ['/offline-api/local-api.mjs', 'text/javascript; charset=utf-8'],
]);
function prepareFixture(fixture) {
  const client=path.join(fixture,'client'), platform=path.join(fixture,'browser-platform');
  fs.mkdirSync(client); fs.mkdirSync(platform);
  fs.writeFileSync(path.join(client,'index.html'),
    '<!doctype html><html><head></head><body><script type="module" crossorigin src="./build/main-fixture.js"></script></body></html>');
  fs.mkdirSync(path.join(client,'build'));
  fs.writeFileSync(path.join(client,'build','main-fixture.js'),
    'const response = await fetch("./api/health");\n' +
    'if (!response.ok || (await response.json()).database !== "IndexedDB") throw new Error("Fixture boot failed");\n' +
    'document.body.dataset.fixtureLoaded = "yes";\n');
  for(const name of ['prepare-offline-entry.py','local-store.mjs','local-api.mjs','offline-bootstrap.mjs','backup-manager.html','backup-manager.mjs']){
    fs.copyFileSync(path.join(root,'browser-platform',name),path.join(platform,name));
  }
  execFileSync('python3',[path.join(platform,'prepare-offline-entry.py')],{stdio:'inherit'});
  // The staging tree contains synthetic fixture files only, never the game.
  const pages=path.join(fixture,'pages');
  fs.mkdirSync(pages);
  fs.copyFileSync(path.join(client,'offline-api-preview.html'),path.join(pages,'offline-api-preview.html'));
  for(const dir of ['offline-api','build'])fs.cpSync(path.join(client,dir),path.join(pages,dir),{recursive:true});
  execFileSync('python3',[path.join(root,'browser-platform','prepare-pages-root.py'),pages],{stdio:'inherit'});
}
async function main() {
  const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'offline-entry-'));
  const server = http.createServer((req, res) => {
    const relative=req.url.replace(/^\/coffee-surviors(?=\/)/,'');
    if(relative==='/redirect-fixture'){res.writeHead(302,{Location:'https://offline.invalid/redirect-target'});res.end();return;}
    const type = files.get(relative);
    if (!type) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': type});
    const base=(relative==='/'||relative.startsWith('/offline-api/')||relative==='/offline-api-preview.html'||relative==='/build/main-fixture.js')?path.join(fixture,'pages'):root;
    fs.createReadStream(path.join(base, relative==='/'?'index.html':relative.slice(1))).pipe(res);
  });
  let browser;
  try {
    prepareFixture(fixture);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage();
    for (const test of ['storage-browser.html','local-api-browser.html']) {
      await page.goto('http://127.0.0.1:' + server.address().port + '/tests/' + test);
      await page.waitForSelector('#result[data-status]', {timeout:20000});
      const result=page.locator('#result');
      console.log(test + ': ' + await result.innerText());
      if (await result.getAttribute('data-status') !== 'passed') throw new Error(test + ' failed');
    }
    await previewStartupTest(browser,'http://127.0.0.1:'+server.address().port);
    await backupManagerTest(browser,'http://127.0.0.1:'+server.address().port);
  } finally {
    try { if (browser) await browser.close(); } finally { server.close(); fs.rmSync(fixture,{recursive:true,force:true}); }
  }
}
// Exercise the generated entry itself, never the original game or media.
async function previewStartupTest(browser,origin){
  const url=origin+'/coffee-surviors/offline-api-preview.html';
  const context=await browser.newContext();
  const page=await context.newPage(),checks=[],network=[];
  page.on('request',request=>network.push(request.url()));
  const loaded=()=>page.waitForSelector('html[data-offline-startup="module-loaded"] body[data-fixture-loaded="yes"]',{state:'attached'});
  const failed=()=>page.waitForSelector('html[data-offline-startup="failed"] #offline-startup-error');
  try {
    await page.goto(origin+'/coffee-surviors/');
    await page.waitForURL(url);await loaded();
    checks.push('project root navigates to the generated local entry using a relative Pages handoff');
    checks.push('generated preview initializes storage before importing the fixture client');
    const result=await page.evaluate(async()=>{
      const call=async(action,method='GET',body,token)=>{
        const response=await fetch('./api/'+action,{method,
          headers:{'content-type':'application/json',...(token?{'x-session':token}:{})},
          ...(body===undefined?{}:{body:JSON.stringify(body)})});
        return {status:response.status,body:await response.json()};
      };
      const reg=await call('register','POST',{name:'previewuser',password:'fixture-password'});
      const token=reg.body.token;
      const save=await call('save','PUT',{rev:0,wid:'preview-save-01',doc:{synthetic:'123'}},token);
      await call('save','GET');
      const unsupported=await call('fixture-unsupported');
      const remote=await fetch('https://offline.invalid/api/health');
      let redirectBlocked=false;
      try{await fetch('./redirect-fixture');}catch{redirectBlocked=true;}
      const beaconDiscarded=typeof navigator.sendBeacon==='function'&&navigator.sendBeacon('https://offline.invalid/beacon','discard');
      let websocketBlocked=false;
      try{new WebSocket('wss://offline.invalid/socket');}catch(e){websocketBlocked=e.name==='NotSupportedError';}
      await fetch('./api/fixture-unsupported?private=fixture-secret');
      await fetch('./api/fixture-unsupported/fixture-secret');
      return {register:reg.status,save:save.status,unsupported:unsupported.status,remote:remote.status,redirectBlocked,beaconDiscarded,websocketBlocked,diagnostics:globalThis.offlinePreviewDiagnostics()};
    });
    const {diagnostics,...outcome}=result;
    assert.deepEqual(outcome,{register:200,save:200,unsupported:501,remote:503,redirectBlocked:true,beaconDiscarded:true,websocketBlocked:true});
    assert.equal(diagnostics.events.find(e=>e.kind==='local-api'&&e.action==='fixture-unsupported').count,2);
    assert.equal(diagnostics.events.find(e=>e.action==='[other]').count,1);
    assert.ok(diagnostics.events.some(e=>e.kind==='local-api'&&e.status===401&&e.action==='save'));
    assert.ok(diagnostics.events.some(e=>e.kind==='external-fetch'));
    assert.ok(diagnostics.events.some(e=>e.kind==='websocket'));
    assert.ok(!JSON.stringify(diagnostics).includes('fixture-secret'));
    checks.push('startup diagnostics count unsupported requests without saving query strings or nested paths');
    checks.push('register and save through the actual installed local fetch; no remote fetch or socket');
    // A broken client module must not silently remove existing storage.
    await page.route('**/build/main-fixture.js',route=>route.abort());
    await page.reload();await failed();
    assert.match(await page.locator('#offline-startup-error').innerText(),/無法載入客戶端模組/);
    assert.equal(await page.locator('#offline-startup-error a').getAttribute('href'),'./offline-api/backup-manager.html');
    checks.push('broken client import shows retry and backup actions');
    await page.unroute('**/build/main-fixture.js');
    await page.getByRole('button',{name:'重新載入'}).click();await loaded();
    const reopened=await page.evaluate(async()=>{
      const signIn=await fetch('./api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'previewuser',password:'fixture-password'})});
      if(!signIn.ok)throw Error('Login after reload failed');
      const {token}=await signIn.json();
      const save=await fetch('./api/save',{headers:{'x-session':token}});
      return await save.json();
    });
    assert.equal(reopened.rev,1);assert.deepEqual(reopened.doc,{synthetic:'123'});
    checks.push('retry reloads the entry and preserves the earlier document');
    assert.ok(network.every(url=>url.startsWith(origin+'/coffee-surviors/')&&!url.includes('/api/')||url===origin+'/favicon.ico'));
    checks.push('no local API request escapes to HTTP server or remote origin');
    await page.addInitScript(()=>Object.defineProperty(globalThis,'indexedDB',{value:undefined,configurable:true}));
    await page.reload(); await failed();
    assert.match(await page.locator('#offline-startup-error').innerText(),/無法開啟本機服務/);
    assert.equal(await page.locator('body').getAttribute('data-fixture-loaded'),null);
    checks.push('storage unavailable stops startup before client import');
    console.log('offline-preview: '+JSON.stringify({passed:checks.length,checks},null,2));
  }finally{await context.close();}
}

async function backupManagerTest(browser,origin){
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage(),checks=[],network=[];
  page.on('request',request=>network.push(request.url()));
  function checked(name){checks.push(name);}
  async function waitStatus(value){await page.waitForFunction(text=>document.querySelector('#status').textContent.includes(text),value);}
  async function readDownload(id){
    const pending=page.waitForEvent('download');
    await page.locator(id).click();
    const download=await pending;
    return JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  }
  try{
    await page.goto(origin+'/coffee-surviors/offline-api/backup-manager.html');
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex, nofollow, noarchive');checked('generated manager requests no search indexing');
    await page.evaluate(async()=>{
      const {createLocalApi}=await import('./local-api.mjs');
      const api=await createLocalApi({runLifecycle:{
        open:async()=>({context:{synthetic:'fixture'},reply:{ok:true}}),
        settle:async()=>{throw Error('must not settle fixture');}
      }});
      const req=(action,method,body,token)=>api.handle(new Request(location.origin+'/api/'+action,{method,headers:{'content-type':'application/json',...(token?{'x-session':token}:{})},body:JSON.stringify(body)}),action);
      const reg=await req('register','POST',{name:'backupuser',password:'test-only-password'});
      if(reg.status!==200)throw Error('register fixture');
      const {token}=await reg.json();
      const seeded=await req('save','PUT',{rev:0,wid:'manager-seed-01',doc:{synthetic:'1'}},token);
      if(seeded.status!==200)throw Error('seed fixture');
      for(const key of ['pending-fixture-01','pending-fixture-02']){
        const opened=await req('run','POST',{key},token);
        if(opened.status!==200)throw Error('seed pending fixture');
      }
      api.close();
    });
    await page.locator('#name').fill('backupuser');await page.locator('#password').fill('incorrect-password');
    await page.locator('#sign-in').click();await waitStatus('不正確');checked('manager rejects incorrect local credentials');
    await page.locator('#password').fill('test-only-password');await page.locator('#sign-in').click();await waitStatus('已登入');
    assert.match(await page.locator('#revision').innerText(),/版本：1/);checked('manager loads at project subpath');
    assert.match(await page.locator('#pending-summary').innerText(),/2 筆/);
    assert.equal(await page.locator('#cancel-run').isDisabled(),true);
    await page.locator('#pending-run').selectOption('pending-fixture-01');
    assert.equal(await page.locator('#cancel-run').isDisabled(),true);checked('interrupted operation cancellation requires explicit confirmation');
    await page.locator('#confirm-cancel').check();
    await page.locator('#pending-run').selectOption('pending-fixture-02');
    assert.equal(await page.locator('#confirm-cancel').isChecked(),false);checked('changing cancellation target clears confirmation');
    await page.locator('#confirm-cancel').check();
    await page.locator('#cancel-run').click();await waitStatus('未完成流程已取消');
    assert.match(await page.locator('#pending-summary').innerText(),/1 筆/);
    assert.match(await page.locator('#revision').innerText(),/版本：1/);
    assert.equal(await page.locator('#pending-run option[value="pending-fixture-01"]').count(),1);
    assert.equal(await page.locator('#pending-run option[value="pending-fixture-02"]').count(),0);
    checked('selected cancellation removes only one pending entry without advancing save revision');
    const exported=await readDownload('#export-current');
    assert.deepEqual(exported,{format:'browser-platform-local-save-v1',sourceRev:1,doc:{synthetic:'1'}});checked('browser downloads portable document without profile metadata');
    const fileInput=page.locator('#backup-file');
    await fileInput.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('not-json')});
    await waitStatus('有效的 JSON');assert.equal(await page.locator('#restore').isDisabled(),true);checked('invalid JSON cannot be restored');
    assert.ok(await page.locator('#confirm').isDisabled());
    checked('cannot confirm before a valid file has been reviewed');
    const imported={...exported,doc:{synthetic:'2'}};
    await fileInput.setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported))});
    await waitStatus('尚未還原');assert.equal(await page.locator('#restore').isDisabled(),true);checked('restore requires explicit confirmation');
    await page.locator('#confirm').check();
    const warning=page.locator('#restore-warning');
    assert.match(await warning.innerText(),/1 筆.*pending-fixture-01/);
    assert.doesNotMatch(await warning.innerText(),/pending-fixture-02/);
    // A second tab opens a different run at the same revision and count.
    const other=await context.newPage();
    await other.goto(origin+'/coffee-surviors/offline-api/backup-manager.html');
    const before=await other.evaluate(async()=>{
      const {openLocalStore}=await import('./local-store.mjs');
      const store=await openLocalStore();
      const record=await store.read('local-profile');
      const runs=record.value.runs.map(r=>r.state==='open'?{...r,state:'cancelled'}:r);
      runs.push({key:'pending-fixture-03',id:crypto.randomUUID(),state:'open'});
      const result=await store.write('local-profile',record.revision,{...record.value,runs});
      store.close();
      return result;
    });
    await page.locator('#restore').click();await waitStatus('未完成流程已變更');
    assert.equal(await page.locator('#confirm').isChecked(),false);
    assert.equal(await page.locator('#restore').isDisabled(),true);
    assert.deepEqual(await other.evaluate(async()=>{
      const {openLocalStore}=await import('./local-store.mjs');
      const store=await openLocalStore();
      const record=await store.read('local-profile');
      store.close();
      return record;
    }),before);
    await other.close();
    checked('same-count pending swap in another tab blocks restore without any profile write');
    await page.locator('#refresh').click();await waitStatus('已重新讀取存檔。');
    assert.match(await warning.innerText(),/1 筆.*pending-fixture-03/);
    await page.locator('#confirm').check();
    // Concurrent document change in a second connection, preserving the current session.
    await page.evaluate(async()=>{
      const {openLocalStore}=await import('./local-store.mjs');
      const store=await openLocalStore();
      const record=await store.read('local-profile');
      await store.write('local-profile',record.revision,{...record.value,rev:record.value.rev+1,doc:{synthetic:'3'}});
      store.close();
    });
    await page.locator('#restore').click();await waitStatus('版本已變更');checked('stale restore is rejected');
    await page.locator('#refresh').click();await waitStatus('已重新讀取存檔。');
    assert.equal(await page.locator('#confirm').isChecked(),false);
    assert.equal(await page.locator('#restore').isDisabled(),true);checked('refresh resets confirmation');
    await page.locator('#confirm').check();await page.locator('#restore').click();await waitStatus('還原成功');
    assert.match(await page.locator('#revision').innerText(),/版本：3/);checked('restore succeeds after explicit refresh and confirmation');
    assert.match(await page.locator('#pending-summary').innerText(),/0 筆/);checked('restore clears pending journal list');
    assert.equal(await warning.textContent(),'');checked('reviewed cancellation warning clears on success');
    assert.deepEqual((await readDownload('#export-current')).doc,imported.doc);checked('restored document exported exactly');
    const previous=await readDownload('#export-previous');
    assert.deepEqual(previous,{format:exported.format,sourceRev:2,doc:{synthetic:'3'}});checked('prior snapshot is downloadable');
    const review=page.locator('#progress-review');
    const selectDoc=doc=>fileInput.setInputFiles({name:'local.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({...exported,doc}))});
    const stats={str:60,agi:15,vit:35,int:2,dex:21,luk:4,extension:{keep:1}};
    const look={gender:'f',hair:0,hairColor:3,cloth:0,future:{keep:true}};
    const record={runs:20,wins:7,totalKills:700,bestLevel:23,bestKills:100,bestTime:145,totalTime:1250,future:{keep:7}};
    const roster=[{id:'a',look,record,name:'<b>甲</b>',stats,job:'knight',level:90,exp:1234,jobLevel:42,jobExp:567,equipped:{weapon:'blade'},
      stagesCleared:['prontera','prt_castle'],mvpsDefeated:['drake','high_orc'],
      spec:0,talents:{'swordsman.0.sword_mastery':3,'knight.0.s1':1}},
      {id:'b',name:'乙',job:'wizard',level:85,jobLevel:40}];
    const gear=[{uid:'blade',itemId:1101,refine:7,quality:2,tier:3,ilvl:70,
      cards:[4001,4001],jewels:['g.int.0'],affixes:[{stat:'dex',value:2.25},{stat:'skill',skill:'bash',value:.1}]},{uid:'spare',itemId:1101},{uid:'shield',itemId:2101,refine:3}];
    const jewelsInBag={'g.int.0':3,'g.str.2':1,'g.str.1':0,'r.bash.3':1,'y.bash.reach.2':2};
    const stacks={jewels:jewelsInBag,cards:{4001:3,4017:1,4019:0},materials:{984:10,985:2,1010:1,1011:4}};
    const pets={poring:{intimacy:850,acc:true,extension:{keep:9}},lunatic:{intimacy:250},drops:{intimacy:0}};
    const history={runs:125,wins:50,totalKills:900,maxLevel:99,maxJobLevel:50,
      stages:['prontera','prt_castle'],jobs:['mage','merchant'],promotions:['alchemist'],
      kills:{poring:800,high_orc:100},future:{keep:true}};
    const original={'achievements.v1':JSON.stringify(history),'pets.v1':JSON.stringify({pets}),
      'characters.v1':JSON.stringify(roster),'account.v1':JSON.stringify({inventory:gear,kafra:250,...stacks})};
    await selectDoc(original);await waitStatus('尚未還原');
    await page.locator('#confirm').check();await page.locator('#restore').click();await waitStatus('還原成功');
    assert.equal(await review.textContent(),'');
    const priorHistoryBackup=await readDownload('#export-previous');
    const compareHistory=async next=>{
      const {'achievements.v1':ignored,...rest}=original;
      await selectDoc(next===undefined?rest:{...rest,'achievements.v1':JSON.stringify(next)});
      await waitStatus('尚未還原');
      await page.locator('#confirm:enabled').waitFor();
      assert.ok(await page.locator('#restore').isDisabled());
      return review.textContent();
    };
    const swappedHistory=await compareHistory({...history,jobs:['mage','archer'],promotions:['wizard'],
      stages:['prontera','payon'],kills:{poring:801,high_orc:99}});
    for(const label of ['職業','轉職','通關'])assert.ok(swappedHistory.includes('帳號成就缺少'+label+'紀錄：1 項'));
    assert.match(swappedHistory,/1 種魔物的擊殺數降低/);
    assert.doesNotMatch(swappedHistory,/總擊殺數/);
    const reduced=await compareHistory({...history,runs:124,wins:0,totalKills:899,maxLevel:90,maxJobLevel:42});
    for(const phrase of ['出戰次數 125 → 124','勝場 50 → 0','總擊殺數 900 → 899',
      '最高角色等級 99 → 90','最高職業等級 50 → 42'])assert.ok(reduced.includes(phrase),phrase);
    assert.match(await compareHistory(undefined),/備份缺少帳號成就資料/);
    for(const invalid of [null,[],{...history,runs:undefined},{...history,wins:-1},
      {...history,kills:{poring:'800'}},{...history,jobs:[null]}])
      assert.match(await compareHistory(invalid),/無法完整比對帳號成就/);
    assert.doesNotMatch(await compareHistory({...history,runs:126,jobs:['merchant','mage','archer'],
      kills:{high_orc:100,poring:800}}),/帳號成就/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    assert.deepEqual(await readDownload('#export-previous'),priorHistoryBackup);
    checked('account achievement totals, retired jobs, stages and per-monster losses previewed without writes');
    const comparePets=async next=>{
      const {'pets.v1':ignored,...rest}=original;
      await selectDoc(next===undefined?rest:{...rest,'pets.v1':JSON.stringify({pets:next})});
      await waitStatus('尚未還原');
      assert.ok(await page.locator('#restore').isDisabled());
      return review.textContent();
    };
    const swappedPets=await comparePets({poring:{intimacy:849},drops:{intimacy:1},sohee:{intimacy:250}});
    for(const phrase of ['缺少寵物：1 隻','親密度降低：1 隻','失去寵物飾品：1 隻'])
      assert.ok(swappedPets.includes(phrase),phrase);
    assert.match(await comparePets(undefined),/缺少寵物：3 隻/);
    assert.doesNotMatch(await comparePets({drops:pets.drops,lunatic:{intimacy:300,acc:true},poring:pets.poring}),/寵物|親密度/);
    for(const invalid of [null,[],{poring:null},{poring:{intimacy:1001}},{poring:{intimacy:5,acc:1}}])
      assert.match(await comparePets(invalid),/無法完整比對寵物/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    checked('pet swaps, intimacy decreases, accessory losses, absent and unknown collections previewed without writes');
    const compareAccount=async account=>{
      await selectDoc({...original,'account.v1':JSON.stringify(account)});
      await waitStatus('尚未還原');
      await page.locator('#confirm:enabled').waitFor();
      assert.ok(await page.locator('#restore').isDisabled());
      return review.textContent();
    };
    const compareStacks=changes=>compareAccount({kafra:250,inventory:gear,...stacks,...changes});
    // The socketed g.int.0 remains untouched. An extra lower quality
    // jewel cannot make up for a missing higher quality one in storage.
    const jewelSwap=await compareStacks({jewels:{...jewelsInBag,'g.int.0':2,'g.str.2':undefined,'g.str.1':2}});
    assert.ok(jewelSwap.includes('倉庫寶石減少：2 種（普通智力 3 → 2、稀有力量 1 → 0）。'),jewelSwap);
    assert.doesNotMatch(jewelSwap,/寶石不同|插卡|穿戴/);
    const skillSwap=await compareStacks({jewels:{...jewelsInBag,'y.bash.reach.2':1,'r.bash.3':0,'r.bash.4':2}});
    assert.match(skillSwap,/倉庫寶石減少：2 種（#r\.bash\.3 1 → 0、#y\.bash\.reach\.2 2 → 1）/);
    assert.match(await compareStacks({jewels:undefined}),/倉庫寶石減少：4 種（[^）]+…）/);
    assert.doesNotMatch(await compareStacks({jewels:{...jewelsInBag,'g.str.2':2,'g.int.0':3}}),/寶石/);
    for(const jewels of [null,[],{'g.str.2':-1},{'g.int.0':'1'}])
      assert.match(await compareStacks({jewels}),/無法完整比對倉庫寶石/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    assert.deepEqual(await readDownload('#export-previous'),priorHistoryBackup);
    checked('loose jewel losses by stat and quality, independent of sockets, without writes');
    const shifted=await compareStacks({cards:{4001:2,4019:2},materials:{984:11,985:1,1010:1,1011:4}});
    assert.ok(shifted.includes('倉庫卡片減少：2 種（#4001 3 → 2、#4017 1 → 0）。'));
    assert.ok(shifted.includes('倉庫材料減少：1 種（#985 2 → 1）。'));
    assert.doesNotMatch(shifted,/插卡|精煉|缺少目前/);
    const absent=await compareStacks({cards:undefined,materials:undefined});
    assert.match(absent,/倉庫卡片減少：2 種/);
    assert.match(absent,/倉庫材料減少：4 種（#984 10 → 0、#985 2 → 0、#1010 1 → 0…）/);
    checked('loose card and material losses by ID despite equal totals, omitted stacks and unchanged sockets');
    assert.doesNotMatch(await compareStacks({cards:{4017:1,4001:4}}),/倉庫卡片|倉庫材料/);
    for(const cards of [null,[],{4001:-1},{4001:1.5},{4001:'3'},{4001:{count:3}}]){
      const warning=await compareStacks({cards,materials:{}});
      assert.match(warning,/無法完整比對倉庫卡片/);
      assert.match(warning,/倉庫材料減少：4 種/);
    }
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    checked('gains and missing zero stacks ignored, unknown stack layouts warn without modifying the export');
    const losses=await compareAccount({kafra:50,inventory:[
      {uid:'new',itemId:1101},{uid:'shield',itemId:2101},{...gear[0],refine:6}
    ]});
    for(const warning of ['卡普拉點數 250 → 50','缺少目前的 1 件物品','精煉等級降低：2 件'])
      assert.ok(losses.includes(warning),warning);
    assert.doesNotMatch(losses,/穿戴配置/);
    checked('same-size replacement and lost refinements identified by UID, including omitted zero rank');
    await page.locator('#confirm').check();
    const reordered=await compareAccount({kafra:300,inventory:[gear[2],gear[1],{...gear[0],refine:8}]});
    assert.doesNotMatch(reordered,/精煉|卡普拉|缺少|無法比對/);
    const changedGear=blade=>compareAccount({kafra:250,inventory:[blade,gear[1],gear[2]]});
    const rankLoss=await compareStacks({inventory:[gear[2],{...gear[1],quality:5,tier:3,ilvl:90},
      {...gear[0],quality:0,tier:2,ilvl:69,refine:8}]});
    for(const label of ['裝備品質','裝備階級','物品等級'])assert.ok(rankLoss.includes(label+'降低：1 件。'),rankLoss);
    assert.doesNotMatch(rankLoss,/精煉|插卡|缺少|無法完整比對/);
    assert.doesNotMatch(await changedGear({...gear[0],quality:3,ilvl:71}),/品質|階級|物品等級|精煉/);
    for(const invalid of [{quality:undefined},{ilvl:null},{tier:'2'},{quality:-1},{tier:1.5},{refine:null}]){
      const warning=await changedGear({...gear[0],...invalid});
      assert.match(warning,/無法完整比對裝備成長/);
      assert.doesNotMatch(warning,/降低/);
    }
    const partialGear=await changedGear({...gear[0],tier:undefined,quality:1,refine:0});
    assert.match(partialGear,/無法完整比對裝備成長/);
    assert.match(partialGear,/裝備品質降低：1 件/);
    assert.match(partialGear,/精煉等級降低：1 件/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    assert.deepEqual(await readDownload('#export-previous'),priorHistoryBackup);
    checked('gear progression compared per UID despite compensating gains, legacy and incomplete fields without writes');
    const socketChanges=await changedGear({...gear[0],cards:[4001],jewels:['g.int.1'],
      affixes:[gear[0].affixes[0],{stat:'skill',skill:'firebolt',value:.1}]});
    for(const label of ['插卡','寶石','附加屬性'])assert.ok(socketChanges.includes(label+'不同：1 件。'),label);
    assert.doesNotMatch(socketChanges,/缺少|精煉|穿戴/);
    const stripped=await changedGear({uid:'blade',itemId:1101,refine:7});
    assert.match(stripped,/插卡不同：[\s\S]*寶石不同：[\s\S]*附加屬性不同：/);
    const equivalent=await compareAccount({...stacks,kafra:250,inventory:[{...gear[1],cards:[],jewels:[],affixes:[]},
      {...gear[0],affixes:[{value:2.25,stat:'dex'},gear[0].affixes[1]]},gear[2]]});
    assert.doesNotMatch(equivalent,/插卡|寶石|附加屬性|無法比對/);
    assert.match(await changedGear({...gear[0],cards:{unknown:1}}),/無法完整比對/);
    assert.match(await changedGear({...gear[0],affixes:[{stat:'dex',value:2}]}),/附加屬性不同/);
    checked('socket, jewel and affix changes include duplicates, stripped gear and skill IDs');
    checked('empty legacy arrays and key order compare cleanly, unknown layouts warn without writes');
    assert.match(await compareAccount({inventory:[gear[0],gear[0]]}),/無法比對/);
    assert.match(await compareAccount({}),/缺少物品清單/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    checked('reordering and upgrades avoid loss warnings, incomplete accounts flagged without writes');
    const compareBuild=async changes=>{
      await selectDoc({...original,'characters.v1':JSON.stringify([
        {...roster[1],talents:{}},{...roster[0],...changes}
      ])});
      await waitStatus('尚未還原');
      await page.locator('#confirm:enabled').waitFor();
      assert.ok(await page.locator('#restore').isDisabled());
      return review.textContent();
    };
    await page.locator('#confirm').check();
    const previousBeforeStats=await readDownload('#export-previous');
    const lostRecord=await compareBuild({record:{runs:19,wins:6,totalKills:650,bestLevel:21,
      bestKills:99,bestTime:144,totalTime:1200}});
    for(const phrase of ['角色戰績降低：<b>甲</b>（出戰次數 20 → 19','勝場 7 → 6','總擊殺數 700 → 650',
      '單場最高等級 23 → 21','單場最高擊殺數 100 → 99','最長生存秒數 145 → 144','累計戰鬥秒數 1250 → 1200'])
      assert.ok(lostRecord.includes(phrase),phrase);
    assert.doesNotMatch(lostRecord,/帳號成就|無法完整比對角色戰績/);
    assert.equal(await review.locator('b').count(),0);
    assert.doesNotMatch(await compareBuild({record:{...record,runs:21,future:null}}),/角色戰績/);
    for(const invalid of [undefined,null,[],{...record,bestTime:undefined},{...record,wins:-1},{...record,runs:'20'}])
      assert.ok((await compareBuild({record:invalid})).includes('無法完整比對角色戰績：<b>甲</b>。'));
    const mixed=await compareBuild({record:{...record,runs:21,wins:5,totalTime:null}});
    assert.match(mixed,/勝場 7 → 5/);
    assert.match(mixed,/無法完整比對角色戰績/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    assert.deepEqual(await readDownload('#export-previous'),previousBeforeStats);
    checked('individual records compared by ID with unchanged account totals and no snapshot writes');
    await page.locator('#confirm').check();
    const restyled=await compareBuild({look:{gender:'m',hair:1,hairColor:0,cloth:4}});
    assert.ok(restyled.includes('角色外觀不同：<b>甲</b>（性別、髮型、髮色、服裝染色）。'));
    assert.doesNotMatch(restyled,/無法完整比對角色外觀/);
    assert.equal(await review.locator('b').count(),0);
    assert.ok(!await page.locator('#confirm').isChecked());
    assert.doesNotMatch(await compareBuild({look:{cloth:0,hairColor:3,hair:0,gender:'f'}}),/角色外觀/);
    for(const invalid of [undefined,null,[],{...look,hair:-1},{...look,gender:'future'},{...look,cloth:'0'}]){
      assert.ok((await compareBuild({look:invalid})).includes('無法完整比對角色外觀：<b>甲</b>。'));
    }
    const dye=await compareBuild({look:{...look,cloth:1,hairColor:null}});
    assert.ok(dye.includes('角色外觀不同：<b>甲</b>（服裝染色）。'));
    assert.match(dye,/無法完整比對角色外觀/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    assert.deepEqual(await readDownload('#export-previous'),previousBeforeStats);
    checked('appearance changes by character ID, legacy zero hair and partial looks reviewed without writes');
    await page.locator('#confirm').check();
    const shiftedStats=await compareBuild({stats:{...stats,str:55,agi:20,vit:34,luk:5}});
    assert.ok(shiftedStats.includes('基本素質降低：<b>甲</b>（力量 STR 60 → 55、體質 VIT 35 → 34）。'),shiftedStats);
    assert.equal(await review.locator('b').count(),0);
    assert.doesNotMatch(await compareBuild({stats:{...stats,dex:25}}),/基本素質/);
    assert.doesNotMatch(await compareBuild({}),/基本素質/);
    for(const invalid of [undefined,null,[],{...stats,int:'2'},{...stats,luk:0},{...stats,agi:1.5}]){
      assert.ok((await compareBuild({stats:invalid})).includes('無法完整比對基本素質：<b>甲</b>。'));
    }
    const partial=await compareBuild({stats:{dex:20}});
    assert.match(partial,/靈巧 DEX 21 → 20/);
    assert.match(partial,/無法完整比對基本素質/);
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    assert.deepEqual(await readDownload('#export-previous'),previousBeforeStats);
    checked('base stat reductions survive offsetting gains and partial data without rotating either save');
    await page.locator('#confirm').check();
    const rollback=await compareBuild({exp:1233,jobExp:0});
    assert.ok(rollback.includes('角色經驗值 1234 → 1233'),rollback);
    assert.ok(rollback.includes('職業經驗值 567 → 0'),rollback);
    assert.doesNotMatch(rollback,/等級降低/);
    assert.equal(await review.locator('b').count(),0);
    assert.doesNotMatch(await compareBuild({level:91,exp:0,jobLevel:43,jobExp:1}),/經驗值/);
    assert.doesNotMatch(await compareBuild({exp:1235,job:'other',jobExp:0}),/經驗值/);
    assert.match(await compareBuild({job:'other',exp:0}),/角色經驗值 1234 → 0/);
    assert.doesNotMatch(await compareBuild({level:89,exp:0,jobLevel:41,jobExp:0}),/經驗值/);
    assert.doesNotMatch(await compareBuild({}),/經驗值|無法完整比對等級/);
    for(const changes of [{exp:undefined},{jobExp:null},{exp:-1},{jobExp:0.1},{level:'90'},{jobLevel:undefined}]){
      assert.match(await compareBuild(changes),/無法完整比對等級或經驗值：<b>甲<\/b>。/);
    }
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    checked('same-level XP rollback warns independently of level ups, job changes and missing fields without writing');
    await page.locator('#confirm').check();
    const moved=await compareBuild({spec:1,talents:{'swordsman.0.sword_mastery':2,'knight.1.s1':2}});
    assert.ok(moved.includes('專精不同：<b>甲</b>。'));
    assert.ok(moved.includes('天賦降低或移除：<b>甲</b>（2 項）。'));
    assert.equal(await review.locator('b').count(),0);
    assert.doesNotMatch(moved,/職業或轉職|等級降低/);
    const reset=await compareBuild({talents:undefined,spec:undefined});
    assert.match(reset,/專精不同/);
    assert.match(reset,/天賦降低或移除：.*（2 項）/);
    checked('rank losses detected across inherited and promoted talents even at equal total points, including spec zero');
    assert.doesNotMatch(await compareBuild({talents:{'knight.0.s1':1,'swordsman.0.sword_mastery':4}}),/專精|天賦/);
    for(const talents of [[1],{'future':{rank:1}},{'future':-1}]){
      assert.match(await compareBuild({talents}),/無法完整比對天賦/);
    }
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    checked('rank upgrades, reordered keys and legacy empty trees compare cleanly, unknown shapes warn without writes');
    const swapped=await compareBuild({stagesCleared:['prontera','sunken_story'],mvpsDefeated:['drake','drake']});
    assert.ok(swapped.includes('缺少通關紀錄：<b>甲</b>（1 關）。'));
    assert.ok(swapped.includes('缺少 MVP 擊敗紀錄：<b>甲</b>（1 種）。'));
    assert.equal(await review.locator('b').count(),0);
    const empty=await compareBuild({stagesCleared:undefined,mvpsDefeated:[]});
    assert.match(empty,/缺少通關紀錄：.*（2 關）/);
    assert.match(empty,/缺少 MVP 擊敗紀錄：.*（2 種）/);
    checked('per-character clears and MVP losses detected across same-size replacements, duplicates and absent lists');
    assert.doesNotMatch(await compareBuild({stagesCleared:['prt_castle','prontera','new'],
      mvpsDefeated:['high_orc','drake']}),/通關|MVP/);
    for(const stagesCleared of [null,{},['prontera',1]]){
      assert.match(await compareBuild({stagesCleared}),/無法完整比對通關/);
    }
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    checked('new clears and reordered victories compare cleanly, unknown histories warn without writes');
    const candidate={'characters.v1':JSON.stringify([
      {...roster[1],id:'other'},{...roster[0],job:'future',equipped:{weapon:'spare'},level:76,jobLevel:12,skills:{opaque:5}}
    ]),'future.v4':'{ "opaque": 1 }'};
    await selectDoc(candidate);await waitStatus('尚未還原');
    const message=await review.textContent();
    for(const phrase of ['缺少目前的帳號資料','目前 2 人，備份 2 人','還原後將移除：乙',
      '<b>甲</b>（角色等級 90 → 76）','職業等級 42 → 12','職業或轉職狀態不同：<b>甲</b>','穿戴配置不同：<b>甲</b>'])
      assert.ok(message.includes(phrase),phrase);
    assert.equal(await review.locator('b').count(),0);
    checked('equal-size rosters compared by ID, names rendered as text and job, account and level changes shown');
    await page.locator('#confirm').check();
    await selectDoc({'characters.v1':JSON.stringify([roster[0],roster[0]])});await waitStatus('有效的 JSON');
    assert.equal(await review.textContent(),'');
    assert.ok(await page.locator('#restore').isDisabled());
    assert.deepEqual((await readDownload('#export-current')).doc,original);
    assert.deepEqual((await readDownload('#export-previous')).doc,imported.doc);
    checked('duplicate IDs clear preview and approval without replacing either backup');
    await selectDoc(candidate);await waitStatus('尚未還原');
    await page.locator('#confirm').check();await page.locator('#restore').click();await waitStatus('還原成功');
    assert.deepEqual((await readDownload('#export-current')).doc,candidate);
    assert.deepEqual((await readDownload('#export-previous')).doc,original);
    checked('confirmed replacement preserves unknown jobs, skill data, original formatting and exact rollback');
    const undo=page.locator('#undo-promotion'),approve=page.locator('#confirm-promotion');
    assert.ok(await undo.isHidden());
    const refresh=async()=>{
      await page.locator('#refresh').click();
      await waitStatus('已重新讀取存檔。');
      await page.locator('#refresh:enabled').waitFor();
    };
    const promoted={...original,'future.v4':'{ "opaque": 1 }'};
    const initial={...promoted,'characters.v1':JSON.stringify([{...roster[0],job:'swordsman',jobLevel:50},roster[1]])};
    const peer=await context.newPage();
    await peer.goto(origin+'/coffee-surviors/offline-api/backup-manager.html');
    await peer.evaluate(async({initial,promoted,format})=>{
      const {openLocalStore}=await import('./local-store.mjs');
      const store=await openLocalStore(),record=await store.read('local-profile');
      const old=record.value,rev=old.rev+1,run=crypto.randomUUID(),wid='castle-receipt';
      const entry={id:run,state:'done',key:'castle-test',context:{
        kind:'story-v1',stage:'prt_castle',character_id:'a',rev}};
      await store.write('local-profile',record.revision,{...old,doc:promoted,rev:rev+1,
        receipts:[...old.receipts,{id:wid,signature:'fixture'}],runs:[...old.runs,entry],
        promotionBackup:{run,wid,snapshot:{format,sourceRev:rev,doc:initial}}});
      store.close();
    },{initial,promoted,format:exported.format});
    await refresh();
    assert.match(await page.locator('#promotion-review').innerText(),/<b>甲<\/b>（騎士 → 劍士）/);
    assert.equal(await page.locator('#promotion-review b').count(),0);
    assert.ok(await undo.isDisabled());
    await approve.check();
    await refresh();
    assert.ok(!await approve.isChecked()&&await undo.isDisabled());
    checked('only a recent promotion displays a literal character name and requires fresh approval');
    await approve.check();
    const racing=await peer.evaluate(async()=>{
      const {openLocalStore}=await import('./local-store.mjs');
      const store=await openLocalStore(),record=await store.read('local-profile');
      const runs=[...record.value.runs,{id:crypto.randomUUID(),key:'other-battle',state:'open'}];
      const result=await store.write('local-profile',record.revision,{...record.value,runs});
      store.close();
      return result;
    });
    await undo.click();await waitStatus('版本已變更');
    assert.deepEqual(await peer.evaluate(async()=>{
      const {openLocalStore}=await import('./local-store.mjs');
      const store=await openLocalStore(),record=await store.read('local-profile');
      store.close();return record;
    }),racing);
    await peer.close();
    await refresh();
    assert.ok(await approve.isDisabled()&&await undo.isDisabled());
    checked('a second tab opening a battle blocks promotion recovery without rotating either snapshot');
    await page.locator('#pending-run').selectOption('other-battle');
    await page.locator('#confirm-cancel').check();
    await page.locator('#cancel-run').click();await waitStatus('未完成流程已取消');
    await approve.check();await undo.click();await waitStatus('已撤銷轉職');
    assert.ok(await undo.isHidden());
    assert.deepEqual((await readDownload('#export-current')).doc,initial);
    assert.deepEqual((await readDownload('#export-previous')).doc,promoted);
    checked('explicit promotion recovery retains both whole documents and cannot be repeated');
    await page.locator('#sign-out').click();await waitStatus('已登出');assert.equal(await page.locator('#manager').isHidden(),true);checked('logout hides document controls');
    assert.ok(network.every(url=>url.startsWith(origin+'/coffee-surviors/offline-api/')||url===origin+'/favicon.ico'||url.startsWith('blob:')));checked('manager uses no remote or HTTP API requests');
    console.log('backup-manager: '+JSON.stringify({passed:checks.length,checks},null,2));
  }finally{await context.close();}
}
main().catch(err => { console.error(err); process.exitCode = 1; });
