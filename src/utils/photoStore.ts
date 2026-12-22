import type { CapturedPhotoRecord } from '../types/stamp';

const DB_NAME = 'geo-cam-db';
const DB_VERSION = 1;
const STORE_NAME = 'photos';

let memoryFallback: CapturedPhotoRecord[] = [];
let usingMemoryFallback = false;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB'));
  });
}

export function isUsingMemoryFallback(): boolean {
  return usingMemoryFallback;
}

export async function savePhotoRecord(record: CapturedPhotoRecord): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan foto'));
    });
    db.close();
  } catch {
    usingMemoryFallback = true;
    memoryFallback = [record, ...memoryFallback.filter((r) => r.id !== record.id)];
  }
}

export async function updatePhotoSyncState(
  id: string,
  patch: Partial<
    Pick<
      CapturedPhotoRecord,
      'driveStatus' | 'driveFileUrl' | 'driveFolderName' | 'driveError'
    >
  >
): Promise<CapturedPhotoRecord | null> {
  try {
    const db = await openDatabase();
    const updated = await new Promise<CapturedPhotoRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as CapturedPhotoRecord | undefined;
        if (!existing) {
          resolve(null);
          return;
        }
        const merged: CapturedPhotoRecord = { ...existing, ...patch };
        store.put(merged);
        tx.oncomplete = () => resolve(merged);
      };
      getReq.onerror = () => reject(getReq.error ?? new Error('Gagal membaca foto'));
      tx.onerror = () => reject(tx.error ?? new Error('Gagal memperbarui status sinkronisasi'));
    });
    db.close();
    return updated;
  } catch {
    usingMemoryFallback = true;
    const existing = memoryFallback.find((r) => r.id === id);
    if (!existing) return null;
    const merged: CapturedPhotoRecord = { ...existing, ...patch };
    memoryFallback = memoryFallback.map((r) => (r.id === id ? merged : r));
    return merged;
  }
}

export async function listPhotoRecords(): Promise<CapturedPhotoRecord[]> {
  try {
    const db = await openDatabase();
    const items = await new Promise<CapturedPhotoRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result as CapturedPhotoRecord[]) ?? []);
      request.onerror = () => reject(request.error ?? new Error('Gagal memuat riwayat foto'));
    });
    db.close();
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    usingMemoryFallback = true;
    return [...memoryFallback].sort((a, b) => b.createdAt - a.createdAt);
  }
}

export async function listPendingSyncRecords(): Promise<CapturedPhotoRecord[]> {
  const all = await listPhotoRecords();
  return all.filter(
    (item) => item.driveStatus === 'pending' || item.driveStatus === 'failed'
  );
}

export async function deletePhotoRecord(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus foto'));
    });
    db.close();
  } catch {
    usingMemoryFallback = true;
    memoryFallback = memoryFallback.filter((r) => r.id !== id);
  }
}

export async function clearAllPhotoRecords(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal mengosongkan galeri'));
    });
    db.close();
  } catch {
    usingMemoryFallback = true;
    memoryFallback = [];
  }
}
