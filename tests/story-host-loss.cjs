// Destroy the actual page holding a validated report before IndexedDB write.
// The replacement page has only a queued request and the original session.
const assert=require('node:assert/strict');

async function attach({name,token,jobs,contract}){
  const {createLocalApi}=await import('/browser-platform/local-api.mjs');
  const {openLocalStore}=await import('/browser-platform/local-store.mjs');
  const {createReportedStoryLifecycle}=await import('/browser-platform/story-run.mjs');
  const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
  const {createSoloRunLifecycle}=await import('/client/offline-api/solo-run-adapter.mjs');
  const {default:environment}=await import('/client/offline-api/local-environment.mjs');
  const {default:talents}=await import('/client/offline-api/local-talents.mjs');
  const store=await openLocalStore({name});
  const state=window.hostTest={read:()=>store.read('local-profile'),lookups:[],clock:1000};
  const api=await createLocalApi({
    store:{...store,write:async(...args)=>{
      if(state.pause){
        state.blocked=true;
        return new Promise(()=>{});
      }
      return store.write(...args);
    }},
    runLifecycle:createSoloRunLifecycle({execute:runNativeWorker}),
    validateDocument:(doc,next)=>runNativeWorker({doc,body:{op:'secondJobsValidate',next,
      jobRules:environment.settings.jobs},talents}),
    storyLifecycle:createReportedStoryLifecycle({
      contract,environment,talents,now:()=>state.clock,
      readReport:id=>{state.lookups.push(id);return state.report},
      execute:(action,args)=>runNativeWorker({action,args,jobs},{workerUrl:'/qa-story.mjs'})
    })
  });
  state.send=async(action,body,status=200)=>{
    const response=await api.handle(new Request(location.origin+'/api/'+action,{
      method:body===undefined?'GET':action==='save'?'PUT':'POST',
      headers:{'x-session':token??''},body:JSON.stringify(body)
    }),action);
    const reply=await response.json();
    if(response.status!==status)throw Error(action+' expected '+status+' got '+response.status+' '+reply.error);
    if(reply.token)token=reply.token;
    return reply;
  };
  state.seed=async doc=>{
    const login=await state.send('register',{name:'hostqa',password:crypto.randomUUID()});
    const row=await state.read();
    await store.write('local-profile',row.revision,{...row.value,doc,future:{keep:7}});
    return login.token;
  };
  state.close=()=>{api.close();indexedDB.deleteDatabase(name)};
}

module.exports=async function hostLoss({page,contract,reports,project,cases}){
  for(const stage of ['sunken_story','prt_castle']){
    const {args,report}=reports.find(r=>r.report.stage===stage);
    const {char}=report,doc=args.profile.doc;
    const {promotion,job}=cases.find(c=>c.char===char&&c.stage===stage);
    const open={stage,char,key:'lost-host',storyProtocol:1};
    const options={name:'lost-'+crypto.randomUUID(),contract,jobs:contract.jobs};
    const ending=offer=>{
      const [next]=project([{...report,runLevel:report.level,promotion,doc,offers:offer.storyOffers}]);
      return {run:offer.run,rev:0,wid:'ending-'+offer.run,doc:next};
    };
    const tab=async()=>{
      const p=await page.context().newPage();
      await p.goto(page.url());
      await p.evaluate(attach,options);
      return p;
    };
    const first=await tab();
    let original,body;
    try{
      options.token=await first.evaluate(doc=>hostTest.seed(doc),doc);
      const offer=await first.evaluate(req=>hostTest.send('run',req),open);
      original=await first.evaluate(()=>hostTest.read());
      body=ending(offer);
      await first.evaluate(({body,report})=>{
        const t=hostTest;
        t.clock=101000;
        t.report={...report,run:body.run};
        t.pause=true;
        t.send('save',body).catch(e=>{t.failure=e.message});
      },{body,report});
      await first.waitForFunction(()=>hostTest.blocked||hostTest.failure);
      assert.equal(await first.evaluate(()=>hostTest.failure),undefined);
    }finally{await first.close()}

    const second=await tab();
    try{
      const read=()=>second.evaluate(()=>hostTest.read());
      const send=(action,body,status)=>second.evaluate(a=>hostTest.send(...a),[action,body,status??200]);
      assert.deepEqual(await read(),original);
      await second.evaluate(()=>{hostTest.clock=101000});
      const rejected=await send('save',body,400);
      assert.equal(rejected.error,'runRejected');
      assert.deepEqual(await second.evaluate(()=>hostTest.lookups),[body.run]);
      assert.deepEqual(await read(),original);
      assert.deepEqual((await send('local-runs')).pending,[{key:open.key,id:body.run}]);
      await send('local-run-cancel',{key:open.key,confirmCancel:true});
      await send('save',body,403);
      const retry=ending(await send('run',{...open,key:'replacement-host'}));
      assert.notEqual(retry.run,body.run);
      const pending=await read();
      await second.evaluate(({report,run})=>{
        hostTest.clock+=100000;
        hostTest.report={...report,run};
      },{report,run:body.run});
      await send('save',retry,400);
      assert.deepEqual(await read(),pending);
      await second.evaluate(run=>{hostTest.report.run=run},retry.run);
      const paid=await send('save',retry);
      assert.equal(paid.rev,1);
      const saved=await read();
      await second.evaluate(()=>{delete hostTest.report});
      assert.deepEqual(await send('save',retry),paid);
      assert.deepEqual(await read(),saved);
      const {value}=saved;
      assert.deepEqual(value.runs.map(r=>r.state),['cancelled','done']);
      assert.equal(value.future.keep,7);
      assert.equal(value.receipts.length,1);
      const [character]=JSON.parse(value.doc['characters.v1']);
      assert.equal(character.job,job);
      assert.equal(character.record.totalKills,report.kills);
      assert.equal(character.record.wins,1);
      const items=JSON.parse(value.doc['account.v1']).inventory;
      const rewards=value.runs[1].settleReply.storyItems;
      assert.equal(rewards.length,1);
      assert.equal(items.filter(i=>i.uid===rewards[0].uid).length,1);
      assert.deepEqual(items.filter(i=>i.uid!==rewards[0].uid),JSON.parse(doc['account.v1']).inventory);
      if(promotion)assert.deepEqual(value.promotionBackup.snapshot.doc,doc);
      else assert.equal(character.storyWeapon,true);
      console.log('PASS: '+stage+' report host closed before write, cancelled and paid once');
    }finally{
      await second.evaluate(()=>hostTest.close());
      await second.close();
    }
  }
};
