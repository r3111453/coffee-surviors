// A second page hosts the experimental lifecycle in its own disposable DB.
// Neither the gameplay page nor its save request supplies the combat report.
const assert=require('node:assert/strict');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

module.exports=async function durable(page,host){
  const tab=await page.context().newPage();
  await tab.goto(page.url());
  await tab.route('**/qa-story.mjs',route=>route.fulfill({
    path:path.resolve(__dirname,'../browser-platform/story-run.mjs'),contentType:'text/javascript'
  }));
  const contract=JSON.parse(execFileSync('python3',['-c',
    "import json,runpy;print(json.dumps(runpy.run_path('browser-platform/prepare-worker-engine.py')['read_regular_run_contract'](story=True)))"
  ],{cwd:path.resolve(__dirname,'..'),encoding:'utf8'}));
  let capture,expected;
  await tab.exposeFunction('journal',async(action,args)=>{
    for(const key of Object.keys(args.profile))assert.ok(['doc','rev','runs'].includes(key));
    if(action==='open')return host(args);
    assert.equal(action,'settle');
    assert.ok(capture);
    const result=host({...args,report:capture});
    if(expected)assert.deepEqual(result,expected);
    expected=result;
    return result;
  });
  await tab.evaluate(async contract=>{
    const {createStoryLifecycle}=await import('./qa-story.mjs');
    const {createLocalApi}=await import('./offline-api/local-api.mjs');
    const {openLocalStore}=await import('./offline-api/local-store.mjs');
    const {createSoloRunLifecycle}=await import('./offline-api/solo-run-adapter.mjs');
    const {runNativeWorker}=await import('./offline-api/native-worker-client.mjs');
    const {default:environment}=await import('./offline-api/local-environment.mjs');
    const {default:talents}=await import('./offline-api/local-talents.mjs');
    const credentials={name:'endingqa',password:crypto.randomUUID()};
    const name='story-ending-'+crypto.randomUUID();
    const check=(ok,message)=>{if(!ok)throw Error(message)};
    const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    let store,api,token,interrupt=false;
    async function restart(){
      api?.close();
      store=await openLocalStore({name});
      api=await createLocalApi({
        store:{read:key=>store.read(key),close:()=>store.close(),write:(...args)=>{
          if(interrupt){interrupt=false;throw Error('test interruption before write')}
          return store.write(...args);
        }},
        runLifecycle:createSoloRunLifecycle({execute:runNativeWorker}),
        validateDocument:(doc,next)=>runNativeWorker({doc,body:{op:'secondJobsValidate',next,
          jobRules:environment.settings.jobs},talents}),
        storyLifecycle:createStoryLifecycle({contract,environment,talents,execute:window.journal})
      });
    }
    const read=()=>store.read('local-profile');
    async function send(action,body,status=200){
      const method=!body?'GET':action==='save'?'PUT':'POST';
      const response=await api.handle(new Request(location.origin+'/api/'+action,
        {method,headers:{'x-session':token??''},body:JSON.stringify(body)}),action);
      const result=await response.json();
      check(response.status===status,action+' got '+response.status+' '+result.error);
      if(result.token)token=result.token;
      return result;
    }
    window.begin=async({request,doc,rev})=>{
      await restart();
      await send('register',credentials);
      const row=await read();
      await store.write('local-profile',row.revision,{...row.value,doc,rev});
      return send('run',request);
    };
    window.finish=async body=>{
      const original=await read();
      const {run,rev}=body;
      check(rev===original.value.rev,'UI revision differs from run opening');
      const target=rev+1;
      interrupt=true;
      await send('save',body,500);
      check(!interrupt,'failure did not reach storage');
      await restart();
      check(equal(original,await read()),'partial write');
      // Retry in the same session, then lose the reply and sign in anew.
      const paid=await send('save',body);
      await restart();
      const login=await send('login',credentials);
      const row=await read();
      check(login.rev===target&&paid.rev===target&&equal(login.doc,row.value.doc),'login lost result');
      check(equal(paid,await send('save',body)),'receipt changed');
      await send('save',{...body,wid:'replayed-save'},409);
      await send('save',{...body,rev:target,wid:'another-save'},403);
      check(equal(row,await read()),'replay wrote profile');
      const {runs,receipts,promotionBackup}=row.value;
      check(runs.length===1&&runs[0].id===run&&runs[0].state==='done'&&receipts.length===1,'ledger');
      if(runs[0].context.stage==='prt_castle'){
        check(promotionBackup?.run===run&&equal(promotionBackup.snapshot.doc,original.value.doc),'promotion backup');
      }else check(!promotionBackup,'unexpected backup');
      api.close();
      return {doc:login.doc,reply:runs[0].settleReply,paid};
    };
  },contract);
  await page.bringToFront();
  return {
    open:(request,doc,rev)=>tab.evaluate(input=>window.begin(input),{request,doc,rev}),
    async finish(report,body){
      capture=structuredClone(report);
      const saved=await tab.evaluate(input=>window.finish(input),body);
      assert.deepEqual(saved.doc,expected.next.doc);
      assert.deepEqual(saved.reply,expected.reply);
      await tab.close();
      return {result:expected,paid:saved.paid};
    }
  };
};
