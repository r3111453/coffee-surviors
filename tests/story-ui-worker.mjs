// Served by Playwright only. Use the staged engine and its real job settings.
// Opening may roll random offers. Compare the deterministic settlement to Node.
import './offline-api/native-worker-host.mjs';
import {nativeTransaction,configureTalents} from './offline-api/native-engine.mjs';
import talents from './offline-api/local-talents.mjs';
import environment from './offline-api/local-environment.mjs';
import * as rules from './build/soul_linker-JI7_ZzFw.js';
import {createStoryJournal} from './qa-story.mjs';

configureTalents(talents);
self.onmessage=({data:{action,args,jobs}})=>{
  try{
    const journal=createStoryJournal({nativeTransaction,rules,jobs,jobRules:environment.settings.jobs});
    if(action!=='open'&&action!=='settleReported')throw Error('Unexpected story operation');
    const result=action==='open'?journal.open(args):journal.settleReported(args.input,args.report);
    self.postMessage({ok:true,result});
  }catch(error){
    self.postMessage({ok:false,error:error.field??error.message});
  }
};
