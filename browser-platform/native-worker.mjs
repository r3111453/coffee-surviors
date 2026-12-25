// Worker adapter for the existing generated engine; no game rules in this file.
// Capture messaging before loading the original Node-oriented headless host.
const reply = globalThis.postMessage.bind(globalThis);
const attach = globalThis.addEventListener.bind(globalThis);
// This preview is restricted to migration/validation and inventory operations.
// No network requests or live server calls are permitted from this worker.
globalThis.fetch = async () => { throw new Error('Worker network fetch is disabled'); };
const operations = new Set(['secondJobsMigrate','secondJobsValidate','buy','sell','discard','refine']);
let used = false;
attach('message', async ({data}) => {
  if (used) { reply({ok:false,error:'workerAlreadyUsed'}); return; }
  used = true;
  try {
    if (!data || !operations.has(data.body?.op)) throw new Error('unsupported');
    await import('./native-worker-host.mjs');
    const engine = await import('./native-engine.mjs');
    if (data.talents !== undefined) engine.configureTalents(data.talents);
    // Refining uses the shipped environment's rates, never a caller-supplied override.
    const run = data.body.op==='refine'
      ? {refineRates:(await import('./refine-settings.mjs')).default}
      : data.run ?? null;
    const result = await engine.nativeTransaction(data.doc,data.body,run);
    reply({ok:true,result});
  } catch(error) {
    reply({ok:false,error:String(error?.field ?? error?.message ?? error)});
  }
});
