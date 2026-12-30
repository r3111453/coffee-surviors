// Generic browser persistence layer. Does not depend on game code or assets.
export const FORMAT = 'browser-platform-document-v1';

export class RevisionConflict extends Error {
  constructor(actual) {
    super('Document revision has changed');
    this.name = 'RevisionConflict';
    this.actual = actual;
  }
}
function key(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256)
    throw new TypeError('Invalid ' + label);
  return value;
}
function jsonCopy(value) {
  function check(v) {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
    if (typeof v === 'number' && Number.isFinite(v)) return;
    if (Array.isArray(v)) { for (const item of v) check(item); return; }
    if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      for (const item of Object.values(v)) check(item);
      return;
    }
    throw new TypeError('Document must contain JSON values only');
  }
  check(value);
  return JSON.parse(JSON.stringify(value));
}
function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}
async function transact(db, stores, mode, operation) {
  const tx = db.transaction(stores, mode);
  const done = finished(tx);
  // Attach a rejection handler even when the operation rejects first.
  done.catch(() => {});
  try {
    const result = await operation(tx);
    await done;
    return result;
  } catch (error) {
    try { tx.abort(); } catch {}
    await done.catch(() => {});
    throw error;
  }
}
export async function openLocalStore({name = 'coffee-browser-platform-v1', factory = globalThis.indexedDB} = {}) {
  if (!factory) throw new Error('IndexedDB unavailable');
  const opening = factory.open(name, 1);
  opening.onupgradeneeded = () => {
    const db = opening.result;
    db.createObjectStore('documents', {keyPath: 'id'});
    db.createObjectStore('writes', {keyPath: ['id', 'mutationId']});
  };
  const db = await new Promise((resolve, reject) => {
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => reject(new Error('Close other tabs to open the document database'));
  });
  db.onversionchange = () => db.close();
  return {
    close() { db.close(); },
    async read(id) {
      key(id, 'document id');
      return transact(db, ['documents'], 'readonly', async tx => {
        return await request(tx.objectStore('documents').get(id)) ?? null;
      });
    },
    async write(id, expectedRevision, value, mutationId, guard) {
      key(id, 'document id');
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
        throw new TypeError('Invalid expected revision');
      if (mutationId !== undefined) key(mutationId, 'mutation id');
      const document = jsonCopy(value);
      const signature = JSON.stringify([expectedRevision, document]);
      return transact(db, ['documents', 'writes'], 'readwrite', async tx => {
        const docs = tx.objectStore('documents');
        const writes = tx.objectStore('writes');
        if (mutationId !== undefined) {
          const existing = await request(writes.get([id, mutationId]));
          if (existing) {
            if (existing.signature !== signature) throw new Error('Mutation id reused with different content');
            // Return the committed snapshot even if other writes have followed.
            return existing.reply;
          }
        }
        // Check session/roster ownership in the same transaction as the
        // auxiliary write, without advancing the profile's revision.
        if (guard) {
          const revision = (await request(docs.get(guard.id)))?.revision ?? 0;
          if (revision !== guard.revision) throw new RevisionConflict(revision);
        }
        const previous = await request(docs.get(id));
        const current = previous?.revision ?? 0;
        if (expectedRevision !== current) throw new RevisionConflict(current);
        if (current === Number.MAX_SAFE_INTEGER) throw new Error('Revision exhausted');
        const reply = {id, revision: current + 1, value: document};
        await request(docs.put(reply));
        if (mutationId !== undefined)
          await request(writes.add({id, mutationId, signature, reply}));
        return reply;
      });
    },
    async exportDocument(id) {
      const record = await this.read(id);
      if (!record) throw new Error('Document not found');
      return JSON.stringify({format: FORMAT, document: record});
    },
    async importDocument(id, serialized, expectedRevision = 0) {
      const data = JSON.parse(serialized);
      if (data?.format !== FORMAT || !data.document || !Object.hasOwn(data.document, 'value'))
        throw new Error('Unsupported backup format');
      return this.write(id, expectedRevision, data.document.value);
    }
  };
}
