import assert from 'node:assert/strict';
import {createStoryJournal} from '../browser-platform/story-run.mjs';
import makeCoat from '../tests/story-coat.cjs';

export function checkCastleArmor({fixtures,nativeTransaction,finish,rules,engine}){
  const journal=createStoryJournal({nativeTransaction,jobs:[...rules.J,...rules.c],rules,jobRules:{}});
  let count=0,rejected=0;
  for(const {before,stage,char,promotion} of fixtures){
    if(stage!=='prt_castle')continue;
    const [hero]=JSON.parse(before['characters.v1']);
    const account=JSON.parse(before['account.v1']);
    const coat=makeCoat(char);
    hero.equipped.armor=coat.uid;
    account.inventory.push(coat);
    const doc={...before,'characters.v1':JSON.stringify([hero]),'account.v1':JSON.stringify(account)};
    function checkLogin(snapshot,job){
      engine.ng(1);
      engine.Fu(snapshot);
      const [loaded]=engine.js();
      assert.equal(loaded.job,job);
      assert.deepEqual(loaded.equipped,hero.equipped);
      for(const item of account.inventory)
        assert.deepEqual(loaded.inventory.filter(x=>x.uid===item.uid),[item]);
    }
    checkLogin(doc,hero.job);
    for(const win of [false,true]){
      const profile={doc,rev:2,runs:[]},id='armor';
      const request={char,stage,key:id,storyProtocol:1};
      const {context,reply}=journal.open({profile,id,request,now:0});
      profile.runs.push({id,key:id,context,state:'open'});
      const next=finish({doc,char,stage,promotion,win,offers:reply.storyOffers});
      const settle=proposal=>journal.settle({profile,id,next:proposal,now:10000});
      const result=settle(next);
      assert.equal(result.reply.storyItems.length,win?1:0);
      checkLogin(result.next.doc,win?promotion:hero.job);
      count++;
      for(const edit of [x=>x.refine++,x=>x.cards[0]=4001,x=>x.affixes[0].value++]){
        const bag=JSON.parse(next['account.v1']);
        edit(bag.inventory.find(x=>x.uid===coat.uid));
        assert.throws(()=>settle({...next,'account.v1':JSON.stringify(bag)}),/invalidStoryRun/);
        rejected++;
      }
    }
  }
  assert.equal(count,56);
  assert.equal(rejected,168);
  console.log('PASS: 56 equipped castle win/loss reloads and 168 rejected armor edits');
}
