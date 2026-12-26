declare const process: {
  env: Record<string, string | undefined>;
};

const SESSION_COOKIE_NAME = 'geocam_edit_session';
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days (1 week)
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function timingSafeStringEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  return timingSafeEqualBytes(new Uint8Array(hashA), new Uint8Array(hashB));
}

async function signSessionToken(expiresAt: number, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(`geocam-hmac:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    enc.encode(`geocam-edit-v1:${expiresAt}`)
  );
  return `${expiresAt}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
}

async function verifySessionToken(
  token: string | null,
  secret: string
): Promise<{ valid: boolean; expiresAt?: number }> {
  if (!token) return { valid: false };
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return { valid: false };

  const expiresRaw = token.slice(0, dotIdx);
  const expiresAt = Number(expiresRaw);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
    return { valid: false };
  }

  const expected = await signSessionToken(expiresAt, secret);
  const enc = new TextEncoder();
  const ok = timingSafeEqualBytes(enc.encode(token), enc.encode(expected));
  return ok ? { valid: true, expiresAt } : { valid: false };
}

function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return null;
}

function buildSessionCookie(token: string, maxAgeSeconds: number): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export async function GET(request: Request): Promise<Response> {
  const expectedPassword = process.env.EDIT_STAMP_PASSWORD?.trim();
  if (!expectedPassword) {
    return jsonResponse({ authenticated: false, configured: false });
  }

  try {
    const token = readCookie(request.headers.get('cookie'), SESSION_COOKIE_NAME);
    const verified = await verifySessionToken(token, expectedPassword);
    if (!verified.valid) {
      return jsonResponse({ authenticated: false, configured: true });
    }
    return jsonResponse({
      authenticated: true,
      configured: true,
      expiresAt: verified.expiresAt,
    });
  } catch (err) {
    console.error('[edit-auth] GET verification failed:', err);
    return jsonResponse({ authenticated: false, configured: true });
  }
}

export async function POST(request: Request): Promise<Response> {
  const expectedPassword = process.env.EDIT_STAMP_PASSWORD?.trim();
  if (!expectedPassword) {
    console.error('[edit-auth] EDIT_STAMP_PASSWORD env var is not configured.');
    return jsonResponse(
      { ok: false, error: 'Sandi akses belum dikonfigurasi di server.' },
      503
    );
  }

  let body: { password?: string };
  try {
    body = (await request.json()) as { password?: string };
  } catch (err) {
    console.error('[edit-auth] Invalid JSON body:', err);
    return jsonResponse({ ok: false, error: 'Permintaan tidak valid.' }, 400);
  }

  const submitted = typeof body.password === 'string' ? body.password.trim() : '';
  if (!submitted) {
    return jsonResponse({ ok: false, error: 'Masukkan sandi terlebih dahulu.' }, 400);
  }

  try {
    const matched = await timingSafeStringEqual(submitted, expectedPassword);
    if (!matched) {
      return jsonResponse({ ok: false, error: 'Sandi salah.' }, 401);
    }

    const expiresAt = Date.now() + SESSION_MAX_AGE_MS;
    const token = await signSessionToken(expiresAt, expectedPassword);

    return jsonResponse(
      { ok: true, expiresAt },
      200,
      { 'Set-Cookie': buildSessionCookie(token, SESSION_MAX_AGE_SECONDS) }
    );
  } catch (err) {
    console.error('[edit-auth] POST login failed:', err);
    return jsonResponse({ ok: false, error: 'Gagal memverifikasi sandi.' }, 500);
  }
}

export async function DELETE(): Promise<Response> {
  return jsonResponse(
    { ok: true },
    200,
    { 'Set-Cookie': buildSessionCookie('', 0) }
  );
}
