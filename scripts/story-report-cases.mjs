// Compare the native kill accumulator and native end-of-run save with
// the journal. Scripted MVP credits need not be actual enemy kills.
import assert from 'node:assert/strict';
import {createStoryJournal} from '../browser-platform/story-run.mjs';

export function checkStoryReports({fixtures,nativeTransaction,finish,rules,XP}){
  const jobs=[...rules.J,...rules.c];
  const journal=createStoryJournal({nativeTransaction,jobs,jobRules:{},rules});
  const reports=[];
  let tested=0,rejected=0;
  for(const {char,stage,promotion,before} of fixtures){
    const script=rules.c5[stage],boss=script.bosses.at(-1).id;
    const mob=script.waves[0].pool[0];
    for(const mode of ['scripted','combat','loss','history','empty']){
      const win=mode!=='loss';
      const doc=structuredClone(before);
      const [c]=JSON.parse(doc['characters.v1']);
      c.level=promotion?35:15;
      c.exp=rules.ck(c.level)-1;
      if(!promotion){
        c.jobLevel=20;
        c.jobExp=rules.cn(c.jobLevel)-1;
      }
      doc['characters.v1']=JSON.stringify([c]);
      if(mode==='history')doc['achievements.v1']=JSON.stringify({kills:{[boss]:4},totalKills:9});
      const profile={doc,rev:1,runs:[]},id='report-'+char;
      const request={char,stage,key:'report',storyProtocol:1};
      const {context,reply}=journal.open({profile,request,id,now:0});
      profile.runs.push({id,key:request.key,context,state:'open'});
      const xp=new XP(c,{...script,count:1});
      const killsBy={};
      const enemies=mode==='empty'?[]:[mob,mob,...(mode==='combat'?[boss]:[])];
      for(const [index,key] of enemies.entries()){
        const def=rules.bw[key];
        xp.kill(def.level,def.exp*(index===1?5:1));
        killsBy[key]=(killsBy[key]??0)+1;
      }
      const report={run:id,char,stage,kills:enemies.length,killsBy,mvps:win?[boss]:[],
        baseExp:xp.base,jobExp:xp.job,win,time:90.75,level:5};
      const next=finish({...report,runLevel:report.level,doc,promotion,offers:reply.storyOffers});
      const args={profile,id,next,now:100000};
      const settle=(result,save=next)=>journal.settleReported({...args,next:save},result);
      const snapshot=JSON.stringify(args);
      if(mode==='empty'){
        assert.throws(()=>settle(report),/bad/,'native win requires a credited kill');
        assert.equal(JSON.stringify(args),snapshot);
        rejected++;
        continue;
      }
      const saved=settle(report).next.doc;
      const stats=JSON.parse(saved['achievements.v1']);
      assert.equal(stats.kills[boss]??0,(mode==='history'?4:0)+Number(win));
      assert.equal(stats.totalKills,(mode==='history'?9:0)+enemies.length);
      assert.equal(stats.kills[mob]??0,killsBy[mob]??0);
      const [after]=JSON.parse(saved['characters.v1']);
      assert.equal(after.job,win&&promotion?promotion:c.job);
      assert.equal(after.level,c.level+1);
      assert.deepEqual(after.equipped,c.equipped);
      if(mode==='scripted')reports.push({args,report,saved});
      tested++;
      const edits=[{run:'stale'},{char:'other'},{stage:'other'},{win:!win},{time:89},
        {level:6},{kills:99},{baseExp:xp.base+1},{jobExp:-1},{mvps:[boss,boss]},
        {killsBy:{poring:enemies.length}}];
      if(!promotion)edits.push({jobExp:xp.job+1});
      for(const edit of edits){
        assert.throws(()=>settle({...report,...edit}),/invalidStoryRun/,char+JSON.stringify(edit));
        rejected++;
      }
      for(const key of ['exp',...(!promotion?['jobExp']:[])]){
        const chars=JSON.parse(next['characters.v1']);
        chars[0][key]++;
        assert.throws(()=>settle(report,{...next,'characters.v1':JSON.stringify(chars)}),/invalidStoryRun/);
        rejected++;
      }
      assert.equal(JSON.stringify(args),snapshot);
    }
  }
  console.log('PASS: '+tested+' story reports with native XP, '+rejected+' rejected mismatches or zero-kill wins');
  return reports;
}
