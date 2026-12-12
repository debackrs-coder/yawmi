export const DAY_MS = 86_400_000;
export const WEEK_MINUTES = 10_080;

/** ترتيب العرض: السبت أولًا ثم الأحد ... الجمعة */
export const WEEK_DAYS = [6, 0, 1, 2, 3, 4, 5] as const;

export const DAY_NAMES_AR = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

export const SHORT_DAYS_AR = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

export const TASK_TYPE_LABELS: Record<string, string> = {
  study: 'مذاكرة',
  review: 'مراجعة',
  work: 'عمل',
  freelance: 'عمل حر',
  break: 'راحة',
  quran: 'قرآن',
  other: 'أخرى',
};

export function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

/** يحول "HH:MM" إلى دقائق من منتصف الليل، أو null عند الخطأ. */
export function toMinutes(value: string): number | null {
  if (!/^\d{1,2}:\d{2}$/.test(value)) return null;
  const [h, m] = value.split(':').map(Number);
  if (h < 0 || h > 47 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/** يحول دقائق (قد تتجاوز 1440) إلى "HH:MM". */
export function fromMinutes(total: number): string {
  const m = ((total % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

export function minutesToMs(minutes: number): number {
  return minutes * 60_000;
}

/** ساعة بصيغة 12 ساعة مع ص/م. */
export function formatClockFromMinutes(total: number): string {
  const m = ((total % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const suffix = h24 < 12 ? 'ص' : 'م';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(mm)} ${suffix}`;
}

export function formatClock(value: string): string {
  const m = toMinutes(value);
  return m === null ? value : formatClockFromMinutes(m);
}

export function formatDurationMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h} س ${m} د`;
  if (h) return `${h} س`;
  return `${m} د`;
}

/** عداد رقمي HH:MM:SS (أو DD:HH:MM إذا زادت المدة عن يوم). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (days > 0) return `${days}:${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

export function formatDurationAr(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60_000));
  return formatDurationMinutes(total);
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, days: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

export function weekdayOf(key: string): number {
  return parseDateKey(key).getDay();
}

export function formatArabicDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toDateString();
  }
}

export function formatShortDate(key: string): string {
  const d = parseDateKey(key);
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      day: 'numeric',
      month: 'short',
    }).format(d);
  } catch {
    return key;
  }
}

export function isSameDateKey(a: string, b: string): boolean {
  return a === b;
}

/** يعيد قائمة مفاتيح الأيام من تاريخ البداية لعدد أيام. */
export function dateRangeKeys(startKey: string, days: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i += 1) out.push(addDays(startKey, i));
  return out;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function uid(prefix = 'task'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
