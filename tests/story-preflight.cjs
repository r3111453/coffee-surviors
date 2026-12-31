// Two connections share a disposable profile. Only the isolated QA worker
// may perform the projections, never the public worker API.
module.exports=async function checkPreflight(page,{before,char}){
  await page.evaluate(async({before,char})=>{
    const {openLocalStore,RevisionConflict}=await import('/browser-platform/local-store.mjs');
    const {preflightShipWeapons}=await import('/browser-platform/story-run.mjs');
    const name='ship-'+crypto.randomUUID(),key='local-profile';
    let store=await openLocalStore({name});
    const other=await openLocalStore({name});
    const check=(ok,label)=>{if(!ok)throw Error(label)};
    const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const read=()=>other.read(key);
    const execute=input=>{
      check(equal(Object.keys(input).sort(),['body','doc']),'leaked profile');
      return window.story('shipProbe',input);
    };
    const reject=async(revision,callback=execute,conflict=false)=>{
      try{await preflightShipWeapons({store,revision,execute:callback})}
      catch(e){
        if(conflict?e instanceof RevisionConflict:e.message==='invalidStoryRun')return;
        throw e;
      }
      throw Error('unexpected ship grant');
    };
    try{
      const [c]=JSON.parse(before['characters.v1']);
      c.stagesCleared=['sunken_story'];
      const doc={...before,'characters.v1':JSON.stringify([c,{...c,id:'idle',slot:1,equipped:{}}]),
        'future.v2':'{"keep":true}'};
      const original={doc,rev:6,future:1,receipts:[],runs:[{state:'open'}]};
      await store.write(key,0,original);
      await reject(1);
      const profile={...original,runs:[]};
      await other.write(key,1,profile);
      await reject(1);
      const {offers}=await execute({doc:before,body:{op:'storyOffers',stage:'sunken_story',char}});
      const account=JSON.parse(doc['account.v1']);
      account.inventory.push({uid:'uncertain',itemId:offers.at(-1).id,cards:[]});
      await other.write(key,2,{...profile,doc:{...doc,'account.v1':JSON.stringify(account)}});
      await reject(3);
      await other.write(key,3,profile);
      let raced=false;
      await reject(4,async input=>{
        if(!raced){
          raced=true;
          await other.write(key,4,{...profile,future:2});
        }
        return execute(input);
      },true);
      check(equal((await read()).value,{...profile,future:2}),'lost race');
      const run=revision=>preflightShipWeapons({store,revision,execute});
      check(equal(await run(5),{rev:7,count:2}),'missing claims');
      store.close();
      store=await openLocalStore({name});
      check(equal(await run(6),{rev:7,count:0}),'repeated grant');
      const saved=await read();
      const {snapshot,claims}=saved.value.shipBackfillV1;
      check(snapshot.sourceRev===6&&equal(snapshot.doc,doc)&&saved.value.future===2,'backup');
      check(saved.revision===6&&saved.value.doc['future.v2']===doc['future.v2'],'save drift');
      const items=JSON.parse(saved.value.doc['account.v1']).inventory.slice(-2);
      check(equal(claims,items.map(({uid,itemId},i)=>({char:i?'idle':char,itemId,uid}))),'wrong receipt');
      // Simulate restoring only the portable document. Preserve profile ledger.
      await other.write(key,6,{...saved.value,rev:8,doc:snapshot.doc});
      await reject(7);
      check((await read()).revision===7&&equal((await read()).value.doc,doc),'restore replay');
      const changed=JSON.parse(saved.value.doc['characters.v1']);
      changed[1].storyWeaponIds=[items[1].itemId+1];
      const mismatch={...saved.value,rev:9,doc:{...saved.value.doc,'characters.v1':JSON.stringify(changed)}};
      await other.write(key,7,mismatch);
      await reject(8);
      check(equal((await read()).value,mismatch),'conflicting receipt overwritten');
      const partial={...profile,doc:{...doc,'characters.v1':JSON.stringify([{...c,storyWeapon:true}])}};
      await other.write(key,8,partial);
      await reject(9);
      check(equal((await read()).value,partial),'partial marker overwritten');
      await other.write(key,9,profile);
      for(const corrupt of [
        item=>item.cards[0]=1,
        item=>item.affixes[0].value=2,
        item=>item.affixes[1].stat='pierce' // swordsman's first sword
      ]){
        await reject(10,async input=>{
          const result=await execute(input);
          if(input.body.op==='normalizeLoad'){
            const a=JSON.parse(result.doc['account.v1']);
            corrupt(a.inventory.at(-1));
            result.doc['account.v1']=JSON.stringify(a);
          }
          return result;
        });
        check((await read()).revision===10&&equal((await read()).value,profile),'partial batch written');
      }

      // Exercise recovery with actual local sessions and an independent
      // connection. Only fixture setup bypasses character creation.
      const {createLocalApi}=await import('/browser-platform/local-api.mjs');
      const {recoverShipWeapons}=await import('/browser-platform/story-run.mjs');
      // A transfer carries only the document. Do not infer ownership from
      // matching catalog IDs when the destination lacks settlement receipts.
      const transferName='ship-transfer-'+crypto.randomUUID();
      const transfer=await createLocalApi({name:transferName});
      const destination=await openLocalStore({name:transferName});
      try{
        let session;
        const send=async(action,body)=>{
          const response=await transfer.handle(new Request(location.origin,{method:body?'POST':'GET',
            headers:session?{'x-session':session}:{},body:JSON.stringify(body)}),action);
          check(response.ok,'portable '+action);
          return response.json();
        };
        session=(await send('register',{name:'transferQA',password:crypto.randomUUID()})).token;
        const restore=async incoming=>{
          const {sourceRev:rev}=await send('local-backup');
          const backup={...snapshot,doc:incoming};
          const intent={rev,backup,wid:crypto.randomUUID(),confirmReplace:true};
          const result=await send('local-backup',intent);
          check(result.rev===rev+1&&equal(await send('local-backup',intent),result),'portable replay');
          const record=await destination.read(key);
          check(!record.value.shipBackfillV1&&!record.value.runs&&equal(record.value.doc,incoming),
            'portable import reconstructed receipts or altered progress');
          return record;
        };
        const verify=async incoming=>{
          const record=await restore(incoming);
          const result=await preflightShipWeapons({store:destination,revision:record.revision,execute});
          check(result.count===0&&equal(await destination.read(key),record),'portable duplicate');
        };
        await verify(saved.value.doc);
        // Both weapons have been sold, but the characters still have claims.
        await verify({...saved.value.doc,'account.v1':doc['account.v1']});
        const [paid]=JSON.parse(saved.value.doc['characters.v1']);
        const mixed={...saved.value.doc,'characters.v1':JSON.stringify([paid,{...c,id:'idle',slot:1,equipped:{}}])};
        const record=await restore(mixed);
        let blocked=false;
        try{await preflightShipWeapons({store:destination,revision:record.revision,execute});}
        catch(e){if(e.message!=='invalidStoryRun')throw e;blocked=true;}
        check(blocked&&equal(await destination.read(key),record),'unknown shared gear was reassigned');
        check(equal((await send('local-backup-previous')).doc,{...saved.value.doc,'account.v1':doc['account.v1']}),'transfer backup drift');
      }finally{destination.close();transfer.close();indexedDB.deleteDatabase(transferName)}
      const dbName='ship-recovery-'+crypto.randomUUID();
      const db=await openLocalStore({name:dbName});
      const peer=await openLocalStore({name:dbName});
      const api=await createLocalApi({store:peer});
      try{
        const credentials={name:'shipQA',password:crypto.randomUUID()};
        const session=async action=>{
          const res=await api.handle(new Request(location.origin,{method:'POST',
            body:JSON.stringify(credentials)}),action);
          check(res.ok,'local login');
          return (await res.json()).token;
        };
        const stale=await session('register');
        const init=await db.read(key);
        await db.write(key,init.revision,{...init.value,doc,future:7,restoreBackup:{keep:1}});
        await preflightShipWeapons({store:db,revision:(await db.read(key)).revision,execute});
        const token=await session('login');
        const granted=await peer.read(key);
        const recover=(action,opts={})=>recoverShipWeapons({store:db,revision:granted.revision,
          token,confirmReplace:true,action,...opts});
        const denied=async(promise,reason='invalidStoryRun')=>{
          try{await promise}catch(e){
            if(e.message===reason||e.name===reason)return;
            throw e;
          }
          throw Error('unexpected recovery');
        };
        for(const opts of [{token:stale},{token:''},{confirmReplace:false},{revision:1}])
          await denied(recover('undo',opts));
        await denied(recover('redo'));
        await denied(recover('undo',{store:{...db,write:async()=>{
          throw new DOMException('full','QuotaExceededError');
        }}}),'QuotaExceededError');
        check(equal(await peer.read(key),granted),'failed recovery wrote data');
        await denied(recover('undo',{store:{...db,write:async(...args)=>{
          await peer.write(key,granted.revision,{...granted.value,future:8});
          return db.write(...args);
        }}}),'RevisionConflict');
        const latest=await peer.read(key);
        check(latest.value.future===8&&equal(latest.value.doc,granted.value.doc),'lost peer update');
        await recover('undo',{revision:latest.revision});
        const undone=await peer.read(key);
        check(undone.value.rev===2&&equal(undone.value.doc,doc),'undo drift');
        await denied(recover('undo',{revision:undone.revision}));
        db.close();
        const reopened=await openLocalStore({name:dbName});
        try{
          await recover('redo',{store:reopened,revision:undone.revision});
          const final=await peer.read(key);
          check(final.value.rev===3&&equal(final.value.doc,granted.value.doc),'rerolled grant');
          check(final.value.restoreBackup.keep===1&&final.value.future===8,'lost metadata');
          check(equal(await preflightShipWeapons({store:reopened,revision:final.revision,execute}),
            {rev:3,count:0}),'reissued grant');
        }finally{reopened.close()}
      }finally{db.close();api.close();indexedDB.deleteDatabase(dbName)}
    }finally{
      store.close();other.close();indexedDB.deleteDatabase(name);
    }
  },{before,char});
};
