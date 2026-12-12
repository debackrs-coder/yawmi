'use client';

import { buildOccurrences, type Occurrence } from './schedule';
import type { Task, TaskOverride, TaskType } from './types';
import { DAY_MS, DAY_NAMES_AR, TASK_TYPE_LABELS, dateKey, startOfDay, toMinutes } from './time';

export const EXCEL_HEADERS = ['اليوم', 'التاريخ', 'البداية', 'النهاية', 'المهمة', 'النوع', 'الحالة'];

const STATUS_LABELS: Record<string, string> = {
  scheduled: 'مجدولة',
  completed: 'منجزة',
  skipped: 'متخطاة',
};

const TYPE_BY_LABEL = new Map<string, TaskType>(
  Object.entries(TASK_TYPE_LABELS).map(([key, label]) => [label.trim(), key as TaskType]),
);

function occurrenceRow(occ: Occurrence): string[] {
  const day = new Date(occ.startMs);
  return [
    DAY_NAMES_AR[day.getDay()] ?? '',
    dateKey(day),
    occ.task.start,
    occ.task.end,
    occ.task.title,
    TASK_TYPE_LABELS[occ.task.type] ?? occ.task.type,
    STATUS_LABELS[occ.status] ?? occ.status,
  ];
}

function inRange(occurrences: Occurrence[], fromMs: number, toMs: number): Occurrence[] {
  return occurrences
    .filter((occ) => occ.startMs >= fromMs && occ.startMs < toMs)
    .sort((a, b) => a.startMs - b.startMs);
}

/** صفوف أسبوع كامل يبدأ بالأحد وينتهي بالسبت، حول التاريخ المعطى. */
export function weekRows(tasks: Task[], overrides: TaskOverride[], anchor: Date): string[][] {
  const start = startOfDay(anchor).getTime();
  const weekStart = start - new Date(start).getDay() * DAY_MS;
  const occurrences = buildOccurrences(tasks, weekStart, weekStart + 7 * DAY_MS, overrides);
  return [EXCEL_HEADERS, ...inRange(occurrences, weekStart, weekStart + 7 * DAY_MS).map(occurrenceRow)];
}

/** صفوف شهر كامل (كل أيام الشهر المعطى). */
export function monthRows(tasks: Task[], overrides: TaskOverride[], year: number, month: number): string[][] {
  const from = new Date(year, month, 1).getTime();
  const to = new Date(year, month + 1, 1).getTime();
  const occurrences = buildOccurrences(tasks, from - DAY_MS, to + DAY_MS, overrides);
  return [EXCEL_HEADERS, ...inRange(occurrences, from, to).map(occurrenceRow)];
}

export interface ImportedTask {
  title: string;
  type: TaskType;
  start: string;
  end: string;
  days: number[];
}

export interface ImportResult {
  tasks: ImportedTask[];
  error?: string;
}

function normalizeTime(value: string): string | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function weekdayFromDate(value: string): number | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getDay();
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(iso[3])).getDay();
  return null;
}

function weekdayFromName(value: string): number | null {
  const clean = value.trim();
  if (!clean) return null;
  const index = DAY_NAMES_AR.findIndex((name) => name === clean || clean.startsWith(name) || name.startsWith(clean));
  return index >= 0 ? index : null;
}

/**
 * يقرأ صفوف Excel ويعيد مهام أسبوعية.
 * يجمع الصفوف المتشابهة (الاسم والوقت والنوع) في مهمة واحدة بأيام متعددة.
 * لا يستورد حالة الإنجاز؛ الحالة تبقى محلية.
 */
export function parseScheduleRows(rows: string[][]): ImportResult {
  if (!rows.length) return { tasks: [], error: 'الملف فارغ.' };

  const headerRow = rows.findIndex((row) => row.some((cell) => cell.trim() === 'المهمة'));
  if (headerRow < 0) return { tasks: [], error: 'لم أجد عمود «المهمة» في الملف.' };

  const header = rows[headerRow].map((cell) => cell.trim());
  const column = (name: string) => header.indexOf(name);
  const titleAt = column('المهمة');
  const startAt = column('البداية');
  const endAt = column('النهاية');
  const typeAt = column('النوع');
  const dayAt = column('اليوم');
  const dateAt = column('التاريخ');

  if (titleAt < 0 || startAt < 0 || endAt < 0) {
    return { tasks: [], error: 'الأعمدة المطلوبة: المهمة، البداية، النهاية.' };
  }

  const grouped = new Map<string, ImportedTask>();
  let skipped = 0;

  for (const row of rows.slice(headerRow + 1)) {
    const title = (row[titleAt] ?? '').trim();
    const start = normalizeTime(row[startAt] ?? '');
    const end = normalizeTime(row[endAt] ?? '');
    if (!title || !start || !end) {
      if (row.some((cell) => cell.trim())) skipped += 1;
      continue;
    }
    if (start === end) {
      skipped += 1;
      continue;
    }

    const typeLabel = typeAt >= 0 ? (row[typeAt] ?? '').trim() : '';
    const type = TYPE_BY_LABEL.get(typeLabel) ?? 'other';

    let weekday: number | null = null;
    if (dayAt >= 0) weekday = weekdayFromName(row[dayAt] ?? '');
    if (weekday === null && dateAt >= 0) weekday = weekdayFromDate(row[dateAt] ?? '');
    if (weekday === null) {
      skipped += 1;
      continue;
    }

    const key = `${title}\u0000${start}\u0000${end}\u0000${type}`;
    const existing = grouped.get(key);
    if (existing) {
      if (!existing.days.includes(weekday)) existing.days.push(weekday);
    } else {
      grouped.set(key, { title, type, start, end, days: [weekday] });
    }
  }

  const tasks = [...grouped.values()]
    .map((task) => ({ ...task, days: [...task.days].sort((a, b) => a - b) }))
    .sort((a, b) => (toMinutes(a.start) ?? 0) - (toMinutes(b.start) ?? 0));

  if (!tasks.length) {
    const reason = skipped > 0 ? 'لم أجد صفوفًا صالحة. تحقق من الأوقات وأسماء الأيام.' : 'لا توجد مهام في الملف.';
    return { tasks: [], error: reason };
  }
  return { tasks };
}

export function excelFileName(kind: 'week' | 'month', date: Date): string {
  if (kind === 'week') return `yawmi-week-${dateKey(date)}.xlsx`;
  return `yawmi-month-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}.xlsx`;
}
