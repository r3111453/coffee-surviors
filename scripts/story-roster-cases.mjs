// Native wa seeds MVP history from every non-dev character, including
// characters that did not enter the story. Exercise old, partial accounts.
import assert from 'node:assert/strict';
import {createStoryJournal} from '../browser-platform/story-run.mjs';

export function checkStoryRoster({fixtures,nativeTransaction,finish,jobs,rules}){
  const journal=createStoryJournal({nativeTransaction,jobs,rules,jobRules:{}});
  let tested=0,rejected=0;
  for(const {before,stage,char,promotion,job} of fixtures){
    for(const mode of ['win','unfinished','retired']){
      const doc=structuredClone(before);
      const [active]=JSON.parse(doc['characters.v1']);
      const other=structuredClone(active);
      Object.assign(other,{id:'other',slot:1,name:'Other',level:85,equipped:{},
        stagesCleared:[stage],mvpsDefeated:['osiris'],extension:{keep:77}});
      if(!promotion)Object.assign(other,{storyWeapon:true,storyWeaponIds:[1110]});
      Object.assign(other.record,{runs:7,wins:3,totalKills:56,bestKills:17,totalTime:240,bestTime:90});
      doc['characters.v1']=JSON.stringify([active,other]);
      const retired=mode==='retired',win=mode!=='unfinished';
      if(retired)doc['achievements.v1']=JSON.stringify({runs:27,wins:15,totalKills:456,
        kills:{osiris:7,poring:33},maxLevel:91,stages:['prontera']});
      const profile={doc,rev:2,runs:[]},id='roster';
      const request={char,stage,key:id,storyProtocol:1};
      const {context,reply}=journal.open({profile,id,request,now:0});
      profile.runs.push({id,key:id,context,state:'open'});
      const next=finish({doc,char,stage,promotion,offers:reply.storyOffers,win,bossDefeated:true});
      if(!win){
        const roster=JSON.parse(next['characters.v1']);
        roster.find(c=>c.id===char).stagesCleared=[stage];
        next['characters.v1']=JSON.stringify(roster);
      }
      const settle=proposal=>journal.settle({profile,id,next:proposal,now:10000});
      const result=settle(next),saved=result.next.doc;
      const chars=JSON.parse(saved['characters.v1']);
      const current=chars.find(c=>c.id===char),idle=chars.find(c=>c.id===other.id);
      assert.deepEqual(idle,other);
      assert.equal(current.job,win?job:active.job);
      assert.equal(result.reply.storyItems.length,win?1:0);
      if(!win){
        assert.equal(result.reply.unfinishedStory.removeAchievement,false);
        assert.ok(!current.stagesCleared.includes(stage));
      }
      const a=JSON.parse(saved['achievements.v1']);
      assert.ok(a.stages.includes(stage));
      assert.equal(a.maxLevel,retired?91:85);
      assert.equal(a.runs,retired?28:8);
      assert.equal(a.wins,retired?16:win?4:3);
      assert.equal(a.totalKills,retired?457:57);
      assert.equal(a.kills.osiris,retired?7:1);
      if(retired)assert.equal(a.kills.poring,33);
      assert.equal(a.kills[promotion?'high_orc':'drake'],1);
      tested++;
      for(const edit of [x=>delete x.kills.osiris,x=>x.kills.osiris=0,x=>x.stages=[]]){
        const stats=JSON.parse(next['achievements.v1']);
        edit(stats);
        assert.throws(()=>settle({...next,'achievements.v1':JSON.stringify(stats)}),/invalidStoryRun/);
        rejected++;
      }
      assert.deepEqual(JSON.parse(doc['characters.v1']),[active,other]);
    }
  }
  console.log('PASS: '+tested+' shared story histories, '+rejected+' rejected history edits');
}
