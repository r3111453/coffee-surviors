// Worker adapter for the existing generated engine; no game rules in this file.
// Capture messaging before loading the original Node-oriented headless host.
const reply = globalThis.postMessage.bind(globalThis);
const attach = globalThis.addEventListener.bind(globalThis);
// This preview is restricted to migration/validation and deterministic inventory operations.
// No network requests or live server calls are permitted from this worker.
globalThis.fetch = async () => { throw new Error('Worker network fetch is disabled'); };
const operations = new Set(['secondJobsMigrate','secondJobsValidate','buy','sell','discard']);
let used = false;
attach('message', async ({data}) => {
  if (used) { reply({ok:false,error:'workerAlreadyUsed'}); return; }
  used = true;
  try {
    if (!data || !operations.has(data.body?.op)) throw new Error('unsupported');
    await import('./native-worker-host.mjs');
    const engine = await import('./native-engine.mjs');
    if (data.talents !== undefined) engine.configureTalents(data.talents);
    const result = await engine.nativeTransaction(data.doc,data.body,data.run ?? null);
    reply({ok:true,result});
  } catch(error) {
    reply({ok:false,error:String(error?.field ?? error?.message ?? error)});
  }
});
