import type { CapturedPhotoRecord } from '../types/stamp';
import { listPendingSyncRecords, updatePhotoSyncState } from './photoStore';

const MAX_UPLOAD_BLOB_BYTES = 2_800_000;

export interface DriveUploadOutcome {
  ok: boolean;
  status: 'synced' | 'pending' | 'failed';
  fileUrl?: string;
  folderName?: string;
  error?: string;
}

let cachedConfigured: boolean | null = null;
let activeQueuePromise: Promise<{ synced: number; failed: number }> | null = null;

export async function fetchDriveConfigStatus(forceRefresh = false): Promise<boolean> {
  if (!forceRefresh && cachedConfigured !== null) {
    return cachedConfigured;
  }

  try {
    const res = await fetch('/api/upload-drive', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      cachedConfigured = false;
      return false;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      cachedConfigured = false;
      return false;
    }
    const data = (await res.json()) as { configured?: boolean };
    cachedConfigured = Boolean(data.configured);
    return cachedConfigured;
  } catch {
    return cachedConfigured ?? false;
  }
}

async function compressBlobForUpload(blob: Blob): Promise<Blob> {
  if (blob.size <= MAX_UPLOAD_BLOB_BYTES) return blob;

  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(320, Math.round(bitmap.width * scale));
    canvas.height = Math.max(320, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return blob;
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.8)
    );
    return compressed && compressed.size < blob.size ? compressed : blob;
  } catch {
    return blob;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file foto untuk upload.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadRecordToDrive(
  record: CapturedPhotoRecord,
  deviceName: string
): Promise<DriveUploadOutcome> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await updatePhotoSyncState(record.id, {
      driveStatus: 'pending',
      driveError: undefined,
    });
    return {
      ok: false,
      status: 'pending',
      error: 'Perangkat sedang offline. Foto akan otomatis diunggah saat online.',
    };
  }

  await updatePhotoSyncState(record.id, {
    driveStatus: 'uploading',
    driveError: undefined,
  });

  try {
    const uploadBlob = await compressBlobForUpload(record.blob);
    const base64Data = await blobToBase64(uploadBlob);

    const response = await fetch('/api/upload-drive', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: record.filename,
        deviceName,
        mimeType: 'image/jpeg',
        base64Data,
        metadata: {
          headline: record.headline,
          coordinates: record.coordinatesText,
          dateText: record.dateText,
          note: record.noteText,
        },
      }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const msg = 'Endpoint Google Drive belum tersedia pada server ini.';
      await updatePhotoSyncState(record.id, {
        driveStatus: 'failed',
        driveError: msg,
      });
      return { ok: false, status: 'failed', error: msg };
    }

    const data = (await response.json()) as {
      ok?: boolean;
      fileUrl?: string;
      folderName?: string;
      error?: string;
      code?: string;
    };

    if (!response.ok || !data.ok) {
      const errMsg = data.error || `Gagal upload ke Google Drive (HTTP ${response.status}).`;
      const nextStatus = data.code === 'NOT_CONFIGURED' ? 'pending' : 'failed';
      await updatePhotoSyncState(record.id, {
        driveStatus: nextStatus,
        driveError: errMsg,
      });
      return { ok: false, status: nextStatus, error: errMsg };
    }

    await updatePhotoSyncState(record.id, {
      driveStatus: 'synced',
      driveFileUrl: data.fileUrl,
      driveFolderName: data.folderName || deviceName,
      driveError: undefined,
    });

    return {
      ok: true,
      status: 'synced',
      fileUrl: data.fileUrl,
      folderName: data.folderName || deviceName,
    };
  } catch (err) {
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    const nextStatus = isOffline ? 'pending' : 'failed';
    const errMsg = isOffline
      ? 'Koneksi terputus. Akan diunggah otomatis saat kembali online.'
      : err instanceof Error
        ? err.message
        : 'Gagal menghubungi server upload Google Drive.';

    await updatePhotoSyncState(record.id, {
      driveStatus: nextStatus,
      driveError: errMsg,
    });
    return { ok: false, status: nextStatus, error: errMsg };
  }
}

export function syncPendingQueue(
  deviceName: string,
  onUpdate?: () => void
): Promise<{ synced: number; failed: number }> {
  if (activeQueuePromise) {
    return activeQueuePromise;
  }

  activeQueuePromise = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { synced: 0, failed: 0 };
    }

    const configured = await fetchDriveConfigStatus();
    if (!configured) {
      return { synced: 0, failed: 0 };
    }

    const pending = await listPendingSyncRecords();
    let synced = 0;
    let failed = 0;

    for (const item of pending) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      const result = await uploadRecordToDrive(item, deviceName);
      if (result.ok) {
        synced += 1;
      } else if (result.status === 'failed') {
        failed += 1;
      }
      onUpdate?.();
    }

    return { synced, failed };
  })().finally(() => {
    activeQueuePromise = null;
  });

  return activeQueuePromise;
}
