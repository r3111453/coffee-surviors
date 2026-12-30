// Exercise the same XP tables used by native Rw, including promotion and caps.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStoryJournal} from '../browser-platform/story-run.mjs';

export function checkStoryGrowth({fixtures,nativeTransaction,finish,jobs,rules}){
  const {nodes}=JSON.parse(readFileSync(new URL('../admin/talents.json',import.meta.url)));
  const journal=createStoryJournal({nativeTransaction,jobs,jobRules:{},rules});
  let tested=0,rejected=0;
  for(const {stage,char,promotion,job,before} of fixtures){
    for(const mode of ['win','loss','cap']){
      const doc=structuredClone(before);
      const [c]=JSON.parse(doc['characters.v1']);
      const talent=Object.keys(nodes).find(id=>{
        const n=nodes[id];
        return n.job===c.job&&n.points===0&&!n.requires.length;
      });
      assert.ok(talent,c.job);
      c.talents={[talent]:1};
      c.level=mode==='cap'?rules.ci-1:69;
      c.exp=rules.ck(c.level)-2;
      c.jobLevel=promotion?50:mode==='cap'?49:20;
      c.jobExp=promotion?0:rules.cn(c.jobLevel)-2;
      doc['characters.v1']=JSON.stringify([c]);
      const profile={doc,rev:1,runs:[]},id='xp';
      const request={char,stage,key:'growth',storyProtocol:1};
      const {context,reply}=journal.open({profile,request,id,now:0});
      profile.runs.push({id,key:request.key,context,state:'open'});
      const win=mode!=='loss';
      const next=finish({doc,char,stage,promotion,offers:reply.storyOffers,time:10,win,baseExp:5,jobExp:5});
      const settle=proposal=>journal.settle({profile,id,next:proposal,now:10000});
      const saved=settle(next).next.doc;
      const [after]=JSON.parse(saved['characters.v1']);
      assert.equal(after.level,c.level+1);
      assert.equal(after.exp,mode==='cap'?0:3);
      assert.equal(after.job,win?job:c.job);
      assert.equal(after.jobLevel,promotion?(win?1:50):c.jobLevel+1);
      assert.equal(after.jobExp,promotion||mode==='cap'?0:3);
      assert.deepEqual(after.talents,c.talents);
      assert.deepEqual(after.stats,c.stats);
      assert.deepEqual(after.equipped,c.equipped);
      if(promotion&&win)assert.equal(after.localSecondJob.baseJobLevel,50);
      assert.deepEqual(JSON.parse(doc['characters.v1']),[c]);
      tested++;
      const edits=[{exp:-1},{exp:0.5},{exp:'3'},{exp:null},{level:rules.ci+1},
        {exp:mode==='cap'?1:rules.ck(after.level)},{talents:{}}];
      if(!promotion)edits.push({jobExp:-1},{jobExp:0.5},{jobExp:null},{jobExp:'3'},
        {jobLevel:51},{jobExp:mode==='cap'?1:rules.cn(after.jobLevel)});
      for(const edit of edits){
        const bad={...next,'characters.v1':JSON.stringify([{...JSON.parse(next['characters.v1'])[0],...edit}])};
        assert.throws(()=>settle(bad),/invalidStoryRun/,char+' '+JSON.stringify(edit));
        rejected++;
      }
    }
  }
  console.log('PASS: '+tested+' native story growth projections, '+rejected+' rejected XP, level or talent edits');
}
