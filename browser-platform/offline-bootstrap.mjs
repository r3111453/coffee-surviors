// Called only by the opt-in development entry. Not a complete offline game.
import {createLocalApi, installLocalFetch} from './local-api.mjs';
export async function enableOfflineApiPreview({nativeWorker=false,regularRuns=false}={}) {
  if(regularRuns&&!nativeWorker)throw new Error('Regular run preview requires native Worker');
  let migrateDocument,nativeOperation,runLifecycle;
  if(nativeWorker){
    const {runNativeWorker}=await import('./native-worker-client.mjs');
    migrateDocument=doc=>runNativeWorker({doc,body:{op:'secondJobsMigrate'}});
    nativeOperation=(doc,body)=>runNativeWorker({doc,body});
    if(regularRuns){
      const {createSoloRunLifecycle}=await import('./solo-run-adapter.mjs');
      runLifecycle=createSoloRunLifecycle({execute:runNativeWorker});
    }
  }
  const api = await createLocalApi({migrateDocument,nativeOperation,runLifecycle});
  installLocalFetch(api);
  // The game must not attempt live lobby or run WebSockets in this mode.
  const Socket=globalThis.WebSocket;
  if(Socket) globalThis.WebSocket=class extends Socket {
    constructor() {
      throw new DOMException('WebSockets are not available in the local API preview','NotSupportedError');
    }
  };
}
