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
