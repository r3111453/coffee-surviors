// Worker adapter for the existing generated engine; no game rules in this file.
// Capture messaging before loading the original Node-oriented headless host.
const reply = globalThis.postMessage.bind(globalThis);
const attach = globalThis.addEventListener.bind(globalThis);
// The isolated worker can invoke existing inventory, migration and explicitly
// configured solo settlement computations; it is not a run authority.
// No network requests or live server calls are permitted from this worker.
globalThis.fetch = async () => { throw new Error('Worker network fetch is disabled'); };
const operations = new Set(['secondJobsMigrate','secondJobsValidate','buy','sell','discard','refine','loot']);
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
