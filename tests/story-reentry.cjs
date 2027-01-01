// Lose the story host after a competing ordinary save. Recover in a separate
// tab with no rule adapters, then retry with a new offer and fresh session.
module.exports=async function recover(page,staleDoc,promotion,job){
  const input=await page.evaluate(async doc=>{
    const t=window.storyTest,{send,check,open,id,store}=t;
    const patch={'achievements.v1':JSON.stringify({future:{marker:'保留'}})};
    const save={rev:0,wid:'ordinary-save',patch};
    const result=await send('save',save);
    check(result.rev===1,'autosave revision');
    const row=await store.read('local-profile');
    check(row.value.doc['achievements.v1']===patch['achievements.v1'],'missing autosave');
    const stale=t.stale={rev:0,wid:'old-ending',run:id,doc};
    await send('save',stale,409);
    await send('save',{...stale,rev:1},403);
    check((await store.read('local-profile')).revision===row.revision,'stale ending wrote data');
    t.disconnect();
    return {name:t.name,credentials:t.credentials,open,id,expected:row.value.doc};
  },staleDoc);
  const recovery=await page.context().newPage();
  try{
    await recovery.goto(page.url());
    await recovery.evaluate(async({name,credentials,open,id,expected})=>{
      const {createLocalApi}=await import('/browser-platform/local-api.mjs');
      const {openLocalStore}=await import('/browser-platform/local-store.mjs');
      const store=await openLocalStore({name}),api=await createLocalApi({store});
      const check=(ok,label)=>{if(!ok)throw Error(label)};
      let token;
      const send=async(action,body,status=200)=>{
        const response=await api.handle(new Request(location.origin+'/api/'+action,{
          method:body?'POST':'GET',headers:{'x-session':token??''},body:JSON.stringify(body)
        }),action);
        check(response.status===status,'recovery '+action+' got '+response.status);
        return response.json();
      };
      try{
        const login=await send('login',credentials);
        token=login.token;
        check(login.rev===1&&JSON.stringify(login.doc)===JSON.stringify(expected),'lost autosave on login');
        const {pending}=await send('local-runs');
        check(pending.length===2&&pending.some(r=>r.id===id&&r.key===open.key),'missing pending story');
        const cancel={key:open.key,confirmCancel:true};
        const read=()=>store.read('local-profile');
        const prior=await read();
        await send('local-run-cancel',{key:open.key},400);
        check((await read()).revision===prior.revision,'unconfirmed cancellation');
        await send('local-run-cancel',cancel);
        const row=await read();
        const runs=prior.value.runs.map(r=>r.id===id?{...r,state:'cancelled'}:r);
        check(JSON.stringify(row.value)===JSON.stringify({...prior.value,runs}),'unrelated cancellation edits');
        await send('local-run-cancel',cancel);
        check((await read()).revision===row.revision,'cancel replay wrote profile');
      }finally{api.close()}
    },input);
  }finally{await recovery.close()}
  await page.evaluate(async({expected,promotion,job})=>{
    const t=window.storyTest,{send,check,open,store}=t;
    await t.restart();
    await send('save',t.stale,401);
    await send('login',t.credentials);
    await send('run',open,403);
    const fresh=await send('run',{...open,key:'fresh-story'});
    check(fresh.run!==t.id&&fresh.storyOffers.length>0,'missing retry offer');
    const doc=await window.projectCastleRetry({char:open.char,stage:open.stage,promotion,
      doc:expected,offers:fresh.storyOffers,win:true,bossDefeated:true,time:5,baseExp:8});
    t.advance();
    const body={rev:1,wid:'fresh-ending',run:fresh.run,doc};
    const paid=await send('save',body);
    await t.restart();
    const read=()=>store.read('local-profile');
    const row=await read(),{value}=row;
    check(paid.rev===2&&value.rev===2&&value.future.keep===7,'retry revision');
    check(JSON.stringify(paid)===JSON.stringify(await send('save',body)),'retry receipt');
    await send('save',{...t.stale,rev:2},403);
    check((await read()).revision===row.revision,'replay changed retry');
    const {pending}=await send('local-runs');
    check(pending.length===1&&pending[0].key==='regular-run','other run lost');
    const done=value.runs.filter(r=>r.state==='done');
    const bag=JSON.parse(value.doc['account.v1']).inventory;
    const stats=JSON.parse(value.doc['achievements.v1']);
    const hero=JSON.parse(value.doc['characters.v1']).find(c=>c.id===open.char);
    check(done.length===1&&done[0].id===fresh.run&&done[0].settleReply.storyItems.length===1&&
      bag.length===JSON.parse(expected['account.v1']).inventory.length+1&&
      bag.some(i=>i.uid===done[0].settleReply.storyItems[0].uid),'retry grant');
    check(hero.job===job&&stats.future.marker==='保留'&&stats.runs===1&&stats.wins===1&&stats.totalKills===1,'retry progress');
    if(promotion)check(value.promotionBackup.run===fresh.run&&value.promotionBackup.snapshot.sourceRev===1&&
      JSON.stringify(value.promotionBackup.snapshot.doc)===JSON.stringify(expected),'retry backup');
    else check(!value.promotionBackup&&hero.storyWeapon===true,'ship recovery');
  },{expected:input.expected,promotion,job});
};
