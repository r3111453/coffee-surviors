// Storage contract only. Use the real API and two independent connections.
// Synthetic grants isolate persistence failures from combat RNG and worker timing.
module.exports=async function recovery(deps){
  const {createLocalApi,openLocalStore}=deps??{
    ...await import('/browser-platform/local-api.mjs'),
    ...await import('/browser-platform/local-store.mjs')
  };
  const check=(ok,label)=>{if(!ok)throw Error(label)};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const name='castle-recovery-'+crypto.randomUUID();
  const a=await openLocalStore({name}),b=await openLocalStore({name});
  const read=()=>a.read('local-profile');
  const action='local-promotion-backup';
  const options={
    validateDocument:()=>({starterGrantsVersion:1}),
    runLifecycle:{open(){throw Error('regular')},settle(){throw Error('regular')}},
    storyLifecycle:{
      open:({request,profile})=>({context:{kind:'story-v1',stage:request.stage,
        character_id:request.char,rev:profile.rev},reply:{}}),
      settle:({profile,id,next})=>({next:{doc:next,runs:profile.runs.map(r=>
        r.id===id?{...r,state:'done'}:r)},reply:{storyItems:[{uid:id}]}})
    }
  };
  let quota=false,barrier;
  function wrapped(store){
    return {...store,async write(...args){
      if(quota)throw new DOMException('Injected write failure','QuotaExceededError');
      if(barrier)await barrier();
      return store.write(...args);
    }};
  }
  const first=await createLocalApi({...options,store:wrapped(a)});
  const second=await createLocalApi({...options,store:wrapped(b)});
  let token;
  async function send(route,body,status=200,api=first){
    const method=body===undefined?'GET':route==='save'?'PUT':'POST';
    const response=await api.handle(new Request('https://localhost/api/'+route,
      {method,headers:{'x-session':token??''},body:JSON.stringify(body)}),route);
    const data=await response.json();
    if(status===null)return response.status;
    check(response.status===status,route+' expected '+status+' got '+response.status+' '+data.error);
    return data;
  }
  async function failWrite(route,body){
    const before=await read();
    quota=true;
    try{check((await send(route,body,500)).error==='localStorageFailure','wrong storage error')}
    finally{quota=false}
    check(same(await read(),before),'partial commit after failed '+route);
  }
  const doc=(one,two)=>({'characters.v1':JSON.stringify([
    {id:'one',job:one,gear:['old']},{id:'two',job:two,level:70}]),
    'future.v2':'{"keep":7}'});
  const initial=doc('swordman','mage'),once=doc('knight','mage'),twice=doc('knight','wizard');
  const open=(char,key)=>send('run',{char,key,stage:'prt_castle',storyProtocol:1});
  try{
    token=(await send('register',{name:'recovery',password:crypto.randomUUID(),doc:initial})).token;
    const one=await open('one','first-castle');
    await send('save',{run:one.run,rev:0,wid:'first-grant',doc:once});
    const previous=await send(action);
    check(same(previous.backup.doc,initial),'first snapshot');
    const two=await open('two','second-castle');
    const grant={run:two.run,rev:1,wid:'second-grant',doc:twice};
    await failWrite('save',grant);
    check(same(await send(action),previous),'failed grant rotated backup');
    check((await send('save',grant)).rev===2,'retry grant');
    const current=await send(action);
    check(current.run===two.run&&current.backup.sourceRev===1&&same(current.backup.doc,once),'wrong backup');
    const undo={...current,rev:2,wid:'first-undo',confirmReplace:true};
    await send(action,{...undo,...previous},409);
    await failWrite(action,undo);
    const ready=await read();
    // Hold the first CAS until the other connection also read revision 2.
    let release,arrivals=0;
    const waiting=new Promise(resolve=>{release=resolve});
    let timeout;
    barrier=async()=>{
      if(++arrivals===2){barrier=null;release()}
      await waiting;
    };
    const rival={...undo,wid:'other-undo'};
    let statuses;
    try{
      statuses=await Promise.race([
        Promise.all([send(action,undo,null),send(action,rival,null,second)]),
        new Promise((_,reject)=>{
          timeout=setTimeout(()=>reject(Error('restore barrier timeout')),5000);
        })
      ]);
    }finally{clearTimeout(timeout);barrier=null;release()}
    check(same([...statuses].sort(),[200,409]),'expected one successful restore and one conflict');
    const winner=statuses[0]===200?undo:rival;
    const restored=await read();
    check(arrivals===2&&restored.revision===ready.revision+1&&restored.value.rev===3,'duplicate restore');
    check(same(restored.value.doc,once)&&same((await send('local-backup-previous')).doc,twice),'lost first character');
    check(restored.value.runs.find(r=>r.id===one.run).state==='done'&&
      restored.value.runs.find(r=>r.id===two.run).state==='cancelled','wrong claim released');
    await send('save',grant,409);
    check((await send(action,winner,200,second)).rev===3,'lost undo reply');
    check(same(await read(),restored),'late replay changed progress');
  }finally{
    first.close();second.close();
    if(!deps)indexedDB.deleteDatabase(name);
  }
};
