// Exercise the same XP tables used by native Rw, including promotion and caps.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStoryJournal} from '../browser-platform/story-run.mjs';

export function checkStoryGrowth({fixtures,nativeTransaction,finish,jobs,rules}){
  const {nodes}=JSON.parse(readFileSync(new URL('../admin/talents.json',import.meta.url)));
  const journal=createStoryJournal({nativeTransaction,jobs,jobRules:{},rules});
  checkBranches({fixtures,journal,finish,rules});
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
      // A short run must never erase older personal bests on promotion,
      // defeat or reaching the level cap.
      Object.assign(c.record,{runs:8,wins:2,totalKills:177,bestKills:82,
        bestLevel:18,bestTime:110,totalTime:490});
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
      assert.deepEqual(after.record,{...c.record,runs:9,wins:win?3:2,totalKills:178,totalTime:500});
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
      for(const key of ['bestTime','bestKills','bestLevel','totalTime','totalKills','runs','wins']){
        const record={...after.record,[key]:0};
        const bad={...next,'characters.v1':JSON.stringify([{...JSON.parse(next['characters.v1'])[0],record}])};
        // Native settlement rejects negative deltas and invalid win counters
        // before the journal checks the remaining personal bests.
        const native=['totalTime','totalKills'].includes(key)||(win&&['runs','wins'].includes(key));
        assert.throws(()=>settle(bad),{message:native?'bad':'invalidStoryRun'},char+' '+key);
        rejected++;
      }
      if(!promotion)edits.push({jobExp:-1},{jobExp:0.5},{jobExp:null},{jobExp:'3'},
        {jobLevel:51},{jobExp:mode==='cap'?1:rules.cn(after.jobLevel)});
      for(const edit of edits){
        const bad={...next,'characters.v1':JSON.stringify([{...JSON.parse(next['characters.v1'])[0],...edit}])};
        assert.throws(()=>settle(bad),/invalidStoryRun/,char+' '+JSON.stringify(edit));
        rejected++;
      }
    }
  }
  console.log('PASS: '+tested+' native story growth projections, '+rejected+' rejected record, XP, level or talent edits');
}

// Allocate via the original legality check. Cover each first-job branch
// independently and retain account history beyond this character's records.
function checkBranches({fixtures,journal,finish,rules}){
  let tested=0,rejected=0;
  for(const {stage,char,promotion,before,job} of fixtures){
    for(const branch of [0,1,2]){
      const doc=structuredClone(before);
      const [c]=JSON.parse(doc['characters.v1']);
      const nodes=Object.values(rules.d).filter(n=>n.job===c.job&&n.branch===branch)
        .sort((a,b)=>a.row-b.row);
      let spent=0;
      for(const node of nodes){
        while(spent<15&&rules.w(node,c.job,c.jobLevel,c.talents,branch)){
          c.talents[node.id]=(c.talents[node.id]??0)+1;
          spent++;
        }
      }
      assert.equal(spent,15);
      assert.ok(Object.keys(c.talents).length>=3);
      doc['characters.v1']=JSON.stringify([c]);
      const history={runs:87,wins:29,totalKills:930,maxLevel:97,maxJobLevel:50,
        stages:['prontera'],jobs:['mage'],promotions:['wizard'],perks:{saved:1},
        perksOff:['saved'],seen:['previous'],dyes:['old']};
      doc['achievements.v1']=JSON.stringify(history);
      const profile={doc,rev:5,runs:[]},id='branch';
      const request={char,stage,key:id,storyProtocol:1};
      const {context,reply}=journal.open({profile,request,id,now:0});
      profile.runs.push({id,key:id,context,state:'open'});
      const next=finish({doc,char,stage,promotion,offers:reply.storyOffers,win:true});
      const settle=proposal=>journal.settle({profile,id,next:proposal,now:10000});
      const saved=settle(next).next.doc;
      const [after]=JSON.parse(saved['characters.v1']);
      assert.equal(after.job,job);
      assert.deepEqual(after.talents,c.talents);
      assert.deepEqual(after.equipped,c.equipped);
      const a=JSON.parse(saved['achievements.v1']);
      assert.equal(a.maxLevel,97);
      assert.ok(a.stages.includes(stage)&&a.stages.includes('prontera'));
      assert.ok(a.promotions.includes('wizard')&&(!promotion||a.promotions.includes(promotion)));
      assert.ok(a.jobs.includes('mage')&&a.jobs.includes(c.job)&&a.jobs.includes(job));
      for(const field of ['perks','perksOff','seen','dyes'])assert.deepEqual(a[field],history[field]);
      tested++;
      for(const edit of [{maxLevel:98},{maxJobLevel:51},{jobs:[...a.jobs,'other']},
        {stages:[...a.stages,'other']},{promotions:[...a.promotions,'other']},
        {jobs:[...a.jobs,a.jobs[0]]},{perks:{saved:2}},{extra:1}]){
        const bad={...next,'achievements.v1':JSON.stringify({...a,...edit})};
        assert.throws(()=>settle(bad),/invalidStoryRun/,char+' '+JSON.stringify(edit));
        rejected++;
      }
      assert.deepEqual(JSON.parse(doc['achievements.v1']),history);
    }
  }
  console.log('PASS: '+tested+' multi-node story builds, '+rejected+' rejected achievement edits');
}
