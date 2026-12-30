// Worker adapter for the existing generated engine; no game rules in this file.
// Capture messaging before loading the original Node-oriented headless host.
const reply = globalThis.postMessage.bind(globalThis);
const attach = globalThis.addEventListener.bind(globalThis);
// The isolated worker can invoke existing inventory, migration and explicitly
// configured solo settlement computations; it is not a run authority.
// No network requests or live server calls are permitted from this worker.
globalThis.fetch = async () => { throw new Error('Worker network fetch is disabled'); };
const operations = new Set(['secondJobsMigrate','secondJobsValidate','secondSpecReset','buy','sell','discard','refine','loot']);
// The native loader also normalizes inventory and starter equipment. Only
// commit the fields owned by this operation, even on an older save.
async function resetSpecialization(engine,doc,body){
  const roster=JSON.parse(doc['characters.v1']??'[]');
  const account=JSON.parse(doc['account.v1']??'{}');
  const matches=roster.filter(c=>c.id===body.char);
  if(typeof body.char!=='string'||!body.char||matches.length!==1)throw Error('missing');
  const [character]=matches;
  if(!Number.isSafeInteger(account.kafra)||!Number.isInteger(character.spec)||
     character.spec<0||character.spec>2)throw Error('missing');
  const result=await engine.nativeTransaction({...doc,'characters.v1':JSON.stringify(matches)},body);
  const balance=JSON.parse(result.doc['account.v1']).kafra;
  const [reset]=JSON.parse(result.doc['characters.v1']);
  if(!Number.isSafeInteger(balance)||balance<0||balance>=account.kafra||
     reset?.id!==character.id||reset.job!==character.job||reset.spec!==undefined)
    throw Error('invalidReset');
  // All catalog node IDs are job-prefixed. Reject unexpected changes to
  // inherited or unknown nodes instead of persisting a repaired build.
  const retained=Object.entries(character.talents).filter(([id])=>!id.startsWith(character.job+'.'));
  if(Object.keys(reset.talents).length!==retained.length||
     retained.some(([id,rank])=>reset.talents[id]!==rank))throw Error('invalidReset');
  account.kafra=balance;
  delete character.spec;
  character.talents=reset.talents;
  return {doc:{...doc,'characters.v1':JSON.stringify(roster),'account.v1':JSON.stringify(account)}};
}
let used = false;
attach('message', async ({data}) => {
  if (used) { reply({ok:false,error:'workerAlreadyUsed'}); return; }
  used = true;
  try {
    if (!data || !operations.has(data.body?.op)) throw new Error('unsupported');
    // Settlement must be given an explicit local run snapshot by the host.
    // Do not accept multiplayer pool settlement through this isolated worker.
    if(data.body.op==='loot'){
      const run=data.run;
      if(!run||typeof run!=='object'||Array.isArray(run)||run.groupPool!==false||
        typeof run.stage!=='string'||typeof run.character_id!=='string'||
        !run.request||typeof run.request!=='object'||Array.isArray(run.request)||
        Object.hasOwn(run.request,'party')||
        typeof run.rollSettlement!=='boolean')throw new Error('invalidRunSnapshot');
    }
    await import('./native-worker-host.mjs');
    const engine = await import('./native-engine.mjs');
    if(data.body.op==='secondSpecReset'){
      reply({ok:true,result:await resetSpecialization(engine,data.doc,data.body)});
      return;
    }
    if(data.body.op==='loot'&&data.talents!==undefined)throw new Error('invalidRunSnapshot');
    if (data.talents !== undefined) engine.configureTalents(data.talents);
    // Refining uses the shipped environment's rates, never a caller-supplied override.
    let run = data.body.op==='refine'
      ? {refineRates:(await import('./refine-settings.mjs')).default}
      : data.run ?? null;
    if(data.body.op==='loot'){
      const settings=(await import('./run-environment.mjs')).default;
      // Environment overrides come from the checked-out repository, not the
      // request snapshot. Database-admin changes are not available in this mode.
      run={...run,extra_monsters:Object.hasOwn(settings.stageMonsters,run.stage)?settings.stageMonsters[run.stage]:[],
        dropRates:settings.drops,cardRates:settings.cardRates,equipmentRates:settings.equipmentRates};
    }
    const result = await engine.nativeTransaction(data.doc,data.body,run);
    reply({ok:true,result});
  } catch(error) {
    reply({ok:false,error:String(error?.field ?? error?.message ?? error)});
  }
});
