// Exercise the real fetch handler, worker and IndexedDB with disposable profiles.
module.exports=async function storyApi({page,run,cases,project,reports}){
  const contract=JSON.parse(run('python',['-c',
    "import json,runpy;print(json.dumps(runpy.run_path('browser-platform/prepare-worker-engine.py')['read_regular_run_contract'](story=True)))"]));
  await require('./story-host-loss.cjs')({page,contract,reports,project,cases});
  await page.exposeFunction('projectCastleRetry',input=>project([input])[0]);
  const {jobs,nodes}=require('../admin/talents.json');
  const inherited={swordsman:'0.tempered',mage:'1.coldbolt_bolts',archer:'0.owls_eye',
    acolyte:'0.angelus',thief:'0.toxicology',merchant:'0.overcharge',taekwon:'0.mild_wind'};
  const combat=jobs.filter(j=>j.rank===2).flatMap(({id,base})=>{
    const i=cases.findIndex(c=>c.promotion===id);
    if(i<0||!inherited[base])throw Error('missing castle fixture '+id);
    return [0,1,2].map(branch=>{
      const options=Object.entries(nodes).filter(([,n])=>n.job===id&&n.branch===branch&&
        n.learn&&n.points===0&&!n.requires.length);
      if(options.length!==1)throw Error('check starting skills '+id+'/'+branch);
      const [[talent,{learn:skill}]]=options;
      if(id==='wizard'&&skill!==['meteor_storm','frost_nova','jupitel_thunder'][branch])throw Error('wizard skill mismatch');
      const tree=Object.entries(nodes).filter(([,n])=>n.job===id&&n.branch===branch);
      const second=tree.filter(([,n])=>n.learn&&n.points===15);
      const passives=tree.filter(([,n])=>n.col===2&&n.points<15).sort((a,b)=>a[1].points-b[1].points);
      if(second.length!==1||passives.length!==3||passives.some(([,n])=>n.maxRank!==5))
        throw Error('check second skill progression '+id+'/'+branch);
      const [[target,node]]=second;
      const children=(parent,points)=>tree.filter(([,n])=>n.points===points&&n.requires.some(r=>r.id===parent));
      const [[first,rank]]=children(talent,5);
      const [[follow]]=children(first,15);
      const upgrades=children(target,20).map(([key])=>key);
      if(upgrades.length!==2)throw Error('check skill paths '+target);
      return [i,'combat',branch,talent,skill,{target,learn:node.learn,upgrades,
        passives:passives.map(([key])=>key),extra:{[first]:rank.maxRank,[follow]:4-rank.maxRank}}];
    });
  });
  if(combat.length!==42)throw Error('check second job coverage');
  for(const [i,mode,branch,talent,skill,advanced] of [...combat,[0,'ship'],[18,'castle'],[19,'loss'],[1,'race'],[20,'login'],[21,'prior'],[2,'partial'],[22,'sharedLoss'],[0,'recover'],[18,'recover']]){
    const {stage,char,promotion,before,job}=structuredClone(cases[i]);
    if(mode==='combat'){
      const [c]=JSON.parse(before['characters.v1']);
      c.talents={[c.job+'.'+inherited[c.job]]:1};
      before['characters.v1']=JSON.stringify([c]);
    }
    if(mode==='castle'){
      const [c]=JSON.parse(before['characters.v1']);
      c.pet='poring';
      c.exp=17;
      c.talents={'swordsman.0.tempered':3,'swordsman.0.bash_dmg':5,
        'swordsman.0.shout_weaken':5,'swordsman.0.deep_cut':2};
      before['characters.v1']=JSON.stringify([c]);
      before['pets.v1']=JSON.stringify({pets:{poring:{intimacy:749,at:101},lunatic:{intimacy:333,at:102}}});
    }
    if(mode==='castle'||mode==='ship'||mode==='sharedLoss')
      before['achievements.v1']=JSON.stringify({future:{history:['保留',null,7]},flag:false});
    if(mode==='sharedLoss'){
      const [active]=JSON.parse(before['characters.v1']);
      const other={...active,id:'other',slot:1,name:'Other',equipped:{},stagesCleared:[stage],
        mvpsDefeated:['osiris'],record:{...active.record,runs:7,wins:3,totalKills:56}};
      before['characters.v1']=JSON.stringify([active,other]);
    }
    if(mode==='prior'||mode==='partial'){
      const [c]=JSON.parse(before['characters.v1']);
      Object.assign(c.record,{runs:7,wins:3,totalKills:31,totalTime:47,bestTime:16,bestKills:10});
      before['characters.v1']=JSON.stringify([c]);
      before['achievements.v1']=JSON.stringify({runs:99,kills:{high_orc:4},
        ...mode==='prior'?{wins:60,totalKills:340}:{}});
    }
    const offers=await page.evaluate(async({contract,stage,char,before})=>{
      const {createLocalApi}=await import('/browser-platform/local-api.mjs');
      const {openLocalStore}=await import('/browser-platform/local-store.mjs');
      const {createSoloRunLifecycle}=await import('/client/offline-api/solo-run-adapter.mjs');
      const {createStoryLifecycle}=await import('/browser-platform/story-run.mjs');
      const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
      const {default:environment}=await import('/client/offline-api/local-environment.mjs');
      const {default:talents}=await import('/client/offline-api/local-talents.mjs');
      const name='story-api-'+crypto.randomUUID(),store=await openLocalStore({name});
      const credentials={name:'storyqa',password:crypto.randomUUID()};
      let token,clock=1000,api;
      const state=window.storyTest={store,credentials,name,disconnect:()=>api.close()};
      const check=state.check=(ok,label)=>{if(!ok)throw Error(label)};
      const options={name,runLifecycle:createSoloRunLifecycle({execute:runNativeWorker}),
        validateDocument:(doc,next)=>runNativeWorker({doc,body:{op:'secondJobsValidate',next,jobRules:environment.settings.jobs},talents}),
        storyLifecycle:createStoryLifecycle({contract,environment,talents,now:()=>clock,
          execute:async(action,args)=>{
            check(!('session' in args.profile||'pass' in args.profile),'private profile');
            const result=await window.story(action,args);
            if(action==='settle'&&state.race)await state.race();
            return result;
          }})};
      state.advance=()=>{clock+=100000};
      state.restart=async()=>{api?.close();api=await createLocalApi(options)};
      state.close=()=>{api.close();store.close();indexedDB.deleteDatabase(name)};
      await state.restart();
      const send=state.send=async(action,body,status=200)=>{
        const method=body===undefined?'GET':action==='save'?'PUT':'POST';
        const response=await api.handle(new Request(location.origin+'/api/'+action,
          {method,headers:{'x-session':token??''},body:JSON.stringify(body)}),action);
        const reply=await response.json();
        check(response.status===status,action+' expected '+status+' got '+response.status+' '+reply.error);
        if(reply.token)token=reply.token;
        return reply;
      };
      await send('local-promotion-backup',undefined,401);
      await send('register',credentials);
      await send('local-promotion-backup',undefined,404);
      const record=await store.read('local-profile');
      await store.write('local-profile',record.revision,{...record.value,doc:before,future:{keep:7}});
      const key='story-request',open=state.open={key,stage,char,storyProtocol:1,sl:true,sd:true,vd:true};
      for(const bad of [{sl:false},{bv:'bad'},{extra:1},{mult:2},{party:'x'}])
        await send('run',{...open,...bad},400);
      const ordinary=await send('run',{key:'regular-run',stage:'prontera',char});
      const reply=await send('run',open);
      check(reply.run===(await send('run',open)).run&&reply.cap.mob===Number.MAX_SAFE_INTEGER,'opening receipt');
      state.id=reply.run;
      await send('op',{op:'loot',key},403);
      const pulse={rev:0,wid:'heartbeat',rk:{key},patch:{}};
      await send('save',{...pulse,run:ordinary.run},403);
      await send('save',{...pulse,patch:{'characters.v1':null}},400);
      check((await send('save',pulse)).rev===0,'checkpoint');
      await state.restart();
      check((await send('save',pulse)).rev===0,'heartbeat replay');
      clock+=100000;
      return reply.storyOffers;
    },{contract,stage,char,before});
    const [doc]=project([{char,stage,promotion,doc:before,offers,win:mode!=='loss'&&mode!=='sharedLoss',bossDefeated:true,
      time:mode==='castle'?10:1,baseExp:mode==='castle'?25:0}]);
    if(mode==='recover'){
      try{await require('./story-reentry.cjs')(page,doc,promotion,job)}
      finally{await page.evaluate(()=>{window.storyTest.close();delete window.storyTest})}
      continue;
    }
    await page.evaluate(async({doc,job,mode,stage,before,promotion,branch,talent,skill,advanced})=>{
      const t=window.storyTest,{id,open,send,store,check}=t;
      const read=()=>store.read('local-profile');
      try{
        const body={run:id,wid:'settlement',rev:0,...mode==='ship'?{patch:doc}:{doc}};
        const retained=c=>JSON.stringify(c.talents)===JSON.stringify(JSON.parse(before['characters.v1'])[0].talents);
        const checkPets=(save,value)=>{
          const {pets}=JSON.parse(save['pets.v1']);
          check(pets.poring.intimacy===value&&pets.lunatic.intimacy===333,'incorrect pet recovery');
        };
        if(mode==='castle'){
          const pets=JSON.parse(doc['pets.v1']);
          pets.pets.lunatic.intimacy++;
          const snapshot=await read();
          await send('save',{...body,doc:{...doc,'pets.v1':JSON.stringify(pets)}},400);
          check((await read()).revision===snapshot.revision,'inactive pet edit committed');
          const stats=JSON.parse(doc['achievements.v1']);
          for(const edit of [{maxLevel:999},{maxJobLevel:1},{promotions:['wizard']},
            {jobs:[]},{stages:['endless']},{perks:{unexpected:5}},{dyes:['other']},{extra:7},{future:{history:[]}},{flag:true}]){
            const bad={...doc,'achievements.v1':JSON.stringify({...stats,...edit})};
            await send('save',{...body,doc:bad},400);
            check((await read()).revision===snapshot.revision,'invalid achievement committed');
          }
          const [broken]=JSON.parse(doc['characters.v1']);
          broken.level++;
          broken.exp=-1;
          await send('save',{...body,doc:{...doc,'characters.v1':JSON.stringify([broken])}},400);
          check((await read()).revision===snapshot.revision,'invalid XP committed');
        }
        await send('save',{...body,rk:{key:'regular-run'}},403);
        if(mode==='login'){
          await send('login',t.credentials);
          await send('run',open,403);
          await send('save',body,403);
          check((await read()).value.rev===0,'rotated session');
          return;
        }
        if(mode==='race'){
          t.race=async()=>{
            const row=await read();
            await store.write('local-profile',row.revision,{...row.value,rev:1,doc:{...row.value.doc,other:'123'}});
          };
          await send('save',body,409);
          const {value}=await read();
          check(!value.promotionBackup,'racing backup');
          check(value.doc.other==='123'&&value.runs.every(r=>r.state==='open')&&
            !value.receipts.some(r=>r.id===body.wid),'lost concurrent save');
          return;
        }
        if(mode==='ship'){
          const bad=structuredClone(doc),a=JSON.parse(bad['achievements.v1']);
          a.runs=999;
          bad['achievements.v1']=JSON.stringify(a);
          const snapshot=await read();
          await send('save',{...body,patch:bad},400);
          check((await read()).revision===snapshot.revision,'rejected stats committed');
          const [owner]=JSON.parse(doc['characters.v1']);
          for(const edit of [{storyWeapon:false},{storyWeaponIds:[-1]}]){
            const patch={...doc,'characters.v1':JSON.stringify([{...owner,...edit}])};
            await send('save',{...body,patch},400);
            check((await read()).revision===snapshot.revision,'invalid weapon claim committed');
          }
        }
        if(mode==='sharedLoss'){
          const snapshot=await read();
          const stats=JSON.parse(doc['achievements.v1']);
          delete stats.kills.osiris;
          await send('save',{...body,doc:{...doc,'achievements.v1':JSON.stringify(stats)}},400);
          check((await read()).revision===snapshot.revision,'missing roster MVP committed');
        }
        if(mode==='loss'||mode==='sharedLoss'){
          for(const key of ['characters.v1','achievements.v1']){
            const obj=JSON.parse(doc[key]);
            if(Array.isArray(obj))obj.find(c=>c.id===open.char).stagesCleared=[stage];else obj.stages=[stage];
            doc[key]=JSON.stringify(obj);
          }
        }
        const reply=await send('save',body),saved=await read();
        check(reply.rev===1&&saved.value.future.keep===7,'profile');
        await t.restart();
        check(JSON.stringify(await send('save',body))===JSON.stringify(reply),'lost reply');
        await send('save',{...body,rev:1},409);
        await send('save',{...body,wid:'new-intent',rev:1},403);
        check((await read()).revision===saved.revision,'duplicate write');
        const {runs,doc:after}=saved.value,items=runs.find(r=>r.id===id).settleReply.storyItems;
        check(runs.find(r=>r.key==='regular-run').state==='open','ordinary journal');
        const roster=JSON.parse(after['characters.v1']),c=roster.find(c=>c.id===open.char);
        const stats=JSON.parse(after['achievements.v1']);
        if(mode==='castle'||mode==='ship'||mode==='sharedLoss'){
          check(stats.flag===false&&JSON.stringify(stats.future)===JSON.stringify(JSON.parse(before['achievements.v1']).future),
            'lost achievement extension');
          check(reply.doc?.['achievements.v1']===after['achievements.v1'],'missing extension receipt');
        }
        if(mode==='ship'){
          check(items.length===1&&c.storyWeapon===true&&c.storyWeaponIds.length===1&&
            c.storyWeaponIds[0]===items[0].itemId,'ship weapon receipt');
        }
        if(mode==='sharedLoss'){
          check(reply.unfinishedStory.removeAchievement===false&&reply.doc&&items.length===0&&
            !c.stagesCleared.includes(stage)&&stats.stages.includes(stage)&&stats.kills.osiris===1&&
            stats.runs===8&&stats.wins===3&&stats.totalKills===57,'shared loss history');
          check(JSON.stringify(roster.find(c=>c.id==='other'))===JSON.stringify(JSON.parse(before['characters.v1'])[1]),
            'changed idle character');
          await send('local-promotion-backup',undefined,404);
          return;
        }
        if(mode==='prior')check(stats.runs===100&&stats.wins===61&&stats.totalKills===341&&
          stats.kills.high_orc===5,'account history');
        else{
          check(reply.doc?.['achievements.v1']===after['achievements.v1'],'missing corrected document');
          if(mode==='partial')check(stats.runs===100&&stats.wins===4&&stats.totalKills===32&&
            stats.kills.high_orc===4,'partial history');
          else check(stats.runs===1&&stats.wins===(mode==='loss'?0:1)&&stats.totalKills===1,'first fight');
        }
        if(mode==='loss')check(reply.unfinishedStory.stage===stage&&reply.doc&&items.length===0&&!c.stagesCleared.includes(stage),'loss repair');
        else check(c.job===job&&items.length===1&&JSON.parse(after['account.v1']).inventory.filter(x=>x.uid===items[0].uid).length===1,'grant');
        if(mode==='combat'){
          const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
          check(c.job===promotion&&c.jobLevel===1&&retained(c),'promotion '+job);
          await send('local-run-cancel',{key:'regular-run',confirmCancel:true});
          const build=spec=>({...c,spec,talents:{...c.talents,[talent]:1}});
          const learn=spec=>({wid:'combat-learn',rev:1,patch:{'characters.v1':JSON.stringify([build(spec)])}});
          const snapshot=await read();
          await send('save',learn((branch+1)%3),400);
          check((await read()).revision===snapshot.revision,'wrong specialization persisted');
          check((await send('save',learn(branch))).rev===2,'learn starting skill');
          await t.restart();
          await send('login',t.credentials);
          const reloaded=await send('save');
          check(reloaded.rev===2&&reloaded.doc['account.v1']===after['account.v1']&&
            reloaded.doc['characters.v1']===learn(branch).patch['characters.v1'],'promoted character reload');
          const ready=await read();
          const result=await runNativeWorker({doc:reloaded.doc,char:c.id,job,branch,talent,skill},
            {workerUrl:'/wizard-combat.mjs'});
          check(result.skill===skill&&result.verified,'combat '+skill);
          check((await read()).revision===ready.revision,'combat probe wrote save');

          // Seed only the disposable fixture's Job level. All talent changes
          // below must pass the same API validation as an ordinary player save.
          const {target,learn:second,passives:[a,b,d],extra,upgrades}=advanced;
          const veteran={...build(branch),jobLevel:21};
          const patch=talents=>({'characters.v1':JSON.stringify([{...veteran,talents:{...veteran.talents,...talents}}])});
          await store.write('local-profile',ready.revision,{...ready.value,doc:{...reloaded.doc,...patch({})}});
          await t.restart();
          await send('login',t.credentials);
          const submit=(wid,rev,ranks)=>({wid:'advanced-'+wid,rev,patch:patch(ranks)});
          const reject=async request=>{
            const previous=await read();
            check((await send('save',request,400)).field==='character.rules','wrong rejection '+request.wid);
            check((await read()).revision===previous.revision,'invalid talent persisted '+request.wid);
          };
          // One inherited point must not count towards the 15-point gate.
          const fifteen={[a]:5,[b]:5,[d]:4};
          await reject(submit('early',2,{...fifteen,[d]:3,[target]:1}));
          const unlocked=submit('unlock',2,{...fifteen,[target]:1});
          check((await send('save',unlocked)).rev===3,'unlock '+second);
          await t.restart();
          await send('login',t.credentials);
          const loaded=await send('save');
          check(loaded.rev===3&&loaded.doc['characters.v1']===unlocked.patch['characters.v1']&&
            loaded.doc['account.v1']===after['account.v1'],'lost second skill '+second);
          const beforeCombat=await read();
          const observed=await runNativeWorker({doc:loaded.doc,char:c.id,job,branch,talent:target,skill:second,
            checkChoiceWith:skill},{workerUrl:'/wizard-combat.mjs'});
          check(observed.chosen===second&&observed.verified,'second skill combat '+second);
          check((await read()).revision===beforeCombat.revision,'second combat probe wrote save');
          const twenty={...fifteen,[d]:5,...extra};
          for(const [index,upgrade] of upgrades.entries())
            await reject(submit('missing-'+index,3,{...twenty,[upgrade]:1}));
          const valid={...fifteen,...extra,[target]:1,[upgrades[0]]:1};
          check((await send('save',submit('upgrade',3,valid))).rev===4,'upgrade '+second);
          return;
        }
        const action='local-promotion-backup';
        if(mode!=='castle'&&mode!=='prior'){
          await send(action,undefined,404);
          return;
        }
        const slot=await send(action);
        check(slot.run===id&&slot.backup.sourceRev===0&&
          JSON.stringify(slot.backup.doc)===JSON.stringify(before),'pre-promotion snapshot');
        check(Object.keys(slot).sort().join()==='backup,run'&&
          Object.keys(slot.backup).sort().join()==='doc,format,sourceRev','private data in backup');
        const undo={...slot,confirmReplace:true,wid:'undo-castle',rev:1};
        await send(action,undo,409); // Regular run still open.
        await send('local-run-cancel',{key:'regular-run',confirmCancel:true});
        const ready=await read();
        await send(action,{...undo,confirmReplace:false},400);
        await send(action,{...undo,run:'other'},409);
        await send(action,{...undo,rev:0},409);
        await send(action,{...undo,backup:{...slot.backup,doc:{}}},409);
        check((await read()).revision===ready.revision,'invalid recovery wrote profile');
        if(mode==='prior'){
          await store.write('local-profile',ready.revision,{...ready.value,rev:2,doc:{...after,later:'42'}});
          await send(action,{...undo,rev:2},409);
          check((await read()).value.doc.later==='42','lost later progress');
          return;
        }
        const restored=await send(action,undo);
        checkPets(after,751);
        check(c.exp===42&&retained(c),'promotion growth');
        await t.restart();
        check(restored.rev===2&&(await send(action,undo)).rev===2,'undo replay');
        await send('save',body,409);
        await send('run',open,409);
        const recovered=(await read()).value;
        checkPets(recovered.doc,749);
        check(recovered.rev===2&&recovered.future.keep===7&&
          JSON.stringify(recovered.doc)===JSON.stringify(before),'restore after restart');
        check(JSON.stringify((await send('local-backup-previous')).doc)===JSON.stringify(after),'missing promoted backup');
        const retry=await send('run',{...open,key:'retry-castle'});
        check(retry.run!==id&&retry.storyOffers.length>0,'castle locked after restore');
        // Reproject using the new offer, never the cancelled run's item IDs.
        const retryDoc=await window.projectCastleRetry({char:open.char,stage,promotion,
          doc:recovered.doc,offers:retry.storyOffers,win:true,bossDefeated:true,time:5,baseExp:8});
        t.advance();
        const second={run:retry.run,wid:'settle-retry',rev:2,doc:retryDoc};
        const paid=await send('save',second);
        await t.restart();
        const persisted=await read();
        check(paid.rev===3&&persisted.value.rev===3&&
          JSON.stringify(await send('save',second))===JSON.stringify(paid),'retry settlement receipt');
        const rotated=await send(action);
        check(rotated.run===retry.run&&rotated.backup.sourceRev===2&&
          JSON.stringify(rotated.backup.doc)===JSON.stringify(before),'retry snapshot');
        await send(action,{...undo,rev:3,wid:'obsolete-undo'},409);
        await send('save',body,409);
        check((await read()).revision===persisted.revision,'stale request changed retry');
        const savedAgain=persisted.value.doc;
        checkPets(savedAgain,750);
        const [promoted]=JSON.parse(savedAgain['characters.v1']);
        const totals=JSON.parse(savedAgain['achievements.v1']);
        check(totals.flag===false&&JSON.stringify(totals.future)===JSON.stringify(stats.future),'retry lost extension');
        const bag=JSON.parse(savedAgain['account.v1']).inventory;
        const grants=persisted.value.runs.filter(r=>r.state==='done'&&r.context.stage===stage);
        check(promoted.job===job&&promoted.level===70&&promoted.jobLevel===1&&
          promoted.exp===25&&retained(promoted)&&
          totals.runs===1&&totals.wins===1&&totals.totalKills===1&&totals.kills.high_orc===1,
          'incorrect promotion or double counters after retry');
        check(grants.length===1&&grants[0].id===retry.run&&grants[0].settleReply.storyItems.length===1&&
          bag.length===JSON.parse(before['account.v1']).inventory.length+1&&
          bag.some(item=>item.uid===grants[0].settleReply.storyItems[0].uid),'duplicate retry loot');
        check(!(await send('run',{...open,key:'after-retry'})).storyOffers.length,'reward offered again');
      }finally{t.close();delete window.storyTest}
    },{doc,job,mode,stage,before,promotion,branch,talent,skill,advanced});
  }
};
