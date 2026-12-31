import assert from 'node:assert/strict';
import {createStoryJournal,preflightShipWeapons} from '../browser-platform/story-run.mjs';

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

// Loading a legacy roster can generate an idle character's missing ship
// weapon. Keep that separate from any award for the active character.
// normalizeLoad here is a test projection only, never a profile write.
export async function checkLegacyShipLoad({fixtures,nativeTransaction,finish,jobs,rules}){
  const journal=createStoryJournal({nativeTransaction,jobs,rules,jobRules:{}});
  const load=doc=>nativeTransaction(doc,{op:'normalizeLoad'}).doc;
  const bag=doc=>JSON.parse(doc['account.v1']).inventory;
  let count=0;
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
    assert.equal(row.revision,4);
    assert.deepEqual(await attempt(),{rev:3,count:1});
    assert.deepEqual(row.value.shipBackfillV1.snapshot.doc,original);
    assert.deepEqual(row.value.shipBackfillV1.claims,[{char:idle.id,itemId:weapon.itemId,
      uid:bag(row.value.doc).at(-1).uid}]);
    assert.deepEqual(await attempt(),{rev:3,count:0});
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
  console.log('PASS: '+count+' backed-up legacy idle ship grants isolated from active story rewards');
}
