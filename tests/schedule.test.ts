import { describe, expect, it } from 'vitest';
import {
  buildOccurrences,
  computeSnapshot,
  copyDayTasks,
  occurrenceKey,
  taskDurationMinutes,
} from '@/lib/schedule';
import { buildDefaultTasks, findOverlaps } from '@/lib/defaultData';
import type { Task, TaskOverride } from '@/lib/types';
import { DAY_MS, dateKey, toMinutes } from '@/lib/time';

const SAT = 6;
const SUN = 0;

function makeTask(partial: Partial<Task>): Task {
  return {
    id: partial.id ?? 'task',
    title: partial.title ?? 'مهمة',
    description: partial.description,
    type: partial.type ?? 'study',
    days: partial.days ?? [SAT],
    start: partial.start ?? '09:00',
    end: partial.end ?? '10:00',
    color: partial.color ?? '#22d3ee',
    icon: partial.icon ?? 'book',
    notify: partial.notify ?? true,
    notifyBefore: partial.notifyBefore ?? 10,
    fixed: partial.fixed,
    createdAt: partial.createdAt ?? 0,
    updatedAt: partial.updatedAt ?? 0,
  };
}

// 3 يناير 2026 = السبت
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 0, 3 + day, hour, minute, 0, 0).getTime();

const study = makeTask({ id: 'study', title: 'مذاكرة', start: '09:00', end: '10:00' });
const rest = makeTask({
  id: 'rest',
  title: 'راحة',
  type: 'break',
  start: '10:00',
  end: '10:15',
});
const nextStudy = makeTask({
  id: 'study2',
  title: 'مذاكرة ثانية',
  start: '10:30',
  end: '11:30',
});
const tasks = [study, rest, nextStudy];

function override(partial: Partial<TaskOverride> & { key: string; taskId: string }): TaskOverride {
  return {
    key: partial.key,
    taskId: partial.taskId,
    date: partial.date ?? '2026-01-03',
    status: partial.status,
    at: partial.at,
    postponeMinutes: partial.postponeMinutes,
    extendMs: partial.extendMs,
    title: partial.title ?? 'مهمة',
    type: partial.type ?? 'study',
    minutes: partial.minutes ?? 60,
  };
}

describe('محرك الجدول', () => {
  it('يحدد المهمة الحالية والوقت المتبقي والتقدم', () => {
    const snap = computeSnapshot({ tasks, now: at(0, 9, 30) });
    expect(snap.current?.taskId).toBe('study');
    expect(snap.remainingMs).toBe(30 * 60_000);
    expect(snap.progress).toBeCloseTo(0.5, 5);
    expect(snap.isPaused).toBe(false);
  });

  it('يحدد المهمة التالية والاستراحة القادمة والوقت الحر', () => {
    const snap = computeSnapshot({ tasks, now: at(0, 9, 30) });
    expect(snap.next?.taskId).toBe('study2');
    expect(snap.nextBreak?.taskId).toBe('rest');
    expect(snap.freeUntilNextMs).toBe(30 * 60_000);
  });

  it('يعرض الوقت المتبقي للمهمة التالية عند عدم وجود مهمة حالية', () => {
    const snap = computeSnapshot({ tasks, now: at(0, 10, 20) });
    expect(snap.current).toBeNull();
    expect(snap.next?.taskId).toBe('study2');
    expect(snap.next!.startMs - at(0, 10, 20)).toBe(10 * 60_000);
  });

  it('يتعامل مع حدود البداية والنهاية بدقة', () => {
    const atStart = computeSnapshot({ tasks, now: at(0, 9, 0) });
    expect(atStart.current?.taskId).toBe('study');
    const atEnd = computeSnapshot({ tasks, now: at(0, 10, 0) });
    expect(atEnd.current?.taskId).toBe('rest');
    const afterAll = computeSnapshot({ tasks, now: at(0, 12, 0) });
    expect(afterAll.current).toBeNull();
    expect(afterAll.next).toBeNull();
  });

  it('يستبعد المهام المكتملة والمتخطاة من الحالية والتالية', () => {
    const completed = [
      override({ key: occurrenceKey('2026-01-03', 'study'), taskId: 'study', status: 'completed', at: at(0, 9, 10), minutes: 10 }),
    ];
    const snap = computeSnapshot({ tasks, now: at(0, 9, 30), overrides: completed });
    expect(snap.current).toBeNull();
    expect(snap.next?.taskId).toBe('study2');
    expect(snap.dayProgress.done).toBe(1);

    const skipped = [
      override({ key: occurrenceKey('2026-01-03', 'rest'), taskId: 'rest', status: 'skipped', at: at(0, 9, 40), minutes: 15, type: 'break' }),
    ];
    const snap2 = computeSnapshot({ tasks, now: at(0, 10, 5), overrides: skipped });
    expect(snap2.current).toBeNull();
    expect(snap2.next?.taskId).toBe('study2');
    expect(snap2.nextBreak).toBeNull();
  });

  it('يطبق التأجيل على البداية والنهاية', () => {
    const postponed = [
      override({ key: occurrenceKey('2026-01-03', 'study'), taskId: 'study', postponeMinutes: 15 }),
    ];
    const before = computeSnapshot({ tasks, now: at(0, 9, 10), overrides: postponed });
    expect(before.current).toBeNull();
    const after = computeSnapshot({ tasks, now: at(0, 9, 20), overrides: postponed });
    expect(after.current?.taskId).toBe('study');
    expect(after.remainingMs).toBe(55 * 60_000);
  });

  it('يمدد النهاية عند الإيقاف المؤقت والاستئناف', () => {
    const extended = [
      override({
        key: occurrenceKey('2026-01-03', 'study'),
        taskId: 'study',
        extendMs: 10 * 60_000,
      }),
    ];
    const snap = computeSnapshot({ tasks, now: at(0, 10, 5), overrides: extended });
    expect(snap.current?.taskId).toBe('study');
    expect(snap.remainingMs).toBe(5 * 60_000);
  });

  it('يجمد العداد أثناء الإيقاف المؤقت', () => {
    const pausedAt = at(0, 9, 20);
    const snap = computeSnapshot({
      tasks,
      now: at(0, 9, 50),
      pause: { key: occurrenceKey('2026-01-03', 'study'), pausedAt },
    });
    expect(snap.isPaused).toBe(true);
    expect(snap.current?.taskId).toBe('study');
    expect(snap.remainingMs).toBe(40 * 60_000);
  });

  it('يتعامل مع المهام التي تعبر منتصف الليل', () => {
    const sleep = makeTask({
      id: 'sleep',
      title: 'نوم',
      type: 'break',
      start: '22:30',
      end: '06:30',
    });
    const snap = computeSnapshot({ tasks: [sleep], now: at(1, 1, 0) });
    expect(snap.current?.taskId).toBe('sleep');
    expect(snap.current?.anchorDate).toBe('2026-01-03');
    expect(snap.remainingMs).toBe(5.5 * 60 * 60_000);
  });

  it('يعرض المهمة التي تعبر منتصف الليل في جدول اليوم التالي', () => {
    const night = makeTask({
      id: 'night',
      title: 'مذاكرة ليلية',
      start: '22:00',
      end: '02:00',
    });
    const snap = computeSnapshot({ tasks: [night], now: at(1, 1, 0) });
    expect(snap.todayOccurrences.map((o) => o.taskId)).toEqual(['night']);
    expect(snap.dayProgress.total).toBe(1);
    expect(snap.dayProgress.done).toBe(0);

    const completed = [
      override({
        key: occurrenceKey('2026-01-03', 'night'),
        taskId: 'night',
        status: 'completed',
        at: at(1, 0, 30),
        minutes: 240,
      }),
    ];
    const done = computeSnapshot({ tasks: [night], now: at(1, 1, 0), overrides: completed });
    expect(done.todayOccurrences[0]?.status).toBe('completed');
    expect(done.dayProgress.done).toBe(1);
  });

  it('يعد المهمة العابرة لمنتصف الليل مرة واحدة في يوم انتهائها', () => {
    const night = makeTask({
      id: 'night',
      title: 'مذاكرة ليلية',
      start: '22:00',
      end: '02:00',
    });
    // أثناء الليل: تظهر في القائمة لكن لا تُعد في يوم السبت لأنها تنتهي الأحد
    const during = computeSnapshot({ tasks: [night], now: at(0, 23, 0) });
    expect(during.todayOccurrences).toHaveLength(1);
    expect(during.dayProgress.total).toBe(0);

    const completed = [
      override({
        key: occurrenceKey('2026-01-03', 'night'),
        taskId: 'night',
        status: 'completed',
        at: at(1, 0, 30),
        minutes: 240,
      }),
    ];
    const morning = computeSnapshot({ tasks: [night], now: at(1, 1, 0), overrides: completed });
    expect(morning.dayProgress).toEqual({ done: 1, total: 1, percent: 100 });
    expect(morning.todayOccurrences[0]?.status).toBe('completed');
  });

  it('يكرر المهمة أسبوعيًا', () => {
    const single = [makeTask({ id: 'weekly', days: [SAT] })];
    const occurrences = buildOccurrences(
      single,
      at(0, 0),
      at(0, 0) + 14 * DAY_MS,
    );
    expect(occurrences).toHaveLength(2);
    expect(occurrences[0].anchorDate).toBe('2026-01-03');
    expect(occurrences[1].anchorDate).toBe('2026-01-10');
  });

  it('يحسب المدة بشكل صحيح بما فيها عبور منتصف الليل', () => {
    expect(taskDurationMinutes({ start: '09:00', end: '10:30' })).toBe(90);
    expect(taskDurationMinutes({ start: '22:30', end: '06:30' })).toBe(480);
    expect(taskDurationMinutes({ start: '10:00', end: '10:00' })).toBe(0);
  });
});

describe('نسخ جدول يوم إلى آخر', () => {
  const copySource = makeTask({ id: 'src', title: 'مذاكرة السبت', days: [SAT] });
  const fixed = makeTask({
    id: 'fixed',
    title: 'تسميع القرآن',
    days: [SAT, SUN],
    fixed: true,
    type: 'quran',
    start: '21:00',
    end: '22:00',
  });
  const oldTarget = makeTask({ id: 'old', title: 'قديمة', days: [SUN] });

  it('ينسخ المهام غير الثابتة ويستبدل مهام الهدف', () => {
    const result = copyDayTasks([copySource, fixed, oldTarget], SAT, [SUN], 1000);
    const sundayTasks = result.filter((t) => t.days.includes(SUN));
    expect(sundayTasks.some((t) => t.title === 'مذاكرة السبت')).toBe(true);
    expect(sundayTasks.some((t) => t.id === 'old')).toBe(false);
    expect(sundayTasks.some((t) => t.id === 'fixed')).toBe(true);
    expect(result.filter((t) => t.id === 'fixed')).toHaveLength(1);
    const copied = sundayTasks.find((t) => t.title === 'مذاكرة السبت')!;
    expect(copied.id).not.toBe('src');
    expect(copied.days).toEqual([SUN]);
  });

  it('لا ينسخ اليوم إلى نفسه', () => {
    const result = copyDayTasks([copySource], SAT, [SAT], 1000);
    expect(result).toEqual([copySource]);
  });
});

describe('البيانات الافتراضية', () => {
  const defaults = buildDefaultTasks();

  it('لا تحتوي على مهام متداخلة', () => {
    expect(findOverlaps(defaults)).toEqual([]);
  });

  it('تضع العمل من السبت إلى الخميس 6:30–17:30', () => {
    const work = defaults.find((t) => t.title === 'العمل الأساسي')!;
    expect(work.start).toBe('06:30');
    expect(work.end).toBe('17:30');
    expect([...work.days].sort()).toEqual([0, 1, 2, 3, 4, 6]);
    expect(work.days).not.toContain(5);
  });

  it('تضع تسميع القرآن الثلاثاء والجمعة 9–10 مساءً كثابت', () => {
    const quran = defaults.find((t) => t.title === 'تسميع القرآن')!;
    expect(quran.fixed).toBe(true);
    expect(quran.type).toBe('quran');
    expect(quran.start).toBe('21:00');
    expect(quran.end).toBe('22:00');
    expect([...quran.days].sort()).toEqual([2, 5]);
  });

  it('تحقق هدف النوم 8 ساعات يوميًا', () => {
    const sleep = defaults.filter((t) => t.title === 'نوم');
    expect(sleep).toHaveLength(1);
    expect(sleep[0].days).toHaveLength(7);
    expect(taskDurationMinutes(sleep[0])).toBe(480);
  });

  it('تحتوي على المواد الخمس وفترات راحة بين المذاكرة', () => {
    const titles = defaults.map((t) => t.title).join(' ');
    for (const subject of ['برمجة', 'راكوان', 'زاد', 'طليق', 'قرآن']) {
      expect(titles).toContain(subject);
    }
    const breaks = defaults.filter((t) => t.type === 'break' && t.title === 'راحة');
    expect(breaks.length).toBeGreaterThanOrEqual(20);
    expect(defaults.some((t) => t.title === 'العمل الحر' && t.start === '17:30')).toBe(true);
  });

  it('توزع المواد على أيام الأسبوع', () => {
    const byDay = new Map<number, Set<string>>();
    for (const task of defaults) {
      for (const day of task.days) {
        if (!byDay.has(day)) byDay.set(day, new Set());
        byDay.get(day)!.add(task.title);
      }
    }
    expect(byDay.size).toBe(7);
    expect(byDay.get(SAT)!.size).toBeGreaterThan(3);
  });

  it('تستخدم أوقاتًا صالحة لجميع المهام', () => {
    for (const task of defaults) {
      expect(toMinutes(task.start)).not.toBeNull();
      expect(toMinutes(task.end)).not.toBeNull();
      expect(task.days.length).toBeGreaterThan(0);
    }
    expect(dateKey(new Date(2026, 0, 3))).toBe('2026-01-03');
  });
});
