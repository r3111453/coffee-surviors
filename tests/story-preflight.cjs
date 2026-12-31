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
      await reject(10,async input=>{
        const result=await execute(input);
        if(input.body.op==='normalizeLoad'){
          const a=JSON.parse(result.doc['account.v1']);
          a.inventory.at(-1).cards[0]=1;
          result.doc['account.v1']=JSON.stringify(a);
        }
        return result;
      });
      check((await read()).revision===10&&equal((await read()).value,profile),'partial batch written');
    }finally{
      store.close();other.close();indexedDB.deleteDatabase(name);
    }
  },{before,char});
};
