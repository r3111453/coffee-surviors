const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function checkStories({page,run,root}){
  run('node',['scripts/test-story-rules.mjs']);
  const cases=JSON.parse(fs.readFileSync(path.join(root,'var/story-fixtures.json')));
  assert.equal(cases.filter(c=>c.stage==='prt_castle').length,28);
  assert.equal(cases.filter(c=>c.stage==='sunken_story').length,18);
  const jobs=JSON.parse(fs.readFileSync(path.join(root,'admin/talents.json'))).jobs.map(({id,base,rank})=>({id,base,rank}));
  await page.evaluate(async jobs=>{
    const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
    window.story=(action,args)=>runNativeWorker({action,args,jobs},{workerUrl:'/qa-story.mjs'});
  },jobs);
  const reports=JSON.parse(fs.readFileSync(path.join(root,'var/story-reports.json')));
  assert.equal(reports.length,46);
  const browserDocs=await page.evaluate(async reports=>{
    const docs=[];
    for(const {args:input,report} of reports){
      const {next}=await window.story('settleReported',{input,report});
      docs.push(next.doc);
      try{
        await window.story('settleReported',{input,report:{...report,baseExp:report.baseExp+1}});
      }catch(error){
        if(error.message==='invalidStoryRun')continue;
        throw error;
      }
      throw Error('worker accepted an extra point of experience');
    }
    return docs;
  },reports.map(({args,report})=>({args,report})));
  assert.deepEqual(browserDocs,reports.map(r=>r.saved));
  await require('./story-preflight.cjs')(page,cases[0]);
  const opened=await page.evaluate(async cases=>{
    const out=[];
    for(const {before,char,stage} of cases){
      const request={char,stage,key:'story-key',storyProtocol:1};
      const profile={doc:before,rev:7,runs:[],future:{keep:1}};
      const args={profile,request,id:'story-id',now:1000};
      const {context,reply}=await window.story('open',args);
      if(reply.storyOffersVersion!==1||!reply.storyOffers.length)throw Error('missing offers');
      profile.runs.push({id:args.id,key:request.key,state:'open',context,openReply:reply});
      out.push(profile);
    }
    return out;
  },cases);
  const inputs=cases.map(({char,stage,promotion,before},i)=>({char,stage,promotion,doc:before,
    offers:opened[i].runs[0].openReply.storyOffers}));
  const project=list=>JSON.parse(run('node',['scripts/test-story-rules.mjs','--project','--batch'],JSON.stringify(list)));
  const projections=project(inputs);
  await require("./story-api.cjs")({page,run,cases,project,reports});
  const losses=project([0,18].map(i=>({...inputs[i],win:false,bossDefeated:true})));
  await page.evaluate(async({opened,projections,cases,losses})=>{
    const {openLocalStore,RevisionConflict}=await import('/browser-platform/local-store.mjs');
    const name='story-qa-'+crypto.randomUUID();
    const check=(ok,msg)=>{if(!ok)throw Error(msg)};
    const reject=async(action,args)=>{
      try{await window.story(action,args)}catch(e){
        check(['invalidStoryRun','bad','character.job'].includes(e.message),e.message);return;
      }
      throw Error('unexpected story acceptance: '+action);
    };
    let db=await openLocalStore({name});
    try{
      for(const [i,profile] of opened.entries()){
        const {char,job,stage}=cases[i],id='story-id',now=101000;
        const args={profile,id,next:projections[i],now};
        const row=await db.write(char,0,profile);
        const {next,reply}=await window.story('settle',args);
        const [c]=JSON.parse(next.doc['characters.v1']);
        const bag=JSON.parse(next.doc['account.v1']).inventory;
        check(c.job===job&&c.level===70&&c.jobLevel===(stage==='prt_castle'?1:50),char);
        const stats=JSON.parse(next.doc['achievements.v1']);
        check(stats.runs===1&&stats.wins===1&&stats.totalKills===1&&
          stats.kills[stage==='prt_castle'?'high_orc':'drake']===1,'double counted story');
        check(next.rev===8&&reply.storyItems.length===1&&next.future.keep===1,'grant');
        check(bag.filter(item=>item.uid===reply.storyItems[0].uid).length===1,'inventory');
        await db.write(char,row.revision,next);
        db.close();db=await openLocalStore({name});
        const saved=await db.read(char);
        check(JSON.stringify(saved.value)===JSON.stringify(next),'reload');
        if(i===0){
          // Two independent connections see an already-paid swordsman and
          // a different legacy swordsman missing the same catalog weapon.
          const {preflightShipWeapons}=await import('/browser-platform/story-run.mjs');
          const key='local-profile';
          const [base]=JSON.parse(cases[i].before['characters.v1']);
          const idle={...base,id:'legacy',slot:1,equipped:{},stagesCleared:[stage]};
          const doc={...next.doc,'characters.v1':JSON.stringify([c,idle])};
          await db.write(key,0,{...next,doc});
          const peer=await openLocalStore({name});
          try{
            const execute=input=>window.story('shipProbe',input);
            const attempt=store=>preflightShipWeapons({store,revision:1,execute});
            const results=await Promise.allSettled([attempt(db),attempt(peer)]);
            check(results.filter(r=>r.status==='fulfilled'&&r.value.count===1).length===1,'shared payout');
            check(results.some(r=>r.status==='rejected'&&r.reason instanceof RevisionConflict),'shared conflict');
            db.close();db=await openLocalStore({name});
            const stored=await db.read(key);
            const ledger=stored.value.shipBackfillV1;
            const items=JSON.parse(stored.value.doc['account.v1']).inventory;
            check(stored.revision===2&&ledger.claims.length===1&&ledger.claims[0].char===idle.id&&
              JSON.stringify(ledger.snapshot.doc)===JSON.stringify(doc),'shared backup');
            check(JSON.stringify(items.slice(0,-1))===JSON.stringify(bag)&&
              items.at(-1).itemId===bag.at(-1).itemId&&items.at(-1).uid!==bag.at(-1).uid,'shared item');
            check((await preflightShipWeapons({store:db,revision:2,execute})).count===0&&
              (await peer.read(key)).revision===2,'shared replay');
          }finally{peer.close()}
        }
        if(i!==0&&i!==18)continue;
        await reject('settle',{...args,profile:saved.value});
        const request={key:'retry-key',char,stage,storyProtocol:1};
        const retry={profile:saved.value,id:'new-id',now,request};
        check(!(await window.story('open',retry)).reply.storyOffers.length,'duplicate offer');
        for(const patch of [{storyProtocol:0},{party:'x'},{skip:true},{char:'missing'}])
          await reject('open',{...retry,request:{...request,...patch}});
        if(stage==='prt_castle'){
          const novice=structuredClone(profile);
          const [base]=JSON.parse(novice.doc['characters.v1']);
          base.jobLevel=49;
          novice.doc['characters.v1']=JSON.stringify([base]);
          await reject('open',{...retry,profile:novice});
          const [promoted]=JSON.parse(args.next['characters.v1']);
          promoted.job='wizard';
          await reject('settle',{...args,next:{...args.next,'characters.v1':JSON.stringify([promoted])}});
        }
        for(const mutate of [a=>a.runs=5,a=>a.wins=0,a=>a.totalKills=100,a=>a.kills.poring=7]){
          const a=JSON.parse(args.next['achievements.v1']);
          mutate(a);
          await reject('settle',{...args,next:{...args.next,'achievements.v1':JSON.stringify(a)}});
        }
        const future=structuredClone(profile);
        future.doc['achievements.v1']=JSON.stringify({extension:{level:37}});
        await reject('settle',{...args,profile:future});
        const consumed=structuredClone(profile);
        consumed.runs.push({...saved.value.runs[0],id:'already-paid'});
        await reject('settle',{...args,profile:consumed});
        await reject('settle',{...args,now:999});
        await reject('settle',{...args,profile:{...profile,rev:8}});
        await reject('settle',{...args,id:'other'});
        for(const alter of [a=>a.kafra++,a=>a.inventory.shift(),a=>a.inventory.at(-1).quality++,
          a=>a.inventory.push(a.inventory[0])]){
          const a=JSON.parse(args.next['account.v1']);alter(a);
          await reject('settle',{...args,next:{...args.next,'account.v1':JSON.stringify(a)}});
        }
        const loss=losses[i===0?0:1];
        const chars=JSON.parse(loss['characters.v1']),ach=JSON.parse(loss['achievements.v1']);
        chars[0].stagesCleared=[stage];ach.stages=[stage];
        const repaired=await window.story('settle',{...args,next:{...loss,
          'characters.v1':JSON.stringify(chars),'achievements.v1':JSON.stringify(ach)}});
        const lost=JSON.parse(repaired.next.doc['achievements.v1']);
        check(lost.runs===1&&lost.wins===0&&lost.totalKills===1,'loss stats');
        for(const mutate of [r=>r.runs=2,r=>r.wins=2,r=>r.bestKills++,r=>r.bestTime++]){
          const [c]=JSON.parse(loss['characters.v1']);
          mutate(c.record);
          await reject('settle',{...args,next:{...loss,'characters.v1':JSON.stringify([c])}});
        }
        check(repaired.reply.unfinishedStory.stage===stage&&!repaired.reply.storyItems.length,'loss');
        check(!JSON.parse(repaired.next.doc['characters.v1'])[0].stagesCleared.includes(stage),'false victory');
        let conflict=false;
        try{await db.write(char,row.revision,repaired.next)}catch(e){conflict=e instanceof RevisionConflict}
        check(conflict&&JSON.stringify((await db.read(char)).value)===JSON.stringify(next),'stale commit');
      }
    }finally{db.close();indexedDB.deleteDatabase(name)}
  },{opened,projections,cases,losses});
};
