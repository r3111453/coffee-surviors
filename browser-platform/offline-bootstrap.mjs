// Called only by the opt-in development entry. Not a complete offline game.
import {createLocalApi, installLocalFetch} from './local-api.mjs';
export async function enableOfflineApiPreview({nativeWorker=false}={}) {
  let migrateDocument;
  if(nativeWorker){
    const {runNativeWorker}=await import('./native-worker-client.mjs');
    migrateDocument=doc=>runNativeWorker({doc,body:{op:'secondJobsMigrate'}});
  }
  const api = await createLocalApi({migrateDocument});
  installLocalFetch(api);
  // The game must not attempt live lobby or run WebSockets in this mode.
  const Socket=globalThis.WebSocket;
  if(Socket) globalThis.WebSocket=class extends Socket {
    constructor() {
      throw new DOMException('WebSockets are not available in the local API preview','NotSupportedError');
    }
  };
}
