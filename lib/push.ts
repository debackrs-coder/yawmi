'use client';

import type { ScheduledAlert } from './notifications';

/** المفتاح العام لإشعارات الخادم. المفتاح الخاص محفوظ في الخادم فقط. */
export const VAPID_PUBLIC_KEY =
  'BFfDpWUfjd4JRtKDZyJcouaAM5yIV_gXENowHHzT4RgXjxwtkSZvjwrC5X0CgcOLo4RG2K38ZoAyec18vYjHjK0';

/** نرسل تنبيهات الأسبوع القادم حتى يستمر التنبيه إن لم يُفتح التطبيق. */
export const PUSH_HORIZON_MS = 7 * 24 * 60 * 60 * 1000;
/** لا نرسل تنبيهًا يقع خلال الثواني القريبة، لتجنب التكرار. */
export const PUSH_LEAD_MS = 60_000;

const DEVICE_KEY = 'yawmi-push-device';
const ENABLED_KEY = 'yawmi-push-enabled';

export type PushState = 'unsupported' | 'denied' | 'off' | 'on';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function pushEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(ENABLED_KEY) === '1';
}

function setEnabledFlag(value: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, value ? '1' : '0');
  } catch {
    /* التخزين محظور */
  }
}

export function pushDeviceId(): string {
  if (typeof localStorage === 'undefined') return '';
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      localStorage.setItem(DEVICE_KEY, id);
    } catch {
      /* التخزين محظور */
    }
  }
  return id;
}

function decodeKey(base64url: string): ArrayBuffer {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}

async function activeRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    await navigator.serviceWorker.register('/sw.js');
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await activeRegistration();
  if (!registration) return null;
  try {
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function pushState(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (!pushEnabled()) return 'off';
  const subscription = await currentSubscription();
  return subscription ? 'on' : 'off';
}

export async function enablePush(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  const permission =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';

  const registration = await activeRegistration();
  if (!registration) return 'unsupported';

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(VAPID_PUBLIC_KEY),
      });
    } catch {
      return 'off';
    }
  }

  const payload = JSON.stringify({ deviceId: pushDeviceId(), subscription: subscription.toJSON() });
  try {
    const response = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
    });
    if (!response.ok) {
      setEnabledFlag(false);
      return 'off';
    }
  } catch {
    setEnabledFlag(false);
    return 'off';
  }

  setEnabledFlag(true);
  return 'on';
}

export async function disablePush(): Promise<void> {
  setEnabledFlag(false);
  const deviceId = pushDeviceId();
  try {
    await fetch('/api/push/off', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId }),
    });
  } catch {
    /* بلا اتصال: سيبقى الاشتراك حتى يعود */
  }
  const subscription = await currentSubscription();
  try {
    await subscription?.unsubscribe();
  } catch {
    /* تجاهل */
  }
}

/** يطلب من الخادم إرسال إشعار تجريبي فورًا إلى this device. */
export async function sendTestPush(): Promise<{ ok: boolean; message: string }> {
  if (!isPushSupported()) return { ok: false, message: 'غير مدعوم في هذا المتصفح.' };
  if (!pushEnabled()) return { ok: false, message: 'شغّل إشعارات الخادم أولًا.' };
  const deviceId = pushDeviceId();
  try {
    const response = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId }),
    });
    const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (response.ok && data.ok) return { ok: true, message: 'أُرسل إشعار تجريبي. تحقق من هاتفك.' };
    if (data.error === 'unknown_device') return { ok: false, message: 'الجهاز غير مسجل. شغّل إشعارات الخادم أولًا.' };
    if (data.error === 'disabled') return { ok: false, message: 'الإشعارات موقوفة لهذا الجهاز.' };
    if (data.error === 'gone') return { ok: false, message: 'انتهى الاشتراك. أعد تشغيل إشعارات الخادم.' };
    return { ok: false, message: 'تعذر إرسال الإشعار. حاول لاحقًا.' };
  } catch {
    return { ok: false, message: 'لا اتصال بالشبكة.' };
  }
}

/** يرسل التنبيهات القادمة إلى الخادم. يفشل بهدوء عند انقطاع الشبكة. */
export async function syncReminders(items: ScheduledAlert[]): Promise<boolean> {
  if (!isPushSupported() || !pushEnabled()) return false;
  const subscription = await currentSubscription();
  if (!subscription) return false;
  try {
    const response = await fetch('/api/push/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        deviceId: pushDeviceId(),
        reminders: items.map((item) => ({
          key: item.key,
          fireAt: item.fireAt,
          title: item.title,
          body: item.body,
        })),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
