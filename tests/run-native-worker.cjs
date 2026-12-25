// Compare an existing native-engine operation in Node and Chromium.
// No media files or actual player saves are used or served.
const {spawnSync} = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const root=path.resolve(__dirname,'..');
function run(command,args,input){
  const result=spawnSync(command,args,{cwd:root,input,encoding:'utf8',maxBuffer:20*1024*1024,timeout:60000});
  if(result.error)throw result.error;
  if(result.status!==0)throw new Error(command+' failed: '+result.stderr);
  return result.stdout;
}
const fixtureCode="import json,runpy;fixture=runpy.run_path('scripts/test-native-pipe.py');print(json.dumps([fixture['document'](True),fixture['document'](False)]))";
const fixtures=JSON.parse(run('python',['-c',fixtureCode]));
async function main(){
 const server=http.createServer((req,res)=>{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Worker parity test</title>');return;}
   // Test-only workers pin randomness. No RNG override is present in the shipped adapter.
   if(['/qa-refine-low.mjs','/qa-refine-high.mjs'].includes(url.pathname)){
     const random=url.pathname.includes('low')?'0':'0.999999';
     res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
     res.end("import '/client/offline-api/native-worker.mjs'; Math.random=()=>"+random+";");
     return;
   }
   // Restrict the test host to existing/generated JavaScript source.
   if(!/^\/client\/(build|offline-api)\/[a-zA-Z0-9_.-]+\.(mjs|js)$/.test(url.pathname) && !/^\/browser-platform\/(local-api|local-store)\.mjs$/.test(url.pathname)){res.writeHead(404);res.end();return;}
   const source=path.join(root,url.pathname.slice(1));
   if(!fs.existsSync(source)){res.writeHead(404);res.end();return;}
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
   fs.createReadStream(source).pipe(res);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 let browser;
 try{
   browser=await chromium.launch({headless:true});
   const page=await browser.newPage();
   page.on('pageerror',e=>console.error('page:',e.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
   const checks=[];
   for(let i=0;i<fixtures.length;i++){
     const payload={doc:fixtures[i],body:{op:'secondJobsMigrate'}};
     const expected=JSON.parse(run('node',['scripts/native-ledger.mjs'],JSON.stringify(payload)));
     const actual=await page.evaluate(async payload=>{
       const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
       return runNativeWorker(payload,{timeoutMs:30000});
     },payload);
     assert.deepEqual(actual,expected);
     checks.push(i===0?'existing 13-character migration matches Node':'unchanged large document matches Node');
   }
   const rejected=await page.evaluate(async ()=>{
     const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
     try {await runNativeWorker({doc:{},body:{op:'not-an-operation'}});return false;}
     catch(e){return e.message==='unsupported';}
   });
   assert.equal(rejected,true);checks.push('unsupported operation fails closed');
   const integration=await page.evaluate(async fixture=>{
     const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
     const {createLocalApi}=await import('/browser-platform/local-api.mjs');
     const {openLocalStore}=await import('/browser-platform/local-store.mjs');
     const name='worker-login-test-'+crypto.randomUUID();
     const storage=await openLocalStore({name});
     const api=await createLocalApi({store:storage,migrateDocument:doc=>runNativeWorker({doc,body:{op:'secondJobsMigrate'}})});
     const send=async(action,method,body,token)=>{
       const headers={'content-type':'application/json'};
       if(token)headers['x-session']=token;
       const req=new Request(location.origin+'/api/'+action,{method,headers,body:JSON.stringify(body)});
       const resp=await api.handle(req,action);
       return {status:resp.status,body:await resp.json()};
     };
     try{
       const credentials={name:'preview_test',password:'test-only-password'};
       const reg=await send('register','POST',credentials);
       if(reg.status!==200)throw new Error('register '+JSON.stringify(reg));
       const saved=await send('save','PUT',{rev:0,wid:'workerfixture',doc:fixture},reg.body.token);
       if(saved.status!==200)throw new Error('save '+JSON.stringify(saved));
       const login=await send('login','POST',credentials);
       if(login.status!==200)throw new Error('login '+JSON.stringify(login));
       const stored=(await storage.read('local-profile')).value;
       const second=await send('login','POST',credentials);
       return {rev:login.body.rev,doc:login.body.doc,backup:stored.migrationBackup,secondRev:second.body.rev};
     }finally{api.close();indexedDB.deleteDatabase(name);}
   },fixtures[0]);
   const expected=JSON.parse(run('node',['scripts/native-ledger.mjs'],JSON.stringify({doc:fixtures[0],body:{op:'secondJobsMigrate'}})));
   assert.deepEqual(integration.doc,expected.doc);
   assert.deepEqual(integration.backup,{rev:1,doc:fixtures[0]});
   assert.equal(integration.rev,2);
   assert.equal(integration.secondRev,2);
   checks.push('actual native migration on browser login matches Node','migration backup and revision preserved','repeated login does not migrate twice');
   // Exercise only original native operations, with a small synthetic account.
   const initial={'characters.v1':'[]','account.v1':JSON.stringify({
     inventory:[{uid:'qa-discard',itemId:1110,cards:[4001],quality:0,affixes:[],tier:1,ilvl:1}],
     cards:{4001:3},kafra:100000000,materials:{},unlocks:[]
   })};
   const native=(doc,body)=>JSON.parse(run('node',['scripts/native-ledger.mjs'],JSON.stringify({doc,body})));
   // Select a valid ore using the existing Node implementation, not a hardcoded price.
   let buy,expectedBuy;
   for(const ore of [984,985,1010,1011,7620,7619,98501]){
     try{const body={op:'buy',ore,count:2,wid:'qa-buy-001'};expectedBuy=native(initial,body);buy=body;break;}catch{}
   }
   assert.ok(buy,'expected a valid original purchase fixture');
   const sell={op:'sell',uids:[],cards:[[4001,1]],wid:'qa-sell-001'};
   const discard={op:'discard',uid:'qa-discard',wid:'qa-drop-001'};
   const expectedSell=native(expectedBuy.doc,sell);
   const expectedDiscard=native(expectedSell.doc,discard);
   const operations=await page.evaluate(async({initial,buy,sell,discard})=>{
     const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
     const {createLocalApi}=await import('/browser-platform/local-api.mjs');
     const name='native-operations-'+crypto.randomUUID();
     const api=await createLocalApi({name,nativeOperation:(doc,body)=>runNativeWorker({doc,body})});
     async function send(action,method,body,token){
       const headers={'content-type':'application/json'};
       if(token)headers['x-session']=token;
       const res=await api.handle(new Request(location.origin+'/api/'+action,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),action);
       return {status:res.status,body:await res.json()};
     }
     try{
       const reg=await send('register','POST',{name:'op_test',password:'test-only-password'});
       const token=reg.body.token;
       const seeded=await send('save','PUT',{rev:0,wid:'qa-seed-001',doc:initial},token);
       if(seeded.status!==200)throw Error('fixture save failed');
       const bought=await send('op','POST',buy,token);
       const again=await send('op','POST',buy,token);
       const changed=await send('op','POST',{...buy,count:buy.count+1},token);
       const sold=await send('op','POST',sell,token);
       const discarded=await send('op','POST',discard,token);
       const missing=await send('op','POST',{...discard,wid:'qa-drop-002'},token);
       const unsupported=await send('op','POST',{op:'loot',wid:'qa-loot-001'},token);
       const read=await send('save','GET',undefined,token);
       return {bought,again,changed,sold,discarded,missing,unsupported,read};
     }finally{api.close();indexedDB.deleteDatabase(name);}
   },{initial,buy,sell,discard});
   const bag=doc=>{const a=JSON.parse(doc['account.v1']);return {kafra:a.kafra,materials:a.materials,cards:a.cards,inventory:a.inventory.map(x=>x.uid)}};
   for(const [key,result,rev] of [['bought',expectedBuy,2],['sold',expectedSell,3],['discarded',expectedDiscard,4]]){
     assert.equal(operations[key].status,200,JSON.stringify(operations[key]));
     assert.equal(operations[key].body.rev,rev);
     assert.deepEqual(bag(operations[key].body.doc),bag(result.doc));
     checks.push(key+' original native account results match Node');
   }
   assert.deepEqual(operations.again,operations.bought);checks.push('duplicate operation receipt is stable');
   assert.equal(operations.changed.status,409);checks.push('conflicting operation receipt rejected');
   assert.equal(operations.missing.status,400);checks.push('invalid native operation fails without commit');
   assert.equal(operations.unsupported.status,501);checks.push('combat operation remains explicitly unsupported');
   assert.equal(operations.read.body.rev,4);assert.deepEqual(bag(operations.read.body.doc),bag(expectedDiscard.doc));checks.push('operation effects persisted with exactly three revisions');
   // Verify both refine outcomes with the original rule and repository settings,
   // fixing the random sample only in the test harness.
   const character=JSON.parse(fixtures[1]['characters.v1'])[0];
   character.equipped={...(character.equipped??{}),weapon:'qa-refine'};
   const refineDoc={'characters.v1':JSON.stringify([character]),'account.v1':JSON.stringify({
     inventory:[{uid:'qa-refine',itemId:1110,cards:[4001],quality:0,affixes:[],tier:1,ilvl:1,refine:9}],
     cards:{},kafra:1000000,materials:Object.fromEntries([1010,1011,984,985,7620,7619,98501].map(id=>[id,100])),unlocks:[]
   })};
   const settingsText=fs.readFileSync(path.join(root,'client/offline-api/refine-settings.mjs'),'utf8');
   const rates=JSON.parse(settingsText.replace(/^export default /,'').replace(/;\s*$/,''));
   const refine={op:'refine',uid:'qa-refine',wid:'qa-refine-001'};
   const expectedRefine={};
   for(const [key,random] of [['low',0],['high',0.999999]]){
     expectedRefine[key]=JSON.parse(run('node',['--import','data:text/javascript,'+encodeURIComponent('Math.random=()=>'+random),'scripts/native-ledger.mjs'],JSON.stringify({doc:refineDoc,body:refine,run:{refineRates:rates}})));
   }
   assert.equal(expectedRefine.low.ok,true,'repository test fixture should succeed with low RNG');
   assert.equal(expectedRefine.high.ok,false,'repository test fixture should fail with high RNG');
   const refinements=await page.evaluate(async({refineDoc,refine})=>{
     const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
     const {createLocalApi}=await import('/browser-platform/local-api.mjs');
     const results={};
     for(const key of ['low','high']){
       const name='qa-refine-'+crypto.randomUUID();
       const api=await createLocalApi({name,nativeOperation:(doc,body)=>runNativeWorker({doc,body,run:{refineRates:{10:100}}},{workerUrl:new URL('/qa-refine-'+key+'.mjs',location.href)})});
       async function send(action,method,body,token){
         const headers={'content-type':'application/json'};
         if(token)headers['x-session']=token;
         const res=await api.handle(new Request(location.origin+'/api/'+action,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),action);
         return {status:res.status,body:await res.json()};
       }
       try{
         const reg=await send('register','POST',{name:'refine_test',password:'test-only-password'});
         const token=reg.body.token;
         const seeded=await send('save','PUT',{rev:0,wid:'qa-refine-seed',doc:refineDoc},token);
         if(seeded.status!==200)throw Error('refine fixture save failed');
         const first=await send('op','POST',refine,token);
         const repeat=await send('op','POST',refine,token);
         const read=await send('save','GET',undefined,token);
         results[key]={first,repeat,read};
       }finally{api.close();indexedDB.deleteDatabase(name);}
     }
     return results;
   },{refineDoc,refine});
   const refineBag=doc=>{
     const a=JSON.parse(doc['account.v1']);
     const c=JSON.parse(doc['characters.v1'])[0];
     // Starter normalization generates time-dependent UIDs for unrelated gear.
     // Compare the slot's underlying item and keep the refinement target UID exact.
     const equipped=Object.fromEntries(Object.entries(c.equipped??{}).map(([slot,uid])=>{
       const item=a.inventory.find(x=>x.uid===uid);
       assert.ok(item,'equipped item reference must exist');
       return [slot,uid==='qa-refine'?uid:item.itemId];
     }));
     return {materials:a.materials,gear:a.inventory.find(x=>x.uid==='qa-refine')?.refine??null,equipped};
   };
   for(const key of ['low','high']){
     assert.equal(refinements[key].first.status,200,JSON.stringify(refinements[key].first));
     assert.equal(refinements[key].first.body.ok,expectedRefine[key].ok);
     assert.deepEqual(refineBag(refinements[key].first.body.doc),refineBag(expectedRefine[key].doc));
     assert.deepEqual(refinements[key].first,refinements[key].repeat);
     assert.equal(refinements[key].read.body.rev,2);
     assert.deepEqual(refinements[key].read.body.doc,refinements[key].first.body.doc);
     assert.deepEqual(refineBag(refinements[key].read.body.doc),refineBag(expectedRefine[key].doc));
     checks.push('refine '+key+' outcome and persisted material/equipment match Node');
     checks.push('refine '+key+' replay never repeats consumption or random draw');
   }
   checks.push('client-provided refine rate override ignored');
   console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{try{if(browser)await browser.close();}finally{server.close();}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
