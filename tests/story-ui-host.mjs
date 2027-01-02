// Run in a separate process so the native engine's DOM shim cannot affect Playwright.
import '../scripts/native-host.mjs';
import {nativeTransaction} from '../native-engine.mjs';
import * as rules from '../client/build/soul_linker-JI7_ZzFw.js';
import {createStoryJournal} from '../browser-platform/story-run.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Optional level 70 castle fixture. Spend existing points through the
// original rule checks before opening the run, never during combat.
const attacker=process.argv.includes('--attacker');
if(attacker||process.argv.includes('--defender')){
  const [c]=JSON.parse(readFileSync(0,'utf8'));
  assert.ok(['swordsman','acolyte','thief','merchant'].includes(c.job));
  const holy=process.argv.includes('--holy-defence');
  if(holy)assert.ok(!attacker&&c.job==='acolyte');
  const branch=holy?1:2;
  Object.assign(c.stats,holy?{vit:80,int:58}:attacker?{str:90,vit:20}:{vit:80,str:58});
  assert.ok(rules.cr(c.level,c.stats)>=0);
  if(attacker){
    assert.deepEqual(c.talents,{});
    writeFileSync(1,JSON.stringify([c]));
    process.exit(0);
  }
  const priority=n=>['swordsman.2.provoke_area','swordsman.2.taunt'].includes(n.id)?100:n.row;
  const defence=Object.values(rules.d).filter(n=>n.job===c.job&&n.branch===branch)
    .sort((a,b)=>priority(a)-priority(b));
  for(const n of defence){
    while(rules.w(n,c.job,c.jobLevel,c.talents,branch)){
      c.talents[n.id]=(c.talents[n.id]??0)+1;
    }
  }
  const spent=Object.values(c.talents).reduce((a,b)=>a+b,0);
  if(c.job==='merchant'){
    // All 16 nodes of the third merchant tree cap at 49 points in total.
    assert.equal(spent,49);
    assert.equal(rules.y(c.jobLevel)-spent,1);
    assert.ok(defence.every(n=>c.talents[n.id]===n.maxRank));
  }else assert.equal(spent,rules.y(c.jobLevel));
  writeFileSync(1,JSON.stringify([c]));
  process.exit(0);
}
const journal=createStoryJournal({nativeTransaction,jobs:[...rules.J,...rules.c],rules,jobRules:{}});
const {profile,request,id,now,next,report}=JSON.parse(readFileSync(0,'utf8'));
if(request){
  writeFileSync(1,JSON.stringify(journal.open({profile,request,id,now})));
}else{
  const args={profile,id,next,now};
  const result=journal.settleReported(args,report);
  assert.throws(()=>journal.settleReported({...args,profile:result.next},report),/invalidStoryRun/);
  for(const edit of [{run:'other'},{win:!report.win},{kills:report.kills+1},{baseExp:report.baseExp+1}]){
    assert.throws(()=>journal.settleReported(args,{...report,...edit}),/invalidStoryRun/);
  }
  writeFileSync(1,JSON.stringify(result));
}
process.exit(0);
