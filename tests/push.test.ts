import { describe, expect, it } from 'vitest';
import { upcomingNotifications } from '../lib/notifications';
import type { AppSettings, Task } from '../lib/types';
import type { Occurrence } from '../lib/schedule';

const SETTINGS: AppSettings = {
  theme: 'dark',
  sound: 'soft',
  vibration: true,
  notifications: true,
  defaultNotifyBefore: 10,
  sleepGoalHours: 8,
};

function task(patch: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'مراجعة',
    type: 'study',
    days: [0, 1, 2, 3, 4, 5, 6],
    start: '09:00',
    end: '10:00',
    color: 'indigo',
    icon: 'book',
    notify: true,
    notifyBefore: 10,
    createdAt: 0,
    updatedAt: 0,
    ...patch,
  };
}

function occurrence(overrides: Partial<Occurrence> = {}): Occurrence {
  const base = new Date('2026-12-12T00:00:00').getTime();
  const startMs = base + 9 * 60 * 60_000;
  return {
    key: '2026-12-12#t1',
    taskId: 't1',
    task: task(),
    anchorDate: '2026-12-12',
    startMs,
    endMs: startMs + 60 * 60_000,
    status: 'scheduled',
    postponeMinutes: 0,
    extendMs: 0,
    ...overrides,
  };
}

describe('upcomingNotifications', () => {
  it('يعيد أوقات التنبيه الصحيحة قبل البدء والبداية والنهاية', () => {
    const occ = occurrence();
    const from = occ.startMs - 6 * 60 * 60_000;
    const to = occ.startMs + 6 * 60 * 60_000;
    const items = upcomingNotifications([occ], SETTINGS, from, to);
    const keys = items.map((item) => item.key);
    expect(keys).toContain('2026-12-12#t1:pre');
    expect(keys).toContain('2026-12-12#t1:start');
    expect(keys).toContain('2026-12-12#t1:end');

    const pre = items.find((item) => item.key.endsWith(':pre'));
    expect(pre?.fireAt).toBe(occ.startMs - 10 * 60_000);
    const start = items.find((item) => item.key.endsWith(':start'));
    expect(start?.fireAt).toBe(occ.startMs);
  });

  it('يتجاهل التنبيهات الماضية والمهام المنتهية', () => {
    const occ = occurrence();
    const future = occurrence({ key: '2026-12-13#t1', startMs: occ.startMs + 24 * 60 * 60_000 });
    future.endMs = future.startMs + 60 * 60_000;
    const done = occurrence({ key: '2026-12-14#t1', status: 'completed', startMs: occ.startMs + 48 * 60 * 60_000 });
    done.endMs = done.startMs + 60 * 60_000;

    const from = occ.endMs + 60_000;
    const items = upcomingNotifications([occ, future, done], SETTINGS, from, from + 3 * 24 * 60 * 60_000);
    expect(items.every((item) => item.fireAt >= from)).toBe(true);
    expect(items.some((item) => item.key.startsWith('2026-12-12'))).toBe(false);
    expect(items.some((item) => item.key.startsWith('2026-12-14'))).toBe(false);
    expect(items.some((item) => item.key.startsWith('2026-12-13'))).toBe(true);
  });

  it('لا يرسل شيئًا عندما تكون التنبيهات مغلقة', () => {
    const occ = occurrence();
    const items = upcomingNotifications(
      [occ],
      { ...SETTINGS, notifications: false },
      occ.startMs - 60 * 60_000,
      occ.endMs + 60 * 60_000,
    );
    expect(items).toHaveLength(0);
  });
});
