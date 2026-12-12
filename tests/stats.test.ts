import { describe, expect, it } from 'vitest';
import { computeStats, startOfWeekKey } from '@/lib/stats';
import { occurrenceKey } from '@/lib/schedule';
import type { Task, TaskOverride } from '@/lib/types';

const SAT = 6;
const SOURCE = '2026-01-03';

function makeTask(partial: Partial<Task>): Task {
  return {
    id: partial.id ?? 't',
    title: partial.title ?? 'مهمة',
    type: partial.type ?? 'study',
    days: partial.days ?? [SAT],
    start: partial.start ?? '09:00',
    end: partial.end ?? '10:00',
    color: '#22d3ee',
    icon: 'book',
    notify: true,
    notifyBefore: 10,
    createdAt: 0,
    updatedAt: 0,
  };
}

function ov(
  taskId: string,
  date: string,
  type: TaskOverride['type'],
  minutes: number,
  status: 'completed' | 'skipped',
  at: number,
): TaskOverride {
  return {
    key: occurrenceKey(date, taskId),
    taskId,
    date,
    status,
    at,
    title: taskId,
    type,
    minutes,
  };
}

describe('الإحصائيات', () => {
  const sat = new Date(2026, 0, 3, 9, 0).getTime();
  const tasks = [
    makeTask({ id: 'a', title: 'مذاكرة', days: [SAT], start: '09:00', end: '10:00', type: 'study' }),
    makeTask({ id: 'b', title: 'مراجعة', days: [SAT], start: '11:00', end: '12:00', type: 'review' }),
    makeTask({ id: 'c', title: 'فائتة', days: [SAT], start: '13:00', end: '14:00', type: 'study' }),
    makeTask({ id: 'd', title: 'عمل حر', days: [SAT], start: '17:30', end: '18:30', type: 'freelance' }),
    makeTask({ id: 'e', title: 'راحة', days: [SAT], start: '10:00', end: '10:15', type: 'break' }),
  ];
  const overrides: TaskOverride[] = [
    ov('a', SOURCE, 'study', 60, 'completed', sat + 30_000),
    ov('b', SOURCE, 'review', 60, 'skipped', sat + 2 * 3600_000),
    ov('d', SOURCE, 'freelance', 30, 'completed', sat + 8 * 3600_000),
    ov('f', '2026-01-04', 'study', 45, 'completed', new Date(2026, 0, 4, 10).getTime()),
  ];

  // الاثنين 5 يناير 2026، 12:00
  const now = new Date(2026, 0, 5, 12, 0).getTime();

  it('يبدأ الأسبوع يوم السبت', () => {
    expect(startOfWeekKey(now)).toBe('2026-01-03');
    expect(startOfWeekKey(new Date(2026, 0, 3, 0, 5).getTime())).toBe('2026-01-03');
  });

  it('يجمع دقائق المذاكرة والمراجعة والعمل الحر من المهام المنجزة', () => {
    const stats = computeStats(tasks, overrides, now);
    expect(stats.studyMinutes).toBe(105); // 60 + 45 من مهام محذوفة من الجدول
    expect(stats.reviewMinutes).toBe(0);
    expect(stats.freelanceMinutes).toBe(30);
    expect(stats.completed).toBe(3);
    expect(stats.skipped).toBe(1);
  });

  it('يعد المهام الفائتة التي انتهى وقتها دون تسجيل', () => {
    const stats = computeStats(tasks, overrides, now);
    // c فائتة، أما a و b و d فلها سجلات
    expect(stats.missed).toBe(1);
    expect(stats.weeklyCommitment).toBe(60); // 3 منجزة من 5
  });

  it('يعيد 7 أيام مرتبة من السبت إلى الجمعة', () => {
    const stats = computeStats(tasks, overrides, now);
    expect(stats.byDay).toHaveLength(7);
    expect(stats.byDay[0].date).toBe('2026-01-03');
    expect(stats.byDay[6].date).toBe('2026-01-09');
    expect(stats.byDay[0].study).toBe(60);
    expect(stats.byDay[0].skipped).toBe(1);
    expect(stats.byDay[1].study).toBe(45);
  });

  it('يحسب نسبة الالتزام اليومية من مهام اليوم', () => {
    const todayTasks = [
      makeTask({ id: 'm1', days: [1], start: '08:00', end: '09:00' }),
      makeTask({ id: 'm2', days: [1], start: '09:00', end: '10:00' }),
    ];
    const todayOverrides = [
      ov('m1', '2026-01-05', 'study', 60, 'completed', new Date(2026, 0, 5, 8, 30).getTime()),
    ];
    const stats = computeStats(todayTasks, todayOverrides, now);
    expect(stats.dailyCommitment).toBe(50);
  });

  it('ينسب المهمة التي تعبر منتصف الليل إلى يوم انتهائها', () => {
    const night = [
      makeTask({ id: 'night', title: 'مذاكرة ليلية', days: [SAT], start: '22:30', end: '01:30' }),
    ];
    const nightOverrides = [
      ov('night', SOURCE, 'study', 180, 'completed', new Date(2026, 0, 4, 0, 30).getTime()),
    ];
    const stats = computeStats(night, nightOverrides, new Date(2026, 0, 4, 9, 0).getTime());
    expect(stats.byDay[0].completed).toBe(0);
    expect(stats.byDay[1].completed).toBe(1);
    expect(stats.byDay[1].study).toBe(180);
    expect(stats.completed).toBe(1);
    expect(stats.studyMinutes).toBe(180);
  });

  it('يتعامل مع عدم وجود بيانات دون قسمة على صفر', () => {
    const stats = computeStats([], [], now);
    expect(stats.weeklyCommitment).toBe(0);
    expect(stats.dailyCommitment).toBe(0);
    expect(stats.completed).toBe(0);
    expect(stats.missed).toBe(0);
  });

  it('يحسِب عدد المهام المخطط لها والسلسلة الحالية', () => {
    const stats = computeStats(tasks, overrides, now);
    expect(stats.planned).toBe(4);
    expect(stats.streak).toBe(2);
  });

  it('يوقف السلسلة عند وجود يوم بدون إنجاز', () => {
    const dailyTask = [
      makeTask({ id: 'm', title: 'يومي', days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '10:00' }),
    ];
    const dailyOverrides = [
      ov('m', '2026-01-03', 'study', 60, 'completed', new Date(2026, 0, 3, 9, 30).getTime()),
      ov('m', '2026-01-04', 'study', 60, 'completed', new Date(2026, 0, 4, 9, 30).getTime()),
      ov('m', '2026-01-06', 'study', 60, 'completed', new Date(2026, 0, 6, 9, 30).getTime()),
    ];
    const later = new Date(2026, 0, 7, 12, 0).getTime();
    const stats = computeStats(dailyTask, dailyOverrides, later);
    expect(stats.planned).toBe(7);
    expect(stats.streak).toBe(1);
  });
});
