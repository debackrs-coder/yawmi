'use client';

import { validateBackup } from './backup';
import type { BackupFile } from './types';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'error';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_email: 'أدخل بريدًا إلكترونيًا صحيحًا.',
  invalid_password: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.',
  email_taken: 'هذا البريد مسجل مسبقًا. سجّل الدخول بدلًا من ذلك.',
  invalid_credentials: 'البريد أو كلمة المرور غير صحيحة.',
  unauthorized: 'انتهت الجلسة. سجّل الدخول من جديد.',
  invalid_data: 'تعذرت مزامنة البيانات بسبب حجمها أو صيغتها.',
};

const LAST_SYNC_KEY = 'yawmi-last-sync-at';
const DIRTY_KEY = 'yawmi-dirty-at';

function readNumber(key: string): number {
  if (typeof localStorage === 'undefined') return 0;
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) ? value : 0;
}

function writeNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* التخزين محظور */
  }
}

export function lastSyncAt(): number {
  return readNumber(LAST_SYNC_KEY);
}

export function dirtyAt(): number {
  return readNumber(DIRTY_KEY);
}

export function markDirty(): void {
  writeNumber(DIRTY_KEY, Date.now());
}

export function markSynced(at: number): void {
  writeNumber(LAST_SYNC_KEY, at);
  writeNumber(DIRTY_KEY, 0);
}

export function clearSyncMarkers(): void {
  writeNumber(LAST_SYNC_KEY, 0);
  writeNumber(DIRTY_KEY, 0);
}

async function requestJson(path: string, init?: RequestInit): Promise<any> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'same-origin', ...init });
  } catch {
    throw new Error('لا اتصال بالشبكة. تحقق من الإنترنت ثم حاول مجددًا.');
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const code = typeof data.error === 'string' ? data.error : '';
    throw new Error(ERROR_MESSAGES[code] ?? 'حدث خطأ في الخادم. حاول لاحقًا.');
  }
  return data;
}

function authHeaders(): Record<string, string> {
  return { 'content-type': 'application/json' };
}

/** يعيد البريد إن كانت هناك جلسة صالحة، وإلا null. */
export async function fetchAccountEmail(): Promise<string | null> {
  try {
    const data = await requestJson('/api/account/me');
    return typeof data.email === 'string' ? data.email : null;
  } catch {
    return null;
  }
}

export async function registerAccount(email: string, password: string): Promise<string> {
  const data = await requestJson('/api/account/register', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ email, password }),
  });
  return String(data.email ?? email);
}

export async function loginAccount(email: string, password: string): Promise<string> {
  const data = await requestJson('/api/account/login', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ email, password }),
  });
  return String(data.email ?? email);
}

export async function logoutAccount(): Promise<void> {
  try {
    await requestJson('/api/account/logout', { method: 'POST' });
  } catch {
    /* حتى لو فشل الاتصال، نعتبر الجلسة المحلية منتهية */
  }
  clearSyncMarkers();
}

export async function deleteAccount(password: string): Promise<void> {
  await requestJson('/api/account/delete', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ password }),
  });
  clearSyncMarkers();
}

export interface RemoteData {
  data: BackupFile | null;
  updatedAt: number | null;
}

export async function fetchRemoteData(): Promise<RemoteData> {
  const result = await requestJson('/api/account/data');
  if (!result.data) return { data: null, updatedAt: null };
  const validated = validateBackup(result.data);
  if (!validated.ok || !validated.data) return { data: null, updatedAt: null };
  return {
    data: validated.data,
    updatedAt: typeof result.updatedAt === 'number' ? result.updatedAt : null,
  };
}

/** يرفع نسخة البيانات كاملة إلى حساب المستخدم. يعيد وقت الحفظ في الخادم. */
export async function pushData(backup: BackupFile): Promise<number> {
  const data = await requestJson('/api/account/data', {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ data: backup }),
  });
  markSynced(typeof data.updatedAt === 'number' ? data.updatedAt : Date.now());
  return typeof data.updatedAt === 'number' ? data.updatedAt : Date.now();
}

/** نسخة مناسبة للمزامنة: النغمة المخصصة كبيرة وتبقى على الجهاز فقط. */
export function backupForSync(backup: BackupFile): BackupFile {
  return {
    ...backup,
    settings: {
      ...backup.settings,
      customSound: null,
      sound: backup.settings.sound === 'custom' ? 'soft' : backup.settings.sound,
    },
  };
}
