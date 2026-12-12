import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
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

function makeEnv() {
  return {
    DB: makeDb(),
    ASSETS: { fetch: async () => new Response('asset', { status: 200 }) },
    VAPID_PRIVATE_JWK: '{}',
    TICK_KEY: 'test-key',
  };
}

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`https://yawmi.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function cookieOf(response: Response): string {
  return response.headers.get('set-cookie')?.split(';')[0] ?? '';
}

const sampleData = {
  app: 'yawmi',
  version: 1,
  exportedAt: '2026-01-01T00:00:00.000Z',
  tasks: [
    {
      id: 't1',
      title: 'مهمة',
      type: 'study',
      days: [1],
      start: '08:00',
      end: '09:00',
      color: '#22d3ee',
      icon: 'book',
      notify: true,
      notifyBefore: 10,
      createdAt: 1,
      updatedAt: 1,
    },
  ],
  settings: {
    theme: 'dark',
    sound: 'soft',
    vibration: true,
    notifications: true,
    defaultNotifyBefore: 10,
    sleepGoalHours: 8,
  },
  overrides: [
    {
      key: '2026-01-05#t1',
      taskId: 't1',
      date: '2026-01-05',
      status: 'completed',
      at: 123,
      title: 'مهمة',
      type: 'study',
      minutes: 60,
    },
  ],
};

describe('حساب الإيميل والمزامنة', () => {
  it('يُنشئ حسابًا ويعيد الجلسة، ثم يرفع البيانات ويقرأها', async () => {
    const worker = await loadWorker();
    const env = makeEnv();

    const register = await worker.fetch(
      post('/api/account/register', { email: 'User@Example.com', password: 'secret-password' }),
      env,
    );
    expect(register.status).toBe(201);
    expect(await register.json()).toEqual({ ok: true, email: 'user@example.com' });
    const cookie = cookieOf(register);
    expect(cookie).toMatch(/^yawmi_session=/);

    const duplicate = await worker.fetch(
      post('/api/account/register', { email: 'user@example.com', password: 'secret-password' }),
      env,
    );
    expect(duplicate.status).toBe(409);

    const put = await worker.fetch(
      new Request('https://yawmi.test/api/account/data', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ data: sampleData }),
      }),
      env,
    );
    expect(put.status).toBe(200);
    const putBody = (await put.json()) as { ok: boolean; updatedAt: number };
    expect(putBody.ok).toBe(true);
    expect(typeof putBody.updatedAt).toBe('number');

    const get = await worker.fetch(
      new Request('https://yawmi.test/api/account/data', { headers: { cookie } }),
      env,
    );
    expect(get.status).toBe(200);
    const getBody = (await get.json()) as { ok: boolean; data: any; updatedAt: number };
    expect(getBody.ok).toBe(true);
    expect(getBody.data.tasks[0].id).toBe('t1');
    expect(getBody.updatedAt).toBe(putBody.updatedAt);

    const me = await worker.fetch(
      new Request('https://yawmi.test/api/account/me', { headers: { cookie } }),
      env,
    );
    expect(await me.json()).toEqual({ ok: true, email: 'user@example.com' });
  });

  it('يسجل الدخول بكلمة المرور الصحيحة ويرفض الخاطئة', async () => {
    const worker = await loadWorker();
    const env = makeEnv();

    await worker.fetch(
      post('/api/account/register', { email: 'a@b.com', password: 'correct-horse' }),
      env,
    );

    const wrong = await worker.fetch(
      post('/api/account/login', { email: 'a@b.com', password: 'wrong-password' }),
      env,
    );
    expect(wrong.status).toBe(401);

    const right = await worker.fetch(
      post('/api/account/login', { email: 'a@b.com', password: 'correct-horse' }),
      env,
    );
    expect(right.status).toBe(200);
    expect(await right.json()).toEqual({ ok: true, email: 'a@b.com' });
  });

  it('يرفض بيانات غير صالحة وطلبات بلا جلسة', async () => {
    const worker = await loadWorker();
    const env = makeEnv();

    const badEmail = await worker.fetch(
      post('/api/account/register', { email: 'not-an-email', password: 'secret-password' }),
      env,
    );
    expect(badEmail.status).toBe(400);

    const shortPassword = await worker.fetch(
      post('/api/account/register', { email: 'a@b.com', password: 'short' }),
      env,
    );
    expect(shortPassword.status).toBe(400);

    const noSession = await worker.fetch(new Request('https://yawmi.test/api/account/data'), env);
    expect(noSession.status).toBe(401);

    const register = await worker.fetch(
      post('/api/account/register', { email: 'a@b.com', password: 'secret-password' }),
      env,
    );
    const cookie = cookieOf(register);
    const invalid = await worker.fetch(
      new Request('https://yawmi.test/api/account/data', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ data: { app: 'other' } }),
      }),
      env,
    );
    expect(invalid.status).toBe(400);

    const logout = await worker.fetch(
      post('/api/account/logout', {}, { cookie }),
      env,
    );
    expect(logout.status).toBe(200);
    const afterLogout = await worker.fetch(
      new Request('https://yawmi.test/api/account/me', { headers: { cookie } }),
      env,
    );
    expect(afterLogout.status).toBe(401);
  });

  it('يحذف الحساب والبيانات والجلسات بعد تأكيد كلمة المرور', async () => {
    const worker = await loadWorker();
    const env = makeEnv();
    const register = await worker.fetch(
      post('/api/account/register', { email: 'gone@example.com', password: 'delete-me-now' }),
      env,
    );
    const cookie = cookieOf(register);
    const secondLogin = await worker.fetch(
      post('/api/account/login', { email: 'gone@example.com', password: 'delete-me-now' }),
      env,
    );
    const otherCookie = cookieOf(secondLogin);
    await worker.fetch(
      new Request('https://yawmi.test/api/account/data', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ data: sampleData }),
      }),
      env,
    );

    const wrongPassword = await worker.fetch(post('/api/account/delete', { password: 'wrong-password' }, { cookie }), env);
    expect(wrongPassword.status).toBe(401);
    const stillThere = await worker.fetch(new Request('https://yawmi.test/api/account/me', { headers: { cookie } }), env);
    expect(stillThere.status).toBe(200);

    const removed = await worker.fetch(post('/api/account/delete', { password: 'delete-me-now' }, { cookie }), env);
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ ok: true });
    expect(removed.headers.get('set-cookie')).toContain('yawmi_session=;');

    for (const sessionCookie of [cookie, otherCookie]) {
      const me = await worker.fetch(new Request('https://yawmi.test/api/account/me', { headers: { cookie: sessionCookie } }), env);
      expect(me.status).toBe(401);
      const data = await worker.fetch(new Request('https://yawmi.test/api/account/data', { headers: { cookie: sessionCookie } }), env);
      expect(data.status).toBe(401);
    }
    const loginAgain = await worker.fetch(
      post('/api/account/login', { email: 'gone@example.com', password: 'delete-me-now' }),
      env,
    );
    expect(loginAgain.status).toBe(401);
    const userRow = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind('gone@example.com').first();
    expect(userRow).toBeNull();
  });

  it('لا تخزن كلمة المرور بصورتها الصريحة', async () => {
    const worker = await loadWorker();
    const env = makeEnv();
    await worker.fetch(
      post('/api/account/register', { email: 'a@b.com', password: 'very-secret-123' }),
      env,
    );
    const row = env.DB.prepare('SELECT password_hash, salt FROM users WHERE email = ?')
      .bind('a@b.com');
    const found = await row.first();
    expect(found.password_hash).not.toContain('very-secret-123');
    expect(found.salt).toBeTruthy();
    expect(crypto.randomBytes(1)).toBeTruthy();
  });
});
