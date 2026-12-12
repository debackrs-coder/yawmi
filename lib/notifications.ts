import type { AppSettings } from './types';
import type { Occurrence } from './schedule';
import { formatClockFromMinutes, toMinutes } from './time';

export interface DueNotification {
  key: string;
  title: string;
  body: string;
  tag: string;
}

function startClock(occ: Occurrence): string {
  return formatClockFromMinutes(toMinutes(occ.task.start) ?? 0);
}

function endClock(occ: Occurrence): string {
  return formatClockFromMinutes(toMinutes(occ.task.start)! + Math.round((occ.endMs - occ.startMs) / 60_000));
}

/**
 * يجمع التنبيهات المستحقة. يعتمد على مقارنة الوقت الفعلي بمواقيت المهمة،
 * لذا لا يفوت التنبيه عند إعادة فتح الصفحة (إن كان الموعد قريبًا).
 */
export function collectDueNotifications(
  occurrences: Occurrence[],
  now: number,
  settings: AppSettings,
  fired: Set<string>,
  toleranceMs = 20_000,
): DueNotification[] {
  if (!settings.notifications) return [];
  const out: DueNotification[] = [];
  const push = (key: string, title: string, body: string) => {
    if (fired.has(key)) return;
    fired.add(key);
    out.push({ key, title, body, tag: key });
  };

  for (const occ of occurrences) {
    if (occ.status !== 'scheduled') continue;
    const { task } = occ;
    const beforeMs = Math.max(0, task.notifyBefore) * 60_000;

    if (task.notify && beforeMs > 0) {
      const remindAt = occ.startMs - beforeMs;
      if (now >= remindAt && now < occ.startMs) {
        push(
          `${occ.key}:pre`,
          `بعد ${task.notifyBefore} دقيقة: ${task.title}`,
          `تبدأ ${startClock(occ)} — ${endClock(occ)}.`,
        );
      }
    }

    if (now >= occ.startMs && now < occ.startMs + toleranceMs) {
      push(
        `${occ.key}:start`,
        `بدأت: ${task.title}`,
        `من ${startClock(occ)} إلى ${endClock(occ)}.`,
      );
    }

    if (task.notify && task.type !== 'break') {
      const endRemind = occ.endMs - 5 * 60_000;
      if (now >= endRemind && now < occ.endMs) {
        push(
          `${occ.key}:end-soon`,
          `بعد 5 دقائق: نهاية ${task.title}`,
          `تنتهي ${endClock(occ)}.`,
        );
      }
    }

    if (now >= occ.endMs && now < occ.endMs + toleranceMs) {
      push(
        `${occ.key}:end`,
        `انتهت: ${task.title}`,
        `حان وقت المهمة التالية.`,
      );
    }

    if (task.type === 'break' && now >= occ.startMs - 5 * 60_000 && now < occ.startMs) {
      push(
        `${occ.key}:break-soon`,
        `استراحة قريبة`,
        `تبدأ ${startClock(occ)} — خذ نفسًا.`,
      );
    }
  }

  return out;
}

export interface ScheduledAlert {
  key: string;
  fireAt: number;
  title: string;
  body: string;
}

/**
 * يبني التنبيهات القادمة بين وقتين، لتُرسل إلى الخادم ويعمل التنبيه
 * والتطبيق مغلق. يستخدم نفس صياغة التنبيهات المباشرة.
 */
export function upcomingNotifications(
  occurrences: Occurrence[],
  settings: AppSettings,
  fromMs: number,
  toMs: number,
  leadMs = 30_000,
): ScheduledAlert[] {
  if (!settings.notifications) return [];
  const out: ScheduledAlert[] = [];
  const add = (key: string, fireAt: number, title: string, body: string) => {
    if (fireAt < fromMs + leadMs || fireAt > toMs) return;
    out.push({ key, fireAt, title, body });
  };

  for (const occ of occurrences) {
    if (occ.status !== 'scheduled') continue;
    const { task } = occ;
    const beforeMs = Math.max(0, task.notifyBefore) * 60_000;

    if (task.notify && beforeMs > 0) {
      add(
        `${occ.key}:pre`,
        occ.startMs - beforeMs,
        `بعد ${task.notifyBefore} دقيقة: ${task.title}`,
        `تبدأ ${startClock(occ)} — ${endClock(occ)}.`,
      );
    }

    add(`${occ.key}:start`, occ.startMs, `بدأت: ${task.title}`, `من ${startClock(occ)} إلى ${endClock(occ)}.`);

    if (task.notify && task.type !== 'break') {
      add(
        `${occ.key}:end-soon`,
        occ.endMs - 5 * 60_000,
        `بعد 5 دقائق: نهاية ${task.title}`,
        `تنتهي ${endClock(occ)}.`,
      );
    }

    add(`${occ.key}:end`, occ.endMs, `انتهت: ${task.title}`, 'حان وقت المهمة التالية.');

    if (task.type === 'break') {
      add(
        `${occ.key}:break-soon`,
        occ.startMs - 5 * 60_000,
        'استراحة قريبة',
        `تبدأ ${startClock(occ)} — خذ نفسًا.`,
      );
    }
  }

  return out.sort((a, b) => a.fireAt - b.fireAt);
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export async function showNotification(
  title: string,
  options: NotificationOptions & { vibrate?: number[] },
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, { icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', ...options });
        return true;
      }
    }
    new Notification(title, { icon: '/icons/icon-192.png', ...options });
    return true;
  } catch {
    return false;
  }
}
