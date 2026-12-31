// Run in a separate process so the native engine's DOM shim cannot affect Playwright.
import '../scripts/native-host.mjs';
import {nativeTransaction} from '../native-engine.mjs';
import * as rules from '../client/build/soul_linker-JI7_ZzFw.js';
import {createStoryJournal} from '../browser-platform/story-run.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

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
