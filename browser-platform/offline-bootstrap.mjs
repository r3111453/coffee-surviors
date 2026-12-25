// Called only by the opt-in development entry. Not a complete offline game.
import {createLocalApi, installLocalFetch} from './local-api.mjs';
// Bounded, in-memory troubleshooting counters; no bodies, credentials, URLs,
// query strings, save content, or timestamps are collected or transmitted.
export function createOfflineDiagnostics(limit=32) {
  const counts=new Map();
  let omitted=0;
  return {
    record(event) {
      const kind=event.kind;
      if(!['local-api','external-fetch','external-write','websocket'].includes(kind))return;
      const status=Number.isInteger(event.status)&&event.status>=400&&event.status<=599?event.status:0;
      const method=kind==='local-api'&&['GET','POST','PUT','PATCH','DELETE','HEAD'].includes(event.method)?event.method:'';
      const action=kind==='local-api'&&typeof event.action==='string'&&/^[a-z][a-z0-9_-]{0,47}$/i.test(event.action)?event.action:kind==='local-api'?'[other]':'';
      const key=JSON.stringify({kind,status,method,action});
      if(counts.has(key))counts.set(key,counts.get(key)+1);
      else if(counts.size<limit)counts.set(key,1);
      else omitted++;
    },
    snapshot() {
      return {format:1,omitted,events:[...counts].map(([key,count])=>({...JSON.parse(key),count}))};
    }
  };
}
export async function enableOfflineApiPreview({nativeWorker=false,regularRuns=false}={}) {
  if(regularRuns&&!nativeWorker)throw new Error('Regular run preview requires native Worker');
  let migrateDocument,nativeOperation,runLifecycle,environmentSnapshot,validateDocument;
  if(nativeWorker){
    const {runNativeWorker}=await import('./native-worker-client.mjs');
    environmentSnapshot=(await import('./local-environment.mjs')).default;
    const talents=(await import('./local-talents.mjs')).default;
    validateDocument=(doc,next)=>runNativeWorker({doc,body:{op:'secondJobsValidate',next,
      jobRules:environmentSnapshot.settings.jobs},talents});
    migrateDocument=doc=>runNativeWorker({doc,body:{op:'secondJobsMigrate'}});
    nativeOperation=(doc,body)=>runNativeWorker({doc,body});
    if(regularRuns){
      const {createSoloRunLifecycle}=await import('./solo-run-adapter.mjs');
      runLifecycle=createSoloRunLifecycle({execute:runNativeWorker});
    }
  }
  const api = await createLocalApi({migrateDocument,nativeOperation,runLifecycle,environmentSnapshot,validateDocument});
  const diagnostics=createOfflineDiagnostics();
  installLocalFetch(api,{onDiagnostic:event=>diagnostics.record(event)});
  globalThis.offlinePreviewDiagnostics=()=>diagnostics.snapshot();
  // Background beacons bypass fetch. Offline mode intentionally discards
  // them rather than transmitting telemetry to the static host.
  if(globalThis.navigator&&typeof navigator.sendBeacon==='function'){
    Object.defineProperty(navigator,'sendBeacon',{configurable:true,value:()=>true});
  }
  // The game must not attempt live lobby or run WebSockets in this mode.
  const Socket=globalThis.WebSocket;
  if(Socket) globalThis.WebSocket=class extends Socket {
    constructor() {
      diagnostics.record({kind:'websocket',status:503});
      throw new DOMException('WebSockets are not available in the local API preview','NotSupportedError');
    }
  };
}
