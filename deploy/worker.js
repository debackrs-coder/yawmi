/**
 * يومي — Worker
 * يخدم ملفات التطبيق الثابتة، ويوفر واجهة صغيرة لإشعارات Web Push
 * تعمل عندما يكون التطبيق مغلقًا.
 *
 * المسارات:
 *   GET  /api/push/key        المفتاح العام (VAPID) الذي يستخدمه المتصفح
 *   POST /api/push/subscribe  حفظ اشتراك الجهاز
 *   POST /api/push/sync       استبدال قائمة التنبيهات القادمة للجهاز
 *   POST /api/push/off        إيقاف الإشعارات لهذا الجهاز
 *   GET  /api/push/tick?key=  يرسل التنبيهات المستحقة (يستدعيه مؤقّت خارجي)
 */

const VAPID_PUBLIC_KEY =
  'BFfDpWUfjd4JRtKDZyJcouaAM5yIV_gXENowHHzT4RgXjxwtkSZvjwrC5X0CgcOLo4RG2K38ZoAyec18vYjHjK0';
const VAPID_SUBJECT = 'https://yawmi-0w1h4p.freebuff.site';
const MAX_REMINDERS = 300;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_SYNC_BYTES = 4 * 1024 * 1024;
const MAX_SYNC_TASKS = 1000;
const MAX_SYNC_OVERRIDES = 20000;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 200;
const PBKDF2_ITERATIONS = 60000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function base64UrlEncode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(text) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const withPad = padded + '='.repeat((4 - (padded.length % 4)) % 4);
  const binary = atob(withPad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function concatBytes(...chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function textBytes(text) {
  return new TextEncoder().encode(text);
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, dataBytes));
}

let vapidKeyPromise = null;

function importVapidKey(env) {
  if (!vapidKeyPromise) {
    vapidKeyPromise = (async () => {
      const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
      return crypto.subtle.importKey(
        'jwk',
        { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d, ext: true },
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign'],
      );
    })();
  }
  return vapidKeyPromise;
}

/** توقيع VAPID (RFC 8292) لطلب إرسال واحد. */
async function vapidAuthorization(endpoint, env) {
  const audience = new URL(endpoint).origin;
  const header = base64UrlEncode(textBytes(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = base64UrlEncode(
    textBytes(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: VAPID_SUBJECT,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const key = await importVapidKey(env);
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    textBytes(unsigned),
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;
  return `vapid t=${jwt}, k=${VAPID_PUBLIC_KEY}`;
}

/** تشفير الحمولة aes128gcm كما في RFC 8291. */
async function encryptPayload(subscription, payloadBytes) {
  const uaPublic = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.auth);

  const peerKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: peerKey }, ephemeral.privateKey, 256),
  );
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));

  const prkKey = await hmacSha256(authSecret, sharedSecret);
  const keyInfo = concatBytes(textBytes('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1]));
  const ikm = await hmacSha256(prkKey, keyInfo);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cek = (
    await hmacSha256(prk, concatBytes(textBytes('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))
  ).slice(0, 16);
  const nonce = (
    await hmacSha256(prk, concatBytes(textBytes('Content-Encoding: nonce\0'), new Uint8Array([1])))
  ).slice(0, 12);

  const record = concatBytes(payloadBytes, new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, record),
  );

  const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096
  return concatBytes(salt, recordSize, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

async function sendPush(subscription, payload, env) {
  let body;
  try {
    body = await encryptPayload(subscription, textBytes(JSON.stringify(payload)));
    const authorization = await vapidAuthorization(subscription.endpoint, env);
    const response = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        TTL: '86400',
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        Urgency: 'high',
      },
      body,
    });
    if (response.status === 404 || response.status === 410) return 'gone';
    if (response.ok) return 'sent';
    return 'retry';
  } catch {
    return 'retry';
  }
}

let schemaReady = false;

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(
      'CREATE TABLE IF NOT EXISTS push_devices (id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL)',
    ),
    db.prepare(
      'CREATE TABLE IF NOT EXISTS push_reminders (key TEXT PRIMARY KEY, device_id TEXT NOT NULL, fire_at INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0)',
    ),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_push_due ON push_reminders (sent, fire_at)'),
    db.prepare(
      'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL)',
    ),
    db.prepare(
      'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)',
    ),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)'),
    db.prepare(
      'CREATE TABLE IF NOT EXISTS user_data (user_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL)',
    ),
  ]);
  schemaReady = true;
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error('too large');
  return JSON.parse(text || '{}');
}

function cleanText(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase().slice(0, 254);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function isValidPassword(value) {
  return (
    typeof value === 'string' &&
    value.length >= PASSWORD_MIN_LENGTH &&
    value.length <= PASSWORD_MAX_LENGTH
  );
}

function randomHex(byteLength) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', textBytes(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: textBytes(saltHex),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    key,
    256,
  );
  return base64UrlEncode(new Uint8Array(bits));
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', textBytes(token));
  return base64UrlEncode(new Uint8Array(digest));
}

function timingSafeEqual(a, b) {
  const aa = textBytes(String(a));
  const bb = textBytes(String(b));
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i += 1) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

function sessionCookie(token) {
  return `yawmi_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
}

function clearSessionCookie() {
  return 'yawmi_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
}

function sessionToken(request) {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === 'yawmi_session') return decodeURIComponent(rest.join('='));
  }
  const bearer = request.headers.get('authorization') ?? '';
  if (bearer.startsWith('Bearer ')) return bearer.slice(7).trim();
  return '';
}

async function currentUser(request, env) {
  const token = sessionToken(request);
  if (!token) return null;
  await ensureSchema(env.DB);
  const now = Date.now();
  const tokenHash = await hashToken(token);
  const row = await env.DB.prepare(
    'SELECT u.id AS id, u.email AS email, s.expires_at AS expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
  )
    .bind(tokenHash)
    .first();
  if (!row) return null;
  if (Number(row.expires_at) <= now) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  return { id: row.id, email: row.email };
}

async function issueSession(env, userId) {
  const token = randomHex(32);
  const tokenHash = await hashToken(token);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  )
    .bind(tokenHash, userId, now, now + SESSION_TTL_MS)
    .run();
  return token;
}

function authResponse(user, token, status = 200) {
  return new Response(JSON.stringify({ ok: true, email: user.email }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': sessionCookie(token),
    },
  });
}

async function handleRegister(request, env) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email) return json({ error: 'invalid_email' }, 400);
  if (!isValidPassword(body.password)) return json({ error: 'invalid_password' }, 400);
  await ensureSchema(env.DB);
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return json({ error: 'email_taken' }, 409);
  const salt = randomHex(16);
  const passwordHash = await hashPassword(body.password, salt);
  const id = randomHex(16);
  try {
    await env.DB.prepare(
      'INSERT INTO users (id, email, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?)',
    )
      .bind(id, email, passwordHash, salt, Date.now())
      .run();
  } catch {
    return json({ error: 'email_taken' }, 409);
  }
  const token = await issueSession(env, id);
  return authResponse({ id, email }, token, 201);
}

async function handleLogin(request, env) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email || typeof body.password !== 'string' || !body.password) {
    return json({ error: 'invalid_credentials' }, 401);
  }
  await ensureSchema(env.DB);
  const user = await env.DB.prepare(
    'SELECT id, email, password_hash, salt FROM users WHERE email = ?',
  )
    .bind(email)
    .first();
  // اشتقّ الوقت نفسه حتى عند غياب الحساب، لتقليل تسريب وجود الحساب من التوقيت.
  const candidate = await hashPassword(body.password, user?.salt ?? '0'.repeat(32));
  if (!user || !timingSafeEqual(candidate, user.password_hash)) {
    return json({ error: 'invalid_credentials' }, 401);
  }
  const token = await issueSession(env, user.id);
  return authResponse({ id: user.id, email: user.email }, token);
}

async function handleLogout(request, env) {
  const token = sessionToken(request);
  if (token) {
    await ensureSchema(env.DB);
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(await hashToken(token))
      .run();
  }
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': clearSessionCookie(),
    },
  });
}

async function handleMe(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  return json({ ok: true, email: user.email });
}

async function handleDeleteAccount(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(request);
  if (typeof body.password !== 'string' || !body.password) {
    return json({ error: 'invalid_credentials' }, 401);
  }
  const row = await env.DB.prepare(
    'SELECT password_hash, salt FROM users WHERE id = ?',
  )
    .bind(user.id)
    .first();
  if (!row) return json({ error: 'unauthorized' }, 401);
  const candidate = await hashPassword(body.password, row.salt);
  if (!timingSafeEqual(candidate, row.password_hash)) {
    return json({ error: 'invalid_credentials' }, 401);
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM user_data WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': clearSessionCookie(),
    },
  });
}

function validateSyncData(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.app !== 'yawmi' || value.version !== 1) return null;
  if (!Array.isArray(value.tasks) || value.tasks.length > MAX_SYNC_TASKS) return null;
  if (!Array.isArray(value.overrides) || value.overrides.length > MAX_SYNC_OVERRIDES) return null;
  if (!value.settings || typeof value.settings !== 'object' || Array.isArray(value.settings)) return null;
  const taskIds = new Set();
  for (const task of value.tasks) {
    if (!task || typeof task !== 'object' || typeof task.id !== 'string' || !task.id) return null;
    if (taskIds.has(task.id)) return null;
    taskIds.add(task.id);
    if (typeof task.title !== 'string' || !task.title.trim()) return null;
    if (!Array.isArray(task.days) || task.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return null;
  }
  for (const override of value.overrides) {
    if (!override || typeof override !== 'object') return null;
    if (typeof override.key !== 'string' || typeof override.taskId !== 'string') return null;
    if (typeof override.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(override.date)) return null;
  }
  return value;
}

async function handleSyncData(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(request, MAX_SYNC_BYTES);
  const data = validateSyncData(body?.data);
  if (!data) return json({ error: 'invalid_data' }, 400);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO user_data (user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
  )
    .bind(user.id, JSON.stringify(data), now)
    .run();
  return json({ ok: true, updatedAt: now });
}

async function handleGetData(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  const row = await env.DB.prepare('SELECT data, updated_at FROM user_data WHERE user_id = ?')
    .bind(user.id)
    .first();
  if (!row) return json({ ok: true, data: null, updatedAt: null });
  let data = null;
  try {
    data = JSON.parse(row.data);
  } catch {
    data = null;
  }
  return json({ ok: true, data, updatedAt: Number(row.updated_at) });
}

async function handleSubscribe(request, env) {
  const body = await readJson(request);
  const deviceId = cleanText(body.deviceId, 64);
  const subscription = body.subscription ?? {};
  const endpoint = String(subscription.endpoint ?? '');
  const p256dh = String(subscription.keys?.p256dh ?? '');
  const auth = String(subscription.keys?.auth ?? '');
  if (!deviceId || !endpoint.startsWith('https://') || !p256dh || !auth) {
    return json({ error: 'bad_request' }, 400);
  }
  await ensureSchema(env.DB);
  await env.DB.prepare(
    'INSERT INTO push_devices (id, endpoint, p256dh, auth, enabled, updated_at) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(id) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, enabled = 1, updated_at = excluded.updated_at',
  )
    .bind(deviceId, endpoint, p256dh, auth, Date.now())
    .run();
  return json({ ok: true });
}

async function handleSync(request, env) {
  const body = await readJson(request);
  const deviceId = cleanText(body.deviceId, 64);
  if (!deviceId) return json({ error: 'bad_request' }, 400);
  const existing = await env.DB.prepare('SELECT id FROM push_devices WHERE id = ?')
    .bind(deviceId)
    .first();
  if (!existing) return json({ error: 'unknown_device' }, 404);

  if (body.enabled === false) {
    await env.DB.batch([
      env.DB.prepare('UPDATE push_devices SET enabled = 0 WHERE id = ?').bind(deviceId),
      env.DB.prepare('DELETE FROM push_reminders WHERE device_id = ? AND sent = 0').bind(deviceId),
    ]);
    return json({ ok: true, count: 0 });
  }

  const list = Array.isArray(body.reminders) ? body.reminders.slice(0, MAX_REMINDERS) : [];
  const statements = [
    env.DB.prepare('DELETE FROM push_reminders WHERE device_id = ? AND sent = 0').bind(deviceId),
  ];
  for (const item of list) {
    const key = cleanText(item?.key, 120);
    const fireAt = Number(item?.fireAt);
    if (!key || !Number.isFinite(fireAt)) continue;
    statements.push(
      env.DB.prepare(
        'INSERT OR REPLACE INTO push_reminders (key, device_id, fire_at, title, body, sent) VALUES (?, ?, ?, ?, ?, 0)',
      ).bind(key, deviceId, Math.round(fireAt), cleanText(item?.title, 120), cleanText(item?.body, 200)),
    );
  }
  await env.DB.batch(statements);
  return json({ ok: true, count: statements.length - 1 });
}

async function handleTest(request, env) {
  const body = await readJson(request);
  const deviceId = cleanText(body.deviceId, 64);
  if (!deviceId) return json({ error: 'bad_request' }, 400);
  await ensureSchema(env.DB);
  const device = await env.DB.prepare(
    'SELECT id, endpoint, p256dh, auth, enabled FROM push_devices WHERE id = ?',
  )
    .bind(deviceId)
    .first();
  if (!device) return json({ error: 'unknown_device' }, 404);
  if (!device.enabled) return json({ error: 'disabled' }, 409);
  const result = await sendPush(
    { endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth },
    { title: 'اختبار: يومي', body: 'وصلك إشعار تجريبي من الخادم.', tag: 'yawmi-test', url: '/settings/' },
    env,
  );
  if (result === 'gone') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM push_reminders WHERE device_id = ?').bind(deviceId),
      env.DB.prepare('DELETE FROM push_devices WHERE id = ?').bind(deviceId),
    ]);
    return json({ error: 'gone' }, 410);
  }
  if (result !== 'sent') return json({ error: 'send_failed' }, 502);
  return json({ ok: true });
}

async function handleOff(request, env) {
  const body = await readJson(request);
  const deviceId = cleanText(body.deviceId, 64);
  if (!deviceId) return json({ error: 'bad_request' }, 400);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM push_reminders WHERE device_id = ?').bind(deviceId),
    env.DB.prepare('DELETE FROM push_devices WHERE id = ?').bind(deviceId),
  ]);
  return json({ ok: true });
}

async function handleTick(request, env, url) {
  const provided = url.searchParams.get('key') ?? request.headers.get('x-tick-key') ?? '';
  if (!env.TICK_KEY || provided !== env.TICK_KEY) return json({ error: 'forbidden' }, 403);
  await ensureSchema(env.DB);

  const now = Date.now();
  const due = await env.DB.prepare(
    'SELECT r.key AS key, r.title AS title, r.body AS body, d.id AS device_id, d.endpoint AS endpoint, d.p256dh AS p256dh, d.auth AS auth FROM push_reminders r JOIN push_devices d ON d.id = r.device_id WHERE r.sent = 0 AND r.fire_at <= ? AND d.enabled = 1 ORDER BY r.fire_at LIMIT 30',
  )
    .bind(now)
    .all();

  const rows = due.results ?? [];
  let sent = 0;
  for (const row of rows) {
    const result = await sendPush(
      { endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth },
      { title: row.title, body: row.body, tag: row.key, url: '/schedule/' },
      env,
    );
    if (result === 'gone') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM push_reminders WHERE device_id = ?').bind(row.device_id),
        env.DB.prepare('DELETE FROM push_devices WHERE id = ?').bind(row.device_id),
      ]);
      continue;
    }
    if (result === 'sent') {
      sent += 1;
      await env.DB.prepare('UPDATE push_reminders SET sent = 1 WHERE key = ?').bind(row.key).run();
    }
  }

  await env.DB.prepare('DELETE FROM push_reminders WHERE sent = 1 AND fire_at < ?')
    .bind(now - 3 * 24 * 60 * 60 * 1000)
    .run();

  return json({ ok: true, due: rows.length, sent });
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/account/')) {
      if (!['GET', 'POST', 'PUT'].includes(request.method)) {
        return json({ error: 'method_not_allowed' }, 405);
      }
      try {
        if (url.pathname === '/api/account/register') return await handleRegister(request, env);
        if (url.pathname === '/api/account/login') return await handleLogin(request, env);
        if (url.pathname === '/api/account/logout') return await handleLogout(request, env);
        if (url.pathname === '/api/account/delete') return await handleDeleteAccount(request, env);
        if (url.pathname === '/api/account/me') return await handleMe(request, env);
        if (url.pathname === '/api/account/data' && request.method === 'PUT') return await handleSyncData(request, env);
        if (url.pathname === '/api/account/data' && request.method === 'GET') return await handleGetData(request, env);
        return json({ error: 'not_found' }, 404);
      } catch {
        return json({ error: 'server_error' }, 500);
      }
    }
    if (!url.pathname.startsWith('/api/push/')) {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === '/api/push/key' && request.method === 'GET') {
      return json({ publicKey: VAPID_PUBLIC_KEY });
    }

    if (request.method !== 'POST' && url.pathname !== '/api/push/tick') {
      return json({ error: 'method_not_allowed' }, 405);
    }

    try {
      if (url.pathname === '/api/push/subscribe') return await handleSubscribe(request, env);
      if (url.pathname === '/api/push/sync') return await handleSync(request, env);
      if (url.pathname === '/api/push/test') return await handleTest(request, env);
      if (url.pathname === '/api/push/off') return await handleOff(request, env);
      if (url.pathname === '/api/push/tick') return await handleTick(request, env, url);
      return json({ error: 'not_found' }, 404);
    } catch {
      return json({ error: 'server_error' }, 500);
    }
  },
};

export default worker;
