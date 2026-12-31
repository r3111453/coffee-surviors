import assert from 'node:assert/strict';
import {createStoryJournal,preflightShipWeapons,recoverShipWeapons,validShipRollV1} from '../browser-platform/story-run.mjs';

export function checkStoryWeapons({fixtures,nativeTransaction,finish,jobs,rules}){
  const journal=createStoryJournal({nativeTransaction,jobs,rules,jobRules:{}});
  let grants=0,losses=0,rejected=0;
  for(const {before:doc,stage,char} of fixtures){
    if(stage!=='sunken_story')continue;
    const profile={doc,rev:2,runs:[]},id='ship';
    const request={char,stage,key:id,storyProtocol:1};
    const {context,reply}=journal.open({profile,id,request,now:0});
    profile.runs.push({id,key:id,context,state:'open'});
    const settle=next=>journal.settle({profile,id,next,now:10000});
    const offers=reply.storyOffers;
    assert.ok(offers.length);
    for(const choice of [...offers,null]){
      const next=finish({doc,char,stage,win:!!choice,offers:choice?[choice]:[]});
      const saved=settle(next);
      const [c]=JSON.parse(saved.next.doc['characters.v1']);
      if(choice){
        assert.equal(c.storyWeapon,true);
        assert.deepEqual(c.storyWeaponIds,[choice.id]);
        assert.deepEqual(saved.reply.storyItems.map(i=>i.itemId),[choice.id]);
        grants++;
      }else{
        assert.deepEqual(saved.reply.storyItems,[]);
        losses++;
      }
      const wrong=offers.find(o=>o.id!==choice?.id)?.id??-1;
      const edits=choice?[{storyWeapon:false},{storyWeaponIds:[]},{storyWeaponIds:[wrong]},
        {storyWeaponIds:[choice.id,choice.id]},{storyWeapon:undefined,storyWeaponIds:undefined}]:
        [{storyWeapon:true},{storyWeaponIds:[wrong]},{storyWeapon:true,storyWeaponIds:[wrong]}];
      for(const edit of edits){
        const [proposal]=JSON.parse(next['characters.v1']);
        const bad={...next,'characters.v1':JSON.stringify([{...proposal,...edit}])};
        assert.throws(()=>settle(bad),/invalidStoryRun/);
        rejected++;
      }
    }
  }
  assert.equal(losses,18);
  console.log('PASS: '+grants+' ship choices, '+losses+' losses, '+rejected+' rejected weapon edits');
}

// Enumerate both native draws in the test process only. Check every
// candidate, including the alternate choices not used for backfill.
function checkRollTable(rules){
  const ids=new Set(Object.values(rules.cz).flat());
  assert.equal(ids.size,13);
  const random=Math.random;
  let count=0;
  try{
    for(const id of ids){
      const pierce=[1607,1711,13150].includes(id);
      const width=pierce?4:3;
      const seen=new Set();
      for(let i=0;i<6;i++)for(let j=0;j<width;j++){
        const draws=[(i+0.5)/6,(j+0.5)/width];
        Math.random=()=>draws.shift();
        const roll=rules.cv(rules.cA,1,id);
        assert.equal(draws.length,0);
        assert.ok(validShipRollV1(id,roll),String(id));
        assert.equal(validShipRollV1(id,[roll[0],{stat:'pierce',value:0.01}]),pierce);
        seen.add(JSON.stringify(roll));
      }
      assert.equal(seen.size,6*width);
      count+=seen.size;
    }
  }finally{Math.random=random}
  assert.equal(count,252);
  console.log('PASS: '+count+' native affix combinations across all 13 ship items');
}

// Start from real journal settlements, including every alternate reward.
// The second character cleared the stage before one-time markers existed.
async function checkSharedShipBag({fixtures,nativeTransaction,finish,journal}){
  let accepted=0,rejected=0;
  for(const {before:doc,char,stage} of fixtures){
    if(stage!=='sunken_story')continue;
    const id='paid',profile={doc,rev:2,runs:[]};
    const {context,reply}=journal.open({profile,id,request:{char,stage,key:id,storyProtocol:1},now:0});
    profile.runs.push({id,key:id,context,state:'open'});
    for(const choice of reply.storyOffers){
      const next=finish({doc,char,stage,offers:[choice]});
      const paid=journal.settle({profile,id,next,now:10000}).next;
      const [owner]=JSON.parse(paid.doc['characters.v1']);
      const [base]=JSON.parse(doc['characters.v1']);
      const idle={...base,id:'legacy',slot:1,equipped:{},stagesCleared:[stage]};
      paid.doc['characters.v1']=JSON.stringify([owner,idle]);
      const original=structuredClone(paid);
      const execute=({doc,body})=>nativeTransaction(doc,body);
      let row;
      const store={read:async()=>structuredClone(row),write:async(key,revision,value)=>{
        assert.equal(key,'local-profile');
        assert.equal(revision,row.revision);
        row={revision:revision+1,value};
      }};
      const attempt=()=>preflightShipWeapons({store,revision:row.revision,execute});
      for(const edit of [
        p=>p.runs.pop(),
        p=>p.runs.push(structuredClone(p.runs[0])),
        (p,r)=>r.state='cancelled',
        (p,r)=>r.context.character_id='missing',
        (p,r)=>r.context.offer.offers=[],
        (p,r)=>r.settleReply.storyItems[0].uid+='x',
        (p,r)=>r.settleReply.storyItems[0].affixes[0].value++,
        (p,r,a)=>a.inventory.push({...a.inventory.at(-1),uid:'unclaimed'}),
        (p,r,a)=>a.inventory.at(-1).refine=1,
        p=>p.doc['characters.v1']=JSON.stringify([{...owner,storyWeaponIds:[999]},idle])
      ]){
        const p=structuredClone(original),a=JSON.parse(p.doc['account.v1']);
        edit(p,p.runs[0],a);
        p.doc['account.v1']=JSON.stringify(a);
        row={revision:4,value:p};
        const prior=structuredClone(row);
        await assert.rejects(attempt(),/invalidStoryRun/);
        assert.deepEqual(row,prior);
        rejected++;
      }
      row={revision:4,value:paid};
      assert.deepEqual(await attempt(),{rev:4,count:1});
      assert.deepEqual(row.value.shipBackfillV1.snapshot.doc,original.doc);
      assert.deepEqual(row.value.runs,original.runs);
      const bag=JSON.parse(row.value.doc['account.v1']).inventory;
      assert.deepEqual(bag.slice(0,-1),JSON.parse(original.doc['account.v1']).inventory);
      assert.notEqual(bag.at(-1).uid,bag.at(-2).uid);
      assert.deepEqual(await attempt(),{rev:4,count:0});
      assert.equal(row.revision,5);
      accepted++;
    }
  }
  assert.equal(accepted,32);
  console.log('PASS: '+accepted+' attributed shared ship rewards, '+rejected+' ambiguous cases blocked');
}

// Loading a legacy roster can generate an idle character's missing ship
// weapon. Keep that separate from any award for the active character.
// normalizeLoad here is a test projection only, never a profile write.
export async function checkLegacyShipLoad({fixtures,nativeTransaction,finish,jobs,rules}){
  const journal=createStoryJournal({nativeTransaction,jobs,rules,jobRules:{}});
  const load=doc=>nativeTransaction(doc,{op:'normalizeLoad'}).doc;
  const bag=doc=>JSON.parse(doc['account.v1']).inventory;
  checkRollTable(rules);
  await checkSharedShipBag({fixtures,nativeTransaction,finish,journal});
  let count=0,ambiguous=0,invalidGear=0;
  for(const {before,char,stage,promotion} of fixtures){
    const [active]=JSON.parse(before['characters.v1']);
    const idle={...active,id:'legacy',slot:1,equipped:{},stagesCleared:['sunken_story'],future:{keep:1}};
    const raw={...before,'characters.v1':JSON.stringify([active,idle])};
    const original=structuredClone(raw);
    const normalized=load(raw);
    assert.deepEqual(load(normalized),normalized);
    assert.deepEqual(bag(normalized).slice(0,-1),bag(raw));
    const weapon=bag(normalized).at(-1);
    assert.deepEqual(JSON.parse(normalized['characters.v1']),
      [active,{...idle,storyWeapon:true,storyWeaponIds:[weapon.itemId]}]);
    let row={revision:4,value:{doc:raw,rev:2,runs:[],future:{keep:true}}};
    const store={read:async()=>structuredClone(row),write:async(key,revision,value)=>{
      assert.equal(key,'local-profile');
      assert.equal(revision,row.revision);
      row={revision:revision+1,value};
    }};
    const execute=({doc,body})=>nativeTransaction(doc,body);
    const attempt=(run=execute)=>preflightShipWeapons({store,revision:row.revision,execute:run});
    const receipt={state:'done',context:{kind:'story-v1',stage:'sunken_story',character_id:idle.id},
      settleReply:{storyItems:[weapon]}};
    // Include no-op paths: a partial marker on its own used to look clean.
    for(const fields of [{storyWeapon:true},{storyWeaponIds:[weapon.itemId]},
      {storyWeapon:false,storyWeaponIds:[]},{storyWeapon:true,storyWeaponIds:[null]},
      {storyWeapon:true,storyWeaponIds:[weapon.itemId,weapon.itemId]},
      {storyWeapon:true,storyWeaponIds:[weapon.itemId],stagesCleared:[]}]){
      row.value.doc={...raw,'characters.v1':JSON.stringify([active,{...idle,...fields}])};
      const beforeCheck=structuredClone(row);
      await assert.rejects(attempt(()=>assert.fail('unexpected native call')),/invalidStoryRun/);
      assert.deepEqual(row,beforeCheck);
      ambiguous++;
    }
    row.value.doc=raw;
    row.value.runs=[receipt];
    await assert.rejects(attempt(),/invalidStoryRun/);
    row.value.runs=[];
    for(const change of [a=>a.kafra++,a=>a.inventory.pop(),a=>a.inventory.push(weapon),
      a=>a.inventory.at(-1).uid=a.inventory[0].uid]){
      await assert.rejects(attempt(input=>{
        const result=execute(input);
        if(input.body.op==='normalizeLoad'){
          const a=JSON.parse(result.doc['account.v1']);
          change(a);
          result.doc['account.v1']=JSON.stringify(a);
        }
        return result;
      }),/invalidStoryRun/);
    }
    const [primary,attack]=weapon.affixes;
    await assert.rejects(attempt(input=>{
      const result=execute(input);
      if(input.body.op==='storyOffers')result.offers[0].affixes[0].value=2;
      return result;
    }),/invalidStoryRun/);
    for(const edit of [{quality:weapon.quality+1},{tier:weapon.tier+1},{ilvl:weapon.ilvl+1},
      {cards:[1,null]},{refine:9},{affixes:[]},{uid:'bad uid'},
      {affixes:[attack,primary]},{affixes:[primary,primary]},
      {affixes:[{...primary,value:-1},attack]},{affixes:[primary,{...attack,value:0.011}]},
      {affixes:[{...primary,stat:'unknown'},attack]},{affixes:[primary,{...attack,stat:'hp'}]},
      {affixes:[primary,{...attack,skill:'bash'}]},
      {affixes:weapon.affixes.map(a=>({...a,value:null}))}]){
      await assert.rejects(attempt(input=>{
        const result=execute(input);
        if(input.body.op==='normalizeLoad'){
          const account=JSON.parse(result.doc['account.v1']);
          Object.assign(account.inventory.at(-1),edit);
          result.doc['account.v1']=JSON.stringify(account);
        }
        return result;
      }),/invalidStoryRun/);
      invalidGear++;
    }
    assert.deepEqual(row.value.doc,original);
    assert.equal(row.revision,4);
    assert.deepEqual(await attempt(),{rev:3,count:1});
    assert.deepEqual(row.value.shipBackfillV1.snapshot.doc,original);
    assert.deepEqual(row.value.shipBackfillV1.claims,[{char:idle.id,itemId:weapon.itemId,
      uid:bag(row.value.doc).at(-1).uid}]);
    assert.deepEqual(await attempt(),{rev:3,count:0});
    const saved=structuredClone(row);
    // Use a synthetic session, then restore the untouched test branch for
    // the ordinary settlement checks below.
    const token=crypto.randomUUID();
    row.value.session=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
    const granted=structuredClone(row);
    const recover=(action,opts={})=>recoverShipWeapons({store,revision:row.revision,
      token,action,confirmReplace:true,...opts});
    for(const change of [p=>p.rev++,p=>p.runs.push({state:'open'}),
      p=>p.doc.extra='true',p=>p.shipBackfillV1.snapshot.doc.extra='true',
      p=>p.shipBackfillV1.claims[0].uid+='x',p=>delete p.shipBackfillV1.digest]){
      row=structuredClone(granted);
      change(row.value);
      const prior=structuredClone(row);
      await assert.rejects(recover('undo'),/invalidStoryRun/);
      assert.deepEqual(row,prior);
    }
    row=structuredClone(granted);
    assert.deepEqual(await recover('undo'),{rev:4});
    assert.deepEqual(row.value.doc,original);
    assert.deepEqual(row.value.shipBackfillV1.undone.doc,granted.value.doc);
    const undone=structuredClone(row);
    await assert.rejects(attempt(),/invalidStoryRun/);
    await assert.rejects(recover('undo'),/invalidStoryRun/);
    assert.deepEqual(row,undone);
    row.value.shipBackfillV1.undone.doc.extra='true';
    await assert.rejects(recover('redo'),/invalidStoryRun/);
    row=structuredClone(undone);
    row.value.doc.extra='true';
    await assert.rejects(recover('redo'),/invalidStoryRun/);
    row=structuredClone(undone);
    assert.deepEqual(await recover('redo'),{rev:5});
    assert.deepEqual(row.value.doc,granted.value.doc);
    assert.deepEqual(row.value.future,{keep:true});
    assert.deepEqual(await attempt(),{rev:5,count:0});
    await assert.rejects(recover('undo'),/invalidStoryRun/);
    await assert.rejects(recover('redo'),/invalidStoryRun/);
    assert.equal(row.revision,7);
    row=structuredClone(saved);
    const chars=JSON.parse(row.value.doc['characters.v1']);
    chars[1].storyWeaponIds=[weapon.itemId+1];
    row.value.doc['characters.v1']=JSON.stringify(chars);
    await assert.rejects(attempt(),/invalidStoryRun/);
    row=structuredClone(saved);
    // A missing item alone is not evidence of a missing reward.
    const account=JSON.parse(row.value.doc['account.v1']);
    account.inventory.pop();
    row.value.doc['account.v1']=JSON.stringify(account);
    assert.deepEqual(await attempt(),{rev:3,count:0});
    assert.equal(row.revision,5);
    row=saved;
    assert.equal(row.revision,5);
    assert.deepEqual(row.value.future,{keep:true});
    const id='legacy-ship';
    function run(doc){
      const profile={doc,rev:1,runs:[]};
      const request={char,stage,key:id,storyProtocol:1};
      const {context,reply}=journal.open({profile,id,request,now:0});
      profile.runs.push({id,key:id,state:'open',context});
      const next=finish({doc,char,stage,promotion,offers:reply.storyOffers});
      return journal.settle({profile,id,next,now:10000});
    }
    assert.throws(()=>run(raw),/^(Error: )?(bad|invalidStoryRun)$/);
    assert.deepEqual(raw,original);
    const {next,reply}=run(row.value.doc);
    assert.equal(reply.storyItems.length,1);
    assert.deepEqual(bag(next.doc).slice(0,-1),bag(row.value.doc));
    assert.equal(bag(next.doc).at(-1).uid,reply.storyItems[0].uid);
    assert.deepEqual(JSON.parse(next.doc['characters.v1']).find(c=>c.id===idle.id),JSON.parse(normalized['characters.v1'])[1]);
    assert.deepEqual(bag(load(next.doc)),bag(next.doc));
    count++;
  }
  console.log('PASS: '+count+' exact ship undos and redos with stale, altered and replay checks');
  console.log('PASS: '+ambiguous+' ambiguous ship markers and '+invalidGear+' malformed grants rejected');
  console.log('PASS: '+count+' backed-up legacy idle ship grants isolated from active story rewards');
}
