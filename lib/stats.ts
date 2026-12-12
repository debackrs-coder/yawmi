import type { Task, TaskOverride } from './types';
import { buildOccurrences, occurrenceDate, overrideMap } from './schedule';
import { DAY_MS, WEEK_DAYS, addDays, dateKey, parseDateKey } from './time';

export interface DayStat {
  date: string;
  weekday: number;
  study: number;
  review: number;
  freelance: number;
  completed: number;
  skipped: number;
  missed: number;
}

export interface StatsSummary {
  studyMinutes: number;
  reviewMinutes: number;
  freelanceMinutes: number;
  completed: number;
  skipped: number;
  missed: number;
  planned: number;
  streak: number;
  /** 0..100 */
  dailyCommitment: number;
  weeklyCommitment: number;
  byDay: DayStat[];
}

/** أول يوم من الأسبوع الحالي (السبت) حسب توقيت الجهاز. */
export function startOfWeekKey(now: number): string {
  const d = new Date(now);
  const back = (d.getDay() + 1) % 7;
  return addDays(dateKey(d), -back);
}

function percent(done: number, total: number): number {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}

export function computeStats(
  tasks: Task[],
  overrides: TaskOverride[],
  now: number,
): StatsSummary {
  const weekStartKey = startOfWeekKey(now);
  const weekStartMs = parseDateKey(weekStartKey).getTime();
  const map = overrideMap(overrides);

  const byDay: DayStat[] = WEEK_DAYS.map((day, index) => {
    const date = addDays(weekStartKey, index);
    return {
      date,
      weekday: day,
      study: 0,
      review: 0,
      freelance: 0,
      completed: 0,
      skipped: 0,
      missed: 0,
    };
  });
  const dayIndex = new Map(byDay.map((d, i) => [d.date, i]));

  // المهام التي تعبر منتصف الليل تنتهي في اليوم التالي، فنسبها إلى يوم انتهائها
  const occurrences = buildOccurrences(
    tasks,
    weekStartMs - DAY_MS,
    weekStartMs + 8 * DAY_MS,
    overrides,
  );
  const endDateByKey = new Map(
    occurrences.map((occ) => [occ.key, occurrenceDate(occ)]),
  );

  const planned = occurrences.filter(
    (occ) => occ.task.type !== 'break' && occ.startMs >= weekStartMs && occ.startMs < weekStartMs + 7 * DAY_MS,
  ).length;

  let studyMinutes = 0;
  let reviewMinutes = 0;
  let freelanceMinutes = 0;

  for (const ov of overrides) {
    if (!ov.at || ov.at < weekStartMs || ov.at > now) continue;
    if (ov.type === 'break') continue;
    const idx = dayIndex.get(endDateByKey.get(ov.key) ?? ov.date);
    if (idx === undefined) continue;
    if (ov.status === 'completed') {
      byDay[idx].completed += 1;
      if (ov.type === 'study') {
        byDay[idx].study += ov.minutes;
        studyMinutes += ov.minutes;
      } else if (ov.type === 'review') {
        byDay[idx].review += ov.minutes;
        reviewMinutes += ov.minutes;
      } else if (ov.type === 'freelance') {
        byDay[idx].freelance += ov.minutes;
        freelanceMinutes += ov.minutes;
      }
    } else if (ov.status === 'skipped') {
      byDay[idx].skipped += 1;
    }
  }

  // لا نحتسب «فائتة» ما قبل أول استخدام للتطبيق (تاريخ إنشاء أقدم مهمة)
  const createdAts = tasks.map((t) => t.createdAt).filter((ts) => ts > 0);
  const sinceMs = createdAts.length ? Math.min(...createdAts) : 0;

  // المهام الفائتة: انتهى وقتها ولم تُنجز ولم تُتخطَّ
  for (const occ of occurrences) {
    if (occ.task.type === 'break') continue;
    if (occ.endMs > now || occ.endMs < sinceMs) continue;
    if (occ.status !== 'scheduled') continue;
    if (map.has(occ.key)) continue;
    const idx = dayIndex.get(occurrenceDate(occ));
    if (idx !== undefined) byDay[idx].missed += 1;
  }

  const completed = byDay.reduce((sum, d) => sum + d.completed, 0);
  const skipped = byDay.reduce((sum, d) => sum + d.skipped, 0);
  const missed = byDay.reduce((sum, d) => sum + d.missed, 0);

  const todayKey = dateKey(new Date(now));

  const completedDates = new Set<string>();
  for (const ov of overrides) {
    if (ov.status !== 'completed' || !ov.at || ov.at > now) continue;
    completedDates.add(endDateByKey.get(ov.key) ?? ov.date);
  }
  let streak = 0;
  let cursor = completedDates.has(todayKey) ? todayKey : addDays(todayKey, -1);
  while (completedDates.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  const today =
    byDay.find((d) => d.date === todayKey) ??
    ({
      date: todayKey,
      weekday: new Date(now).getDay(),
      study: 0,
      review: 0,
      freelance: 0,
      completed: 0,
      skipped: 0,
      missed: 0,
    } as DayStat);

  return {
    studyMinutes,
    reviewMinutes,
    freelanceMinutes,
    completed,
    skipped,
    missed,
    planned,
    streak,
    dailyCommitment: percent(today.completed, today.completed + today.skipped + today.missed),
    weeklyCommitment: percent(completed, completed + skipped + missed),
    byDay,
  };
}
