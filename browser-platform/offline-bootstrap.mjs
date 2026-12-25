// Called only by the opt-in development entry. Not a complete offline game.
import {createLocalApi, installLocalFetch} from './local-api.mjs';
export async function enableOfflineApiPreview() {
  const api = await createLocalApi();
  installLocalFetch(api);
  // The game must not attempt live lobby or run WebSockets in this mode.
  const Socket=globalThis.WebSocket;
  if(Socket) globalThis.WebSocket=class extends Socket {
    constructor() {
      throw new DOMException('WebSockets are not available in the local API preview','NotSupportedError');
    }
  };
}
