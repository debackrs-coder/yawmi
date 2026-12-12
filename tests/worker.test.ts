import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
// node:sqlite متاح في Node 22+، ونستخدمه كقاعدة D1 محلية في الاختبار.
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => any };

type WorkerModule = { default: { fetch: (request: Request, env: any) => Promise<Response> } };

async function loadWorker(): Promise<WorkerModule['default']> {
  vi.resetModules();
  const mod = (await import('../deploy/worker.js')) as unknown as WorkerModule;
  return mod.default;
}

function makeDb() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql: string) => {
    let args: any[] = [];
    const api = {
      bind(...values: any[]) {
        args = values;
        return api;
      },
      async all() {
        return { results: db.prepare(sql).all(...args) };
      },
      async first() {
        return db.prepare(sql).get(...args) ?? null;
      },
      async run() {
        db.prepare(sql).run(...args);
        return { success: true };
      },
    };
    return api;
  };
  return {
    prepare,
    async batch(list: any[]) {
      for (const item of list) await item.run();
      return [];
    },
  };
}

function b64url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hmac(key: Buffer, data: Buffer): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function makeEnv() {
  return {
    DB: makeDb(),
    ASSETS: { fetch: async () => new Response('asset', { status: 200 }) },
    VAPID_PRIVATE_JWK: JSON.stringify(vapidJwk()),
    TICK_KEY: 'test-key',
  };
}

let cachedJwk: Record<string, string> | null = null;
function vapidJwk(): Record<string, string> {
  if (cachedJwk) return cachedJwk;
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  cachedJwk = privateKey.export({ format: 'jwk' }) as unknown as Record<string, string>;
  return cachedJwk;
}

function post(path: string, body: unknown): Request {
  return new Request(`https://yawmi.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('push worker', () => {
  it('يحمّل الملفات الثابتة من ASSETS', async () => {
    const worker = await loadWorker();
    const response = await worker.fetch(new Request('https://yawmi.test/settings/'), makeEnv());
    expect(await response.text()).toBe('asset');
  });

  it('يرفض المؤقّت بدون مفتاح', async () => {
    const worker = await loadWorker();
    const response = await worker.fetch(new Request('https://yawmi.test/api/push/tick'), makeEnv());
    expect(response.status).toBe(403);
  });

  it('يحفظ الاشتراك والتنبيه، ثم يرسل إشعارًا مشفرًا صحيحًا', async () => {
    const worker = await loadWorker();
    const env = makeEnv();

    const device = crypto.createECDH('prime256v1');
    device.generateKeys();
    const uaPublic = device.getPublicKey();
    const authSecret = crypto.randomBytes(16);

    const subscribe = await worker.fetch(
      post('/api/push/subscribe', {
        deviceId: 'device-1',
        subscription: {
          endpoint: 'https://push.example/abc',
          keys: { p256dh: b64url(uaPublic), auth: b64url(authSecret) },
        },
      }),
      env,
    );
    expect(subscribe.status).toBe(200);

    const fireAt = Date.now() - 5_000;
    const sync = await worker.fetch(
      post('/api/push/sync', {
        deviceId: 'device-1',
        reminders: [{ key: 'k1', fireAt, title: 'اختبار', body: 'جسم التنبيه' }],
      }),
      env,
    );
    expect(await sync.json()).toEqual({ ok: true, count: 1 });

    let captured: { url: string; init: RequestInit } | null = null;
    globalThis.fetch = (async (input: any, init: any) => {
      captured = { url: String(input), init };
      return new Response('', { status: 201 });
    }) as typeof fetch;

    const tick = await worker.fetch(new Request('https://yawmi.test/api/push/tick?key=test-key'), env);
    expect(await tick.json()).toEqual({ ok: true, due: 1, sent: 1 });
    expect(captured).not.toBeNull();
    const { url, init } = captured!;
    expect(url).toBe('https://push.example/abc');
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(String(headers.Authorization)).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);

    // فك تشفير الحمولة كما يفعل المتصفح، للتحقق من صحة RFC 8291.
    const body = init.body as Uint8Array;
    const salt = Buffer.from(body.slice(0, 16));
    const idLength = body[20];
    const asPublic = Buffer.from(body.slice(21, 21 + idLength));
    const cipher = Buffer.from(body.slice(21 + idLength));
    const shared = device.computeSecret(asPublic);

    const prkKey = hmac(authSecret, shared);
    const ikm = hmac(
      prkKey,
      Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]),
    );
    const prk = hmac(salt, ikm);
    const cek = hmac(
      prk,
      Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])]),
    ).subarray(0, 16);
    const nonce = hmac(
      prk,
      Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])]),
    ).subarray(0, 12);

    const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
    decipher.setAuthTag(cipher.subarray(cipher.length - 16));
    const plain = Buffer.concat([
      decipher.update(cipher.subarray(0, cipher.length - 16)),
      decipher.final(),
    ]);
    let end = plain.length;
    while (end > 0 && plain[end - 1] === 0) end -= 1;
    expect(plain[end - 1]).toBe(2);
    const message = JSON.parse(plain.subarray(0, end - 1).toString('utf8'));
    expect(message.title).toBe('اختبار');
    expect(message.body).toBe('جسم التنبيه');

    // لا يُرسل التنبيه نفسه مرتين.
    let sentAgain = 0;
    globalThis.fetch = (async () => {
      sentAgain += 1;
      return new Response('', { status: 201 });
    }) as typeof fetch;
    const second = await worker.fetch(new Request('https://yawmi.test/api/push/tick?key=test-key'), env);
    expect(await second.json()).toEqual({ ok: true, due: 0, sent: 0 });
    expect(sentAgain).toBe(0);
  });

  it('يحذف الجهاز عندما يرفضه خادم الإشعارات', async () => {
    const worker = await loadWorker();
    const env = makeEnv();
    const device = crypto.createECDH('prime256v1');
    device.generateKeys();

    await worker.fetch(
      post('/api/push/subscribe', {
        deviceId: 'device-2',
        subscription: {
          endpoint: 'https://push.example/gone',
          keys: {
            p256dh: b64url(device.getPublicKey()),
            auth: b64url(crypto.randomBytes(16)),
          },
        },
      }),
      env,
    );
    await worker.fetch(
      post('/api/push/sync', {
        deviceId: 'device-2',
        reminders: [{ key: 'k2', fireAt: Date.now() - 1_000, title: 'قديم', body: '' }],
      }),
      env,
    );

    globalThis.fetch = (async () => new Response('', { status: 410 })) as typeof fetch;
    const tick = await worker.fetch(new Request('https://yawmi.test/api/push/tick?key=test-key'), env);
    expect(await tick.json()).toEqual({ ok: true, due: 1, sent: 0 });

    const after = await worker.fetch(
      post('/api/push/sync', { deviceId: 'device-2', reminders: [] }),
      env,
    );
    expect(after.status).toBe(404);
  });

  it('يرسل إشعارًا تجريبيًا بنجاح', async () => {
    const worker = await loadWorker();
    const env = makeEnv();
    const device = crypto.createECDH('prime256v1');
    device.generateKeys();

    await worker.fetch(
      post('/api/push/subscribe', {
        deviceId: 'device-test',
        subscription: {
          endpoint: 'https://push.example/test',
          keys: { p256dh: b64url(device.getPublicKey()), auth: b64url(crypto.randomBytes(16)) },
        },
      }),
      env,
    );

    let captured: { url: string } | null = null;
    globalThis.fetch = (async (input: any) => {
      captured = { url: String(input) };
      return new Response('', { status: 201 });
    }) as typeof fetch;

    const response = await worker.fetch(post('/api/push/test', { deviceId: 'device-test' }), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(captured?.url).toBe('https://push.example/test');
  });

  it('يرفض الإشعار التجريبي لجهاز غير مسجل', async () => {
    const worker = await loadWorker();
    const env = makeEnv();
    const response = await worker.fetch(post('/api/push/test', { deviceId: 'missing' }), env);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'unknown_device' });
  });

  it('يرفض الإشعار التجريبي عندما تكون الإشعارات موقوفة', async () => {
    const worker = await loadWorker();
    const env = makeEnv();
    const device = crypto.createECDH('prime256v1');
    device.generateKeys();

    await worker.fetch(
      post('/api/push/subscribe', {
        deviceId: 'device-disabled',
        subscription: {
          endpoint: 'https://push.example/disabled',
          keys: { p256dh: b64url(device.getPublicKey()), auth: b64url(crypto.randomBytes(16)) },
        },
      }),
      env,
    );
    await worker.fetch(post('/api/push/sync', { deviceId: 'device-disabled', enabled: false }), env);

    const response = await worker.fetch(post('/api/push/test', { deviceId: 'device-disabled' }), env);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'disabled' });
  });

  it('يحذف الجهاز عندما يرفض خادم الإشعارات الإشعار التجريبي', async () => {
    const worker = await loadWorker();
    const env = makeEnv();
    const device = crypto.createECDH('prime256v1');
    device.generateKeys();

    await worker.fetch(
      post('/api/push/subscribe', {
        deviceId: 'device-gone',
        subscription: {
          endpoint: 'https://push.example/gone-test',
          keys: { p256dh: b64url(device.getPublicKey()), auth: b64url(crypto.randomBytes(16)) },
        },
      }),
      env,
    );

    globalThis.fetch = (async () => new Response('', { status: 410 })) as typeof fetch;
    const response = await worker.fetch(post('/api/push/test', { deviceId: 'device-gone' }), env);
    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({ error: 'gone' });

    const after = await worker.fetch(post('/api/push/sync', { deviceId: 'device-gone', reminders: [] }), env);
    expect(after.status).toBe(404);
  });
});
