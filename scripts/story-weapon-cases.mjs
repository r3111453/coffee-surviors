import assert from 'node:assert/strict';
import {createStoryJournal} from '../browser-platform/story-run.mjs';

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
export function checkLegacyShipLoad({fixtures,nativeTransaction,finish,jobs,rules}){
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
    const {next,reply}=run(normalized);
    assert.equal(reply.storyItems.length,1);
    assert.deepEqual(bag(next.doc).slice(0,-1),bag(normalized));
    assert.equal(bag(next.doc).at(-1).uid,reply.storyItems[0].uid);
    assert.deepEqual(JSON.parse(next.doc['characters.v1']).find(c=>c.id===idle.id),JSON.parse(normalized['characters.v1'])[1]);
    assert.deepEqual(bag(load(next.doc)),bag(next.doc));
    count++;
  }
  console.log('PASS: '+count+' legacy idle ship grants isolated from active story rewards');
}
