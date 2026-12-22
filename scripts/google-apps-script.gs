/**
 * Google Apps Script Web App untuk Geo-Cam (Auto-Backup per Device ke Google Drive)
 *
 * Cara pasang (gratis, ~2 menit):
 * 1. Buat 1 folder induk di Google Drive Anda (misalnya "Geo-Cam"), lalu salin ID foldernya dari URL:
 *    https://drive.google.com/drive/folders/<ID_FOLDER_ADA_DI_SINI>
 * 2. Buka https://script.google.com -> Proyek Baru -> tempel seluruh isi file ini.
 * 3. Isi ROOT_FOLDER_ID di bawah dengan ID folder Google Drive Anda.
 *    (Opsional: isi SHARED_SECRET dengan teks acak dan samakan dengan env var GDRIVE_SECRET di Vercel.)
 * 4. Klik "Deploy" -> "New deployment" -> Type: "Web app"
 *    - Execute as: Me (akun Google Drive Anda)
 *    - Who has access: Anyone
 * 5. Salin Web App URL (akhiran /exec) lalu simpan di Vercel Project Settings -> Environment Variables:
 *    - GDRIVE_WEBHOOK_URL = <Web App URL Anda>
 *    - GDRIVE_SECRET      = <samakan dengan SHARED_SECRET, atau kosongkan jika tidak dipakai>
 */

const ROOT_FOLDER_ID = '1NJaRq36co6C2WjtZZJ7L7Mt83wMtdLAX';
const SHARED_SECRET = 'akusayangzalsa';

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut({ ok: false, error: 'Request body kosong.' });
    }

    const payload = JSON.parse(e.postData.contents);

    if (SHARED_SECRET && payload.secret !== SHARED_SECRET) {
      return jsonOut({ ok: false, error: 'Secret tidak cocok (Unauthorized).' });
    }

    const folderName = sanitizeName(payload.deviceName || 'Unknown-Device', 48);
    const filename = sanitizeName(
      payload.filename || 'GPSMapCam_' + Date.now() + '.jpg',
      96
    );
    const mimeType = payload.mimeType || 'image/jpeg';

    if (!payload.base64Data) {
      return jsonOut({ ok: false, error: 'base64Data kosong.' });
    }

    const rootFolder = DriveApp.getFolderById(ROOT_FOLDER_ID);
    const deviceFolder = getOrCreateSubfolderAtomic(rootFolder, folderName);

    const bytes = Utilities.base64Decode(payload.base64Data);
    const blob = Utilities.newBlob(bytes, mimeType, filename);
    const file = deviceFolder.createFile(blob);

    if (payload.metadata) {
      const lines = [
        payload.metadata.headline || '',
        payload.metadata.coordinates || '',
        payload.metadata.dateText || '',
        payload.metadata.note ? 'Note: ' + payload.metadata.note : '',
        'Device: ' + folderName,
      ].filter(Boolean);
      if (lines.length > 0) {
        file.setDescription(lines.join('\n'));
      }
    }

    return jsonOut({
      ok: true,
      fileId: file.getId(),
      fileUrl: file.getUrl(),
      folderName: folderName,
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

/**
 * Menggunakan LockService agar 2 foto bersamaan dari device baru
 * tidak membuat folder duplikat.
 */
function getOrCreateSubfolderAtomic(parentFolder, name) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existing = parentFolder.getFoldersByName(name);
    if (existing.hasNext()) {
      return existing.next();
    }
    return parentFolder.createFolder(name);
  } finally {
    lock.releaseLock();
  }
}

function sanitizeName(raw, maxLen) {
  return String(raw)
    .trim()
    .replace(/[\\/:*?"<>|#%]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen) || 'Geo-Cam';
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
