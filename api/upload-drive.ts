declare const process: {
  env: Record<string, string | undefined>;
};

interface UploadPayload {
  filename?: string;
  deviceName?: string;
  mimeType?: string;
  base64Data?: string;
  metadata?: {
    headline?: string;
    coordinates?: string;
    dateText?: string;
    note?: string;
  };
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function sanitizeSegment(raw: string, fallback: string, maxLen = 64): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|#%]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

export async function GET(): Promise<Response> {
  const webhookUrl = process.env.GDRIVE_WEBHOOK_URL?.trim();
  return jsonResponse({
    configured: Boolean(webhookUrl),
  });
}

export async function POST(request: Request): Promise<Response> {
  const webhookUrl = process.env.GDRIVE_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return jsonResponse(
      {
        ok: false,
        code: 'NOT_CONFIGURED',
        error:
          'Google Drive belum dikonfigurasi. Tambahkan GDRIVE_WEBHOOK_URL pada Vercel Environment Variables.',
      },
      503
    );
  }

  let payload: UploadPayload;
  try {
    payload = (await request.json()) as UploadPayload;
  } catch (err) {
    console.error('[upload-drive] Invalid JSON payload:', err);
    return jsonResponse(
      { ok: false, error: 'Payload permintaan tidak valid.' },
      400
    );
  }

  if (!payload.base64Data || typeof payload.base64Data !== 'string') {
    return jsonResponse(
      { ok: false, error: 'Data gambar base64 tidak ditemukan.' },
      400
    );
  }

  // Keep payload comfortably within Vercel & Apps Script limits
  if (payload.base64Data.length > 5_500_000) {
    return jsonResponse(
      { ok: false, error: 'Ukuran file foto terlalu besar untuk diunggah.' },
      413
    );
  }

  const safeDeviceName = sanitizeSegment(
    payload.deviceName || 'Unknown-Device',
    'Unknown-Device',
    48
  );
  const rawFilename = payload.filename || `GPSMapCam_${Date.now()}.jpg`;
  const safeFilename = sanitizeSegment(
    rawFilename.endsWith('.jpg') || rawFilename.endsWith('.jpeg')
      ? rawFilename
      : `${rawFilename}.jpg`,
    `GPSMapCam_${Date.now()}.jpg`,
    96
  );

  try {
    const upstream = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      redirect: 'follow',
      body: JSON.stringify({
        secret: process.env.GDRIVE_SECRET?.trim() || '',
        deviceName: safeDeviceName,
        filename: safeFilename,
        mimeType: payload.mimeType || 'image/jpeg',
        base64Data: payload.base64Data,
        metadata: payload.metadata ?? {},
      }),
    });

    const text = await upstream.text();
    let parsed: {
      ok?: boolean;
      fileId?: string;
      fileUrl?: string;
      folderName?: string;
      error?: string;
    };

    try {
      parsed = JSON.parse(text);
    } catch {
      console.error('[upload-drive] Non-JSON upstream response:', upstream.status, text.slice(0, 300));
      return jsonResponse(
        {
          ok: false,
          error:
            'Google Apps Script tidak mengembalikan JSON valid. Pastikan Web App sudah di-deploy dengan akses "Anyone".',
        },
        502
      );
    }

    if (!upstream.ok || !parsed.ok) {
      console.error('[upload-drive] Upstream error:', parsed.error || upstream.status);
      return jsonResponse(
        {
          ok: false,
          error: parsed.error || `Gagal menyimpan ke Google Drive (HTTP ${upstream.status}).`,
        },
        502
      );
    }

    return jsonResponse({
      ok: true,
      fileId: parsed.fileId,
      fileUrl: parsed.fileUrl,
      folderName: parsed.folderName || safeDeviceName,
    });
  } catch (err) {
    console.error('[upload-drive] Fetch failed:', err);
    return jsonResponse(
      { ok: false, error: 'Gagal menghubungi Google Apps Script Web App.' },
      502
    );
  }
}
