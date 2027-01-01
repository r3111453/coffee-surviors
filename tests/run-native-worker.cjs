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
   if(['/qa-refine-low.mjs','/qa-refine-high.mjs','/qa-settlement-high.mjs'].includes(url.pathname)){
     const random=url.pathname.includes('low')?'0':'0.999999';
     res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
     res.end("import '/client/offline-api/native-worker.mjs'; Math.random=()=>"+random+";");
     return;
   }
   if(url.pathname==='/wizard-combat.mjs'){
     res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
     fs.createReadStream(path.join(__dirname,'wizard-combat.mjs')).pipe(res);
     return;
   }
   if(url.pathname==='/qa-story.mjs'){
     res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
     res.end(`
       import '/client/offline-api/native-worker-host.mjs';
       import {nativeTransaction,configureTalents} from '/client/offline-api/native-engine.mjs';
       import talents from '/client/offline-api/local-talents.mjs';
       configureTalents(talents);
       import * as rules from '/client/build/soul_linker-JI7_ZzFw.js';
       import {createStoryJournal} from '/browser-platform/story-run.mjs';
       import environment from '/client/offline-api/local-environment.mjs';
       self.onmessage=({data})=>{
         const journal=createStoryJournal({nativeTransaction,rules,jobs:data.jobs,jobRules:environment.settings.jobs});
         try{
           const {action,args}=data;
           const result=action==='shipProbe'&&['storyOffers','normalizeLoad'].includes(args.body.op)?
             nativeTransaction(args.doc,args.body):
             action==='settleReported'?journal.settleReported(args.input,args.report):journal[action](args);
           self.postMessage({ok:true,result});
         }
         catch(error){self.postMessage({ok:false,error:error.field??error.message})}
       };
     `);
     return;
   }
   // Restrict the test host to existing/generated JavaScript source.
   if(!/^\/client\/(build|offline-api)\/[a-zA-Z0-9_.-]+\.(mjs|js)$/.test(url.pathname) && !/^\/browser-platform\/(local-api|local-store|story-run)\.mjs$/.test(url.pathname)){res.writeHead(404);res.end();return;}
   const source=path.join(root,url.pathname.slice(1));
   if(!fs.existsSync(source)){res.writeHead(404);res.end();return;}
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
   fs.createReadStream(source).pipe(res);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 let browser;
 try{
   browser=await chromium.launch({headless:true});
   const testContext=await browser.newContext();
   const page=await testContext.newPage();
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
       const resp=await api.handle(req,action.split('?')[0]);
       return {status:resp.status,body:await resp.json()};
     };
     try{
       const credentials={name:'preview_test',password:'test-only-password'};
       const reg=await send('register','POST',credentials);
       if(reg.status!==200)throw new Error('register '+JSON.stringify(reg));
       const saved=await send('save','PUT',{rev:0,wid:'workerfixture',doc:fixture},reg.body.token);
       if(saved.status!==200)throw new Error('save '+JSON.stringify(saved));
       // Resolve the same character from storage on each side of migration.
       // A room must never rewrite even the internal IndexedDB revision.
       async function train(token){
         const before=await storage.read('local-profile');
         const room=await send('training/open','POST',{char:'pipe-qa-12'},token);
         if(room.status!==200||!room.body.ticket||room.body.char!=='pipe-qa-12'||
            room.body.rev!==before.value.rev||JSON.stringify(room.body.doc)!==JSON.stringify(before.value.doc))
           throw Error('Training projection differs from stored save');
         const close=await send('training/close','POST',{ticket:room.body.ticket},token);
         if(!close.body.ok||(await storage.read('local-profile')).revision!==before.revision)
           throw Error('Training wrote to storage');
         return room.body.job;
       }
       const priorJob=await train(reg.body.token);
       const preset={v:1,j:priorJob,t:{bash:2},e:{},s:[2,1,1,1,1,1],d:1,p:''};
       const revision=(await storage.read('local-profile')).revision;
       const savedPreset=await send('presets/save','POST',{char:'pipe-qa-12',slot:0,data:preset},reg.body.token);
       if(!savedPreset.body.ok||(await storage.read('local-profile')).revision!==revision)
         throw Error('Preset write failed or mutated profile');
       const login=await send('login','POST',credentials);
       if(login.status!==200)throw new Error('login '+JSON.stringify(login));
       const stored=(await storage.read('local-profile')).value;
       const second=await send('login','POST',credentials);
       const promotedJob=await train(second.body.token);
       const list=await send('presets?char=pipe-qa-12','GET',undefined,second.body.token);
       if(JSON.stringify(list.body.presets[0].data)!==JSON.stringify(preset))
         throw Error('Lost original job preset during migration');
       return {rev:login.body.rev,doc:login.body.doc,backup:stored.migrationBackup,secondRev:second.body.rev,priorJob,promotedJob};
     }finally{api.close();indexedDB.deleteDatabase(name);}
   },fixtures[0]);
   const expected=JSON.parse(run('node',['scripts/native-ledger.mjs'],JSON.stringify({doc:fixtures[0],body:{op:'secondJobsMigrate'}})));
   assert.deepEqual(integration.doc,expected.doc);
   assert.deepEqual(integration.backup,{rev:1,doc:fixtures[0]});
   assert.equal(integration.rev,2);
   assert.equal(integration.secondRev,2);
   assert.deepEqual([integration.priorJob,integration.promotedJob],['swordsman','knight']);
   checks.push('first job preset survives native promotion and repeated login without changing profile revision');
   checks.push('training reads the current job before and after migration without writing to IndexedDB');
   checks.push('actual native migration on browser login matches Node','migration backup and revision preserved','repeated login does not migrate twice');
   await page.evaluate(require('./promotion-recovery.cjs'));
   checks.push('castle backup rotation survives failed writes and concurrent restores across two connections');
   await require('./story-journal.cjs')({page,run,root});
   checks.push('14 castle promotions, 42 starting and 42 follow-up skill effects without media, gates, relogins, choices and upgrade prerequisites');
   checks.push('18 ship and 28 castle story journals persist native grants and reject replay, stale or altered saves');
   checks.push('ship and castle recover after autosave conflicts, cross-tab cancellation and fresh settlement');
   checks.push('authenticated story saves bind run and session, preserve ordinary runs and reject duplicate or racing writes');
   // Start from the original castle settlement, then exercise all 42
   // specializations through the browser API with disposable saves.
   const catalog=JSON.parse(fs.readFileSync(path.join(root,'admin/talents.json')));
   const builds=JSON.parse(run('node',['--input-type=module','-e',`
     import './scripts/native-host.mjs';
     import {nativeSecondJobCastleSettlement,nativeTransaction} from './native-engine.mjs';
     import fs from 'node:fs';
     const {jobs,nodes}=JSON.parse(fs.readFileSync('admin/talents.json'));
     const result=[];
     for(const {id,base} of jobs.filter(j=>j.rank===2)){
       const c={id:'reset-qa',name:'Reset QA',job:base,slot:0,level:1,exp:0,jobLevel:50,jobExp:0,
         stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1},talents:{},look:{gender:'m',hair:1,hairColor:0,cloth:0},
         equipped:{},levelRules:5,starterGiven:true,record:{runs:0,wins:0,totalKills:0,bestTime:0,bestLevel:0,bestKills:0,totalTime:0},
         stagesCleared:[],mvpsDefeated:[]};
       const inherited=Object.keys(nodes).find(k=>nodes[k].job===base&&nodes[k].row===0&&nodes[k].branch===0);
       c.talents[inherited]=1;
       const doc={'characters.v1':JSON.stringify([c]),'account.v1':JSON.stringify({inventory:[],cards:{},kafra:200,materials:{},unlocks:[]})};
       const settled=nativeSecondJobCastleSettlement(doc,c.id,id).doc;
       for(let spec=0;spec<3;spec++){
         const [promoted]=JSON.parse(settled['characters.v1']);
         promoted.spec=spec;
         const skill=Object.keys(nodes).find(k=>nodes[k].job===id&&nodes[k].row===0&&nodes[k].branch===spec&&nodes[k].learn);
         promoted.talents[skill]=1;
         nativeTransaction(settled,{op:'secondJobsValidate',next:{...settled,'characters.v1':JSON.stringify([promoted])}});
         result.push(promoted);
       }
     }
     fs.writeFileSync(1,JSON.stringify(result));process.exit(0);
   `]));
   assert.equal(builds.length,42);
   for(const [id,node] of Object.entries(catalog.nodes))assert.ok(id.startsWith(node.job+'.'));
   const resets=await page.evaluate(async builds=>{
     const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
     const {createLocalApi}=await import('/browser-platform/local-api.mjs');
     const name='reset-'+crypto.randomUUID();
     const api=await createLocalApi({name,nativeOperation:(doc,body)=>runNativeWorker({doc,body})});
     const credentials={name:'reset_qa',password:'test-only-password'};
     let token,rev=0;
     async function send(action,body,status=200){
       const res=await api.handle(new Request(location.origin+'/api/'+action,{
         method:action==='save'?'PUT':'POST',headers:{'x-session':token??''},body:JSON.stringify(body)
       }),action);
       const value=await res.json();
       if(res.status!==status)throw Error(action+' expected '+status+' got '+res.status+' '+value.error+' at '+rev);
       return value;
     }
     try{
       token=(await send('register',credentials)).token;
       const other={id:'other',job:'swordsman',custom:{keep:true}};
       const results=[];
       let prior;
       for(const [i,c] of builds.entries()){
         const doc={'characters.v1':JSON.stringify([{...c,custom:123},other]),
           'account.v1':JSON.stringify({inventory:[],cards:{},kafra:200,materials:{},unlocks:[],custom:true}),'future.v1':'[42]'};
         const body={op:'secondSpecReset',char:c.id,wid:'reset-op-'+i};
         if(i===0){
           const poor={...doc,'account.v1':'{"kafra":199,"inventory":[],"cards":{},"materials":{},"unlocks":[]}'};
           await send('save',{rev:rev++,wid:'reset-poor',doc:poor});
           await send('op',body,400);
           await send('op',{...body,char:'missing'},400);
           await send('op',{...body,char:'other'},400);
         }
         await send('save',{rev:rev++,wid:'reset-seed-'+i,doc});
         if(prior){
           const stale=await send('op',prior);
           if(stale.rev!==rev||stale.doc['characters.v1']!==doc['characters.v1'])throw Error('stale build');
         }
         const reset=await send('op',body);
         if(reset.rev!==++rev||JSON.stringify(await send('op',body))!==JSON.stringify(reset))throw Error('duplicate debit');
         await send('op',{...body,char:'other'},409);
         results.push(reset.doc);
         prior=body;
       }
       const login=await send('login',credentials);
       if(login.rev!==rev||JSON.stringify(login.doc)!==JSON.stringify(results.at(-1)))throw Error('reset lost on login');
       return results;
     }finally{api.close();indexedDB.deleteDatabase(name);}
   },builds);
   for(const [i,doc] of resets.entries()){
     const {spec,talents,...character}=builds[i];
     const inherited=Object.fromEntries(Object.entries(talents).filter(([id])=>catalog.nodes[id].job!==character.job));
     assert.equal(Object.keys(inherited).length,1);
     assert.deepEqual(JSON.parse(doc['characters.v1']),[{...character,talents:inherited,custom:123},{id:'other',job:'swordsman',custom:{keep:true}}]);
     assert.deepEqual(JSON.parse(doc['account.v1']),{inventory:[],cards:{},kafra:0,materials:{},unlocks:[],custom:true});
     assert.equal(doc['future.v1'],'[42]');
   }
   checks.push('42 castle builds reset once for 200 Kafra, retaining first job talents and unknown fields');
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
     // Compare the exact refinement target and consumed materials; unrelated
     // starter gear may have empty slots or runtime-generated identifiers.
     const targetEquipped=Object.entries(c.equipped??{}).filter(([,uid])=>uid==='qa-refine').map(([slot])=>slot).sort();
     return {materials:a.materials,gear:a.inventory.find(x=>x.uid==='qa-refine')?.refine??null,targetEquipped};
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
   // Exercise the original settlement engine with existing registry data and a
   // synthetic document. No stage/monster/reward values are authored here.
   const rules=JSON.parse(fs.readFileSync(path.join(root,'client/rules.json'),'utf8'));
   let stageId,mobId;
   for(const [id,stage] of Object.entries(rules.stages)){
     if(stage.arena||stage.story)continue;
     const mob=(stage.waves??[]).flatMap(w=>w.pool??[]).find(m=>Object.hasOwn(rules.cardDrops,m));
     if(mob){stageId=id;mobId=mob;break;}
   }
   assert.ok(stageId&&mobId,'existing registry must supply a settlement fixture');
   const lootChar=JSON.parse(fixtures[1]['characters.v1'])[0];
   const lootDoc={'characters.v1':JSON.stringify([lootChar]),'account.v1':JSON.stringify({inventory:[],cards:{},kafra:0,materials:{},unlocks:[]})};
   // The fixture uses the generated checkout defaults and supported patches.
   // It does not simulate server database settings or an opening validator.
   const envText=fs.readFileSync(path.join(root,'client/offline-api/run-environment.mjs'),'utf8');
   const env=JSON.parse(envText.replace(/^export default /,'').replace(/;\s*$/,''));
   const contractText=fs.readFileSync(path.join(root,'client/offline-api/regular-run-contract.mjs'),'utf8');
   const runContract=JSON.parse(contractText.replace(/^export default /,'').replace(/;\s*$/,''));
   assert.ok(Object.hasOwn(runContract.stages,stageId),'fixture must be an ordinary supported stage');
   const context={stage:stageId,character_id:lootChar.id,request:{},extra_monsters:env.stageMonsters[stageId]??[],cap:runContract.stages[stageId],dropRates:env.drops,cardRates:env.cardRates,equipmentRates:env.equipmentRates,groupPool:false,rollSettlement:true};
   const loot={op:'loot',key:'qa-settlement-01',secs:1,kills:{[mobId]:1},dr:{[mobId]:[0,1]}};
   const nodeLoot=JSON.parse(run('node',['--import','data:text/javascript,'+encodeURIComponent('Math.random=()=>0.999999'),'scripts/native-ledger.mjs'],JSON.stringify({doc:lootDoc,body:loot,run:context})));
   assert.ok(nodeLoot.granted.cards.length>0,'existing fixture produces a card reward');
   const settlement=await page.evaluate(async({lootDoc,loot,context,fixtureCardId})=>{
     const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
     const {createLocalApi}=await import('/browser-platform/local-api.mjs');
     const options={workerUrl:new URL('/qa-settlement-high.mjs',location.href)};
     async function rejected(payload){
       try{await runNativeWorker(payload,options);return null;}catch(error){return error.message;}
     }
     const direct=await runNativeWorker({doc:lootDoc,body:loot,run:context},options);
     const alteredSettings=await runNativeWorker({doc:lootDoc,body:loot,run:{...context,extra_monsters:['not-a-real-fixture-monster'],dropRates:{},equipmentRates:{},cardRates:{[fixtureCardId]:{rate:0,scope:'kill'}}}},options);
     const injectedTalents=await rejected({doc:lootDoc,body:loot,run:context,talents:{}});
     const noSnapshot=await rejected({doc:lootDoc,body:loot});
     const groupSnapshot=await rejected({doc:lootDoc,body:loot,run:{...context,groupPool:true}});
     const invalidMob=await rejected({doc:lootDoc,body:{...loot,kills:{'not-a-real-fixture-monster':1},dr:{}},run:context});
     let engineCalls=0,clock=100000;
     const {createSoloRunLifecycle}=await import('/client/offline-api/solo-run-adapter.mjs');
     const name='qa-native-settlement-'+crypto.randomUUID();
     const api=await createLocalApi({name,runLifecycle:createSoloRunLifecycle({
       now:()=>clock,
       execute:payload=>{engineCalls++;return runNativeWorker(payload,options);}
     })});
     const send=async(action,method,body,token)=>{
       const headers={'content-type':'application/json'};
       if(token)headers['x-session']=token;
       const response=await api.handle(new Request(location.origin+'/api/'+action,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),action);
       return {status:response.status,body:await response.json()};
     };
     try{
       const reg=await send('register','POST',{name:'loot_test',password:'test-only-password'});
       const token=reg.body.token;
       const seed=await send('save','PUT',{rev:0,wid:'qa-loot-seed',doc:lootDoc},token);
       if(seed.status!==200)throw Error('settlement fixture save failed');
       const open={key:loot.key,stage:context.stage,char:context.character_id};
       const badChar=await send('run','POST',{...open,char:'missing-fixture-character'},token);
       const badStage=await send('run','POST',{...open,stage:'missing-fixture-stage'},token);
       const party=await send('run','POST',{...open,party:'synthetic-lobby'},token);
       const difficulty=await send('run','POST',{...open,mult:2},token);
       const wrongProtocol=await send('run','POST',{...open,sl:true,vd:true},token);
       const wrongBuild=await send('run','POST',{...open,bv:'invalid'},token);
       const opened=await send('run','POST',open,token);
       const openAgain=await send('run','POST',open,token);
       const tooEarly=await send('op','POST',{...loot,secs:1000},token);
       const tooMany=await send('op','POST',{...loot,kills:{[Object.keys(loot.kills)[0]]:100000}},token);
       clock+=2000;
       const first=await send('op','POST',loot,token);
       const again=await send('op','POST',loot,token);
       const altered=await send('op','POST',{...loot,dr:{}},token);
       const read=await send('save','GET',undefined,token);
       return {direct,alteredSettings,injectedTalents,noSnapshot,groupSnapshot,invalidMob,badChar,badStage,party,difficulty,wrongProtocol,wrongBuild,opened,openAgain,tooEarly,tooMany,first,again,altered,read,engineCalls};
     }finally{api.close();indexedDB.deleteDatabase(name);}
   },{lootDoc,loot,context,fixtureCardId:rules.cardDrops[mobId]});
   const lootBag=doc=>{
     const a=JSON.parse(doc['account.v1']);
     return {cards:a.cards,materials:a.materials,kafra:a.kafra,inventory:a.inventory.map(x=>x.itemId).sort()};
   };
   assert.deepEqual(settlement.direct.granted,nodeLoot.granted);
   assert.deepEqual(lootBag(settlement.direct.doc),lootBag(nodeLoot.doc));
   checks.push('existing solo settlement reward and account projection match Node');
   assert.deepEqual(settlement.alteredSettings.granted,nodeLoot.granted);
   assert.deepEqual(lootBag(settlement.alteredSettings.doc),lootBag(nodeLoot.doc));
   assert.equal(settlement.injectedTalents,'invalidRunSnapshot');
   checks.push('settlement configuration is sourced from repository snapshot, not caller overrides');
   assert.equal(settlement.noSnapshot,'invalidRunSnapshot');
   assert.equal(settlement.groupSnapshot,'invalidRunSnapshot');
   checks.push('settlement worker rejects missing context and group context');
   assert.equal(settlement.invalidMob,'loot.monster');
   checks.push('existing native monster validation rejects invalid fixture');
   for(const key of ['badChar','badStage','party','difficulty','wrongProtocol','wrongBuild'])assert.equal(settlement[key].status,400,key);
   checks.push('regular run adapter rejects unknown character/stage and unsupported options');
   assert.equal(settlement.opened.status,200);
   assert.deepEqual(settlement.opened.body.cap,context.cap);
   assert.deepEqual(settlement.opened.body,settlement.openAgain.body);
   checks.push('regular run opening uses existing server capability output and stable identity');
   assert.equal(settlement.tooEarly.status,400);
   assert.equal(settlement.tooMany.status,400);
   checks.push('default speed timing and report size guards reject invalid settlements');
   assert.equal(settlement.first.status,200,JSON.stringify(settlement.first));
   assert.deepEqual(settlement.first.body.granted,nodeLoot.granted);
   assert.deepEqual(lootBag(settlement.first.body.doc),lootBag(nodeLoot.doc));
   assert.equal(settlement.first.body.rev,2);
   checks.push('existing settlement result commits through optional run journal');
   assert.equal(settlement.again.status,200);
   assert.equal(settlement.again.body.again,true);
   assert.deepEqual(settlement.again.body.granted,settlement.first.body.granted);
   assert.equal(settlement.altered.status,409);
   assert.equal(settlement.engineCalls,1);
   assert.equal(settlement.read.body.rev,2);
   assert.deepEqual(settlement.read.body.doc,settlement.first.body.doc);
   checks.push('settlement replay and conflicting intent never invoke engine twice');
   // Full opt-in local API smoke path with a genuine existing creator fixture.
   // Generate it by calling the checkout's existing test, not inventing a
   // character, item, or stage. The web server still serves scripts only.
   run('node',['scripts/test-starter-rules.mjs']);
   const starterFixtures=JSON.parse(fs.readFileSync(path.join(root,'var/starter-projections.json'),'utf8'));
   assert.ok(starterFixtures.length>0);
   const starter=starterFixtures[0].after;
   const firstCharacter=JSON.parse(starter['characters.v1'])[0];
   // The checkout's test-starter-entry.py uses prontera for the first run.
   assert.ok(Object.hasOwn(runContract.stages,'prontera'),'existing first stage must be supported');
   const smokeContext=await browser.newContext();
   try {
     const smoke=await smokeContext.newPage();
     const origin='http://127.0.0.1:'+server.address().port;
     const requested=[];
     smoke.on('request',r=>requested.push(r.url()));
     await smoke.goto(origin);
     const result=await smoke.evaluate(async({starter,charId,charName})=>{
       const {enableOfflineApiPreview}=await import('/client/offline-api/offline-bootstrap.mjs');
       await enableOfflineApiPreview({nativeWorker:true,regularRuns:true});
       const credentials={name:'starter_smoke',password:'test-only-password'};
       async function call(action,method='GET',body,token){
         const headers={'content-type':'application/json',...(token?{'x-session':token}:{})};
         const response=await fetch('/api/'+action,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
         const data=await response.json();
         if(!response.ok)throw Error(action+' '+response.status+' '+String(data.error)+' '+String(data.field??''));
         return data;
       }
       const environment=await call('environment');
       const registered=await call('register','POST',{...credentials,doc:{}});
       const token=registered.token;
       await call('name','POST',{char:charId,name:charName},token);
       const saved=await call('save','PUT',{rev:registered.rev,wid:'starter-smoke-save',doc:starter},token);
       const state=await call('save','GET',undefined,token);
       const start={key:'starter-smoke-run',stage:'prontera',char:charId,mult:1,bv:'2026-12-01T18:20:30.000Z',sl:true,vd:true,sd:true};
       const opened=await call('run','POST',start,token);
       // Closing immediately (zero reported kills) exercises the existing
       // settlement transport; no battle simulation or reward data is invented.
       const report={op:'loot',key:start.key,secs:0,kills:{},dr:{}};
       const settled=await call('op','POST',report,token);
       const replay=await call('op','POST',report,token);
       const final=await call('save','GET',undefined,token);
       return {environmentRevision:environment.revision,registered:registered.rev,saved:saved.rev,
         created:JSON.parse(state.doc['characters.v1'])[0].id,opened:typeof opened.run==='string',
         settled:settled.rev,replay:replay.again,final};
     },{starter,charId:firstCharacter.id,charName:firstCharacter.name});
     assert.equal(result.registered,0);
     assert.equal(result.saved,1);
     assert.equal(result.created,firstCharacter.id);
     assert.equal(result.opened,true);
     assert.equal(result.settled,2);
     assert.equal(result.replay,true);
     assert.equal(result.final.rev,2);
     // Reload the page and bootstrap again: a new login must retrieve the
     // exact persisted account from the same browser origin.
     await smoke.reload();
     const reopened=await smoke.evaluate(async()=>{
       const {enableOfflineApiPreview}=await import('/client/offline-api/offline-bootstrap.mjs');
       await enableOfflineApiPreview({nativeWorker:true,regularRuns:true});
       const response=await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},
         body:JSON.stringify({name:'starter_smoke',password:'test-only-password'})});
       if(!response.ok)throw Error('reload login '+response.status);
       return response.json();
     });
     assert.equal(reopened.rev,result.final.rev);
     assert.deepEqual(reopened.doc,result.final.doc);
     assert.ok(requested.every(url=>url===origin+'/'||url.startsWith(origin+'/client/')||url===origin+'/favicon.ico'),
       'bootstrap smoke must not send HTTP API calls or load external resources');
     checks.push('real bootstrap: registration, existing starter creation, first-stage opening, zero-kill settlement, replay and login after reload');
   }finally{await smokeContext.close();}
   console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{try{if(browser)await browser.close();}finally{server.close();}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
