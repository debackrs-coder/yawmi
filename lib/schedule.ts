import type { PauseState, Task, TaskOverride, TaskType } from './types';
import {
  DAY_MS,
  addDays,
  dateKey,
  minutesToMs,
  parseDateKey,
  startOfDay,
  toMinutes,
  weekdayOf,
} from './time';

export type OccurrenceStatus = 'scheduled' | 'completed' | 'skipped';

export interface Occurrence {
  key: string;
  taskId: string;
  task: Task;
  /** اليوم المرجعي للمهمة (YYYY-MM-DD) */
  anchorDate: string;
  startMs: number;
  endMs: number;
  status: OccurrenceStatus;
  postponeMinutes: number;
  extendMs: number;
}

export interface DayProgress {
  done: number;
  total: number;
  percent: number;
}

export interface Snapshot {
  now: number;
  current: Occurrence | null;
  next: Occurrence | null;
  nextBreak: Occurrence | null;
  todayOccurrences: Occurrence[];
  remainingMs: number | null;
  progress: number;
  freeUntilNextMs: number | null;
  dayProgress: DayProgress;
  isPaused: boolean;
}

export function occurrenceKey(date: string, taskId: string): string {
  return `${date}#${taskId}`;
}

/**
 * اليوم الذي تنتهي فيه المهمة.
 * للمهمة التي تعبر منتصف الليل يُحسب يوم النهاية، حتى تظهر نتيجتها في اليوم الجديد.
 */
export function occurrenceDate(occ: Occurrence): string {
  return dateKey(new Date(Math.max(occ.startMs, occ.endMs - 1)));
}

export function taskDurationMinutes(task: Pick<Task, 'start' | 'end'>): number {
  const s = toMinutes(task.start);
  const e = toMinutes(task.end);
  if (s === null || e === null) return 0;
  const dur = e > s ? e - s : e + 1440 - s;
  return dur === 1440 ? 0 : dur; // مدة 24 ساعة غير مدعومة
}

export function overrideMap(overrides: TaskOverride[]): Map<string, TaskOverride> {
  return new Map(overrides.map((o) => [o.key, o]));
}

/**
 * يبني كل تكرارات المهام بين وقتين، بما يشمل المهام التي تعبر منتصف الليل.
 */
export function buildOccurrences(
  tasks: Task[],
  fromMs: number,
  toMs: number,
  overrides: TaskOverride[] = [],
): Occurrence[] {
  if (!tasks.length || toMs <= fromMs) return [];
  const map = overrideMap(overrides);
  const firstKey = addDays(dateKey(new Date(fromMs)), -1);
  const lastKey = addDays(dateKey(new Date(toMs)), 1);
  const out: Occurrence[] = [];

  let cursor = firstKey;
  let guard = 0;
  while (parseDateKey(cursor).getTime() <= parseDateKey(lastKey).getTime() && guard < 400) {
    guard += 1;
    const day = weekdayOf(cursor);
    const midnight = parseDateKey(cursor).getTime();
    for (const task of tasks) {
      if (!task.days.includes(day)) continue;
      const startMin = toMinutes(task.start);
      const endMin = toMinutes(task.end);
      if (startMin === null || endMin === null) continue;
      const duration = taskDurationMinutes(task);
      if (duration <= 0) continue;
      const key = occurrenceKey(cursor, task.id);
      const ov = map.get(key);
      const postpone = ov?.postponeMinutes ?? 0;
      const extend = ov?.extendMs ?? 0;
      const startMs = midnight + minutesToMs(startMin) + minutesToMs(postpone);
      const endMs = startMs + minutesToMs(duration) + extend;
      const status: OccurrenceStatus =
        ov?.status === 'completed' || ov?.status === 'skipped' ? ov.status : 'scheduled';
      if (endMs <= fromMs || startMs >= toMs) continue;
      out.push({
        key,
        taskId: task.id,
        task,
        anchorDate: cursor,
        startMs,
        endMs,
        status,
        postponeMinutes: postpone,
        extendMs: extend,
      });
    }
    cursor = addDays(cursor, 1);
  }

  return out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}

function progressOf(occ: Occurrence, at: number): number {
  const total = occ.endMs - occ.startMs;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, (at - occ.startMs) / total));
}

/** يبني لقطة كاملة لحالة الجدول في لحظة معينة، بالاعتماد على الوقت الفعلي. */
export function computeSnapshot(params: {
  tasks: Task[];
  overrides?: TaskOverride[];
  now: number;
  pause?: PauseState | null;
}): Snapshot {
  const { tasks, overrides = [], now, pause = null } = params;
  const from = now - DAY_MS * 2;
  const to = now + DAY_MS * 3;
  const occurrences = buildOccurrences(tasks, from, to, overrides);
  const scheduled = occurrences.filter((o) => o.status === 'scheduled');

  let current: Occurrence | null = null;
  const pausedOcc = pause
    ? scheduled.find((o) => o.key === pause.key) ?? null
    : null;

  if (pausedOcc) {
    current = pausedOcc;
  } else {
    current =
      scheduled.find((o) => now >= o.startMs && now < o.endMs) ?? null;
  }

  const isPaused = Boolean(pausedOcc);
  const effectiveNow = isPaused && pause ? pause.pausedAt : now;
  const remainingMs = current ? Math.max(0, current.endMs - effectiveNow) : null;

  const afterMs = current ? current.endMs : now;

  // المهمة التالية: أول مهمة (غير الاستراحة) تبدأ بعد انتهاء الحالية
  const isNextCandidate = (o: Occurrence) =>
    o.key !== current?.key &&
    o.task.type !== 'break' &&
    o.startMs > effectiveNow &&
    o.startMs >= afterMs;
  const nextFuture =
    scheduled.find(isNextCandidate) ??
    scheduled.find(
      (o) => o.key !== current?.key && o.task.type !== 'break' && o.startMs > effectiveNow,
    ) ??
    null;

  const nextBreak =
    scheduled.find(
      (o) =>
        o.key !== current?.key &&
        o.task.type === 'break' &&
        o.startMs > effectiveNow &&
        o.startMs >= afterMs,
    ) ?? null;

  const today = dateKey(new Date(now));
  const todayStart = parseDateKey(today).getTime();
  const todayEnd = todayStart + DAY_MS;
  // كل مهمة تتقاطع مع اليوم، حتى لو بدأت أمس وتجاوزت منتصف الليل
  const todayOccurrences = occurrences.filter(
    (o) => o.endMs > todayStart && o.startMs < todayEnd,
  );
  // عدّاد اليوم يحسب كل مهمة مرة واحدة، في اليوم الذي انتهت فيه
  const countable = todayOccurrences.filter(
    (o) => o.task.type !== 'break' && occurrenceDate(o) === today,
  );
  const done = countable.filter((o) => o.status === 'completed').length;
  const total = countable.length;
  const dayProgress: DayProgress = {
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };

  const freeUntilNextMs = nextFuture
    ? Math.max(0, nextFuture.startMs - (current ? current.endMs : now))
    : null;

  return {
    now,
    current,
    next: nextFuture,
    nextBreak,
    todayOccurrences,
    remainingMs,
    progress: current ? progressOf(current, effectiveNow) : 0,
    freeUntilNextMs,
    dayProgress,
    isPaused,
  };
}

/** هل توجد مهمة غير راحة الآن؟ */
export function hasActiveTask(snapshot: Snapshot): boolean {
  return Boolean(snapshot.current);
}

/** نسخ جدول يوم إلى أيام أخرى. يحافظ على المهام الثابتة في الأيام الهدف. */
export function copyDayTasks(
  tasks: Task[],
  sourceDay: number,
  targetDays: number[],
  now = Date.now(),
): Task[] {
  const sourceTasks = tasks.filter(
    (t) => t.days.includes(sourceDay) && !t.fixed,
  );
  const targets = new Set(targetDays.filter((d) => d !== sourceDay));
  if (!sourceTasks.length || targets.size === 0) return tasks;

  const removed = new Set<string>();
  for (const t of tasks) {
    if (t.fixed) continue;
    if (t.days.some((d) => targets.has(d))) removed.add(t.id);
  }

  const kept = tasks.filter((t) => !removed.has(t.id));
  const cloned: Task[] = [];
  for (const target of targets) {
    for (const t of sourceTasks) {
      cloned.push({
        ...t,
        id: `${t.id}-copy-${target}-${Math.random().toString(36).slice(2, 7)}`,
        days: [target],
        fixed: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  return [...kept, ...cloned];
}

/** الأيام التي ستتأثر عند النسخ (لعرض تأكيد للمستخدم). */
export function affectedTaskCount(
  tasks: Task[],
  targetDays: number[],
): number {
  const targets = new Set(targetDays);
  return tasks.filter((t) => !t.fixed && t.days.some((d) => targets.has(d))).length;
}

export function typeIsRest(type: TaskType): boolean {
  return type === 'break';
}

/** وقت اليوم بالمللي ثانية. */
export function dayStartMs(now: number): number {
  return startOfDay(new Date(now)).getTime();
}
