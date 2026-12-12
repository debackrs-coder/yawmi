import type { AppSettings, BackupFile, CustomSound, Task, TaskOverride, TaskType } from './types';
import { DEFAULT_SETTINGS } from './types';
import { toMinutes } from './time';

export interface BackupValidation {
  ok: boolean;
  error?: string;
  data?: BackupFile;
}

const TASK_TYPES: TaskType[] = [
  'study',
  'review',
  'work',
  'freelance',
  'break',
  'quran',
  'other',
];

export function createBackup(
  tasks: Task[],
  settings: AppSettings,
  overrides: TaskOverride[],
): BackupFile {
  return {
    app: 'yawmi',
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks,
    settings,
    overrides,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateTask(raw: unknown, index: number): { task?: Task; error?: string } {
  if (!isRecord(raw)) return { error: `المهمة رقم ${index + 1} غير صالحة.` };
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) return { error: `المهمة رقم ${index + 1}: الاسم مفقود.` };
  if (typeof raw.start !== 'string' || toMinutes(raw.start) === null) {
    return { error: `المهمة "${title}": وقت البداية غير صالح.` };
  }
  if (typeof raw.end !== 'string' || toMinutes(raw.end) === null) {
    return { error: `المهمة "${title}": وقت النهاية غير صالح.` };
  }
  const days = Array.isArray(raw.days)
    ? raw.days.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6)
    : [];
  if (!days.length) return { error: `المهمة "${title}": أيام التكرار مفقودة.` };
  const type = TASK_TYPES.includes(raw.type as TaskType)
    ? (raw.type as TaskType)
    : 'other';
  if (typeof raw.id !== 'string' || !raw.id) {
    return { error: `المهمة "${title}": المعرف مفقود.` };
  }
  const task: Task = {
    id: raw.id,
    title,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    type,
    days: Array.from(new Set(days)).sort(),
    start: raw.start,
    end: raw.end,
    color: typeof raw.color === 'string' ? raw.color : '#22d3ee',
    icon: typeof raw.icon === 'string' ? raw.icon : 'star',
    notify: raw.notify !== false,
    notifyBefore:
      typeof raw.notifyBefore === 'number' && raw.notifyBefore >= 0
        ? Math.min(120, Math.round(raw.notifyBefore))
        : 10,
    fixed: raw.fixed === true,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
  return { task };
}

function validateOverride(raw: unknown): TaskOverride | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.key !== 'string' || typeof raw.taskId !== 'string') return null;
  if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null;
  const status =
    raw.status === 'completed' || raw.status === 'skipped' ? raw.status : undefined;
  if (typeof raw.minutes !== 'number' || raw.minutes < 0) return null;
  return {
    key: raw.key,
    taskId: raw.taskId,
    date: raw.date,
    status,
    at: typeof raw.at === 'number' ? raw.at : undefined,
    postponeMinutes:
      typeof raw.postponeMinutes === 'number' ? raw.postponeMinutes : undefined,
    extendMs: typeof raw.extendMs === 'number' ? raw.extendMs : undefined,
    title: typeof raw.title === 'string' ? raw.title : '',
    type: TASK_TYPES.includes(raw.type as TaskType) ? (raw.type as TaskType) : 'other',
    minutes: raw.minutes,
  };
}

function isCustomSound(raw: unknown): raw is CustomSound {
  if (!isRecord(raw)) return false;
  return (
    typeof raw.name === 'string' &&
    raw.name.length > 0 &&
    typeof raw.dataUrl === 'string' &&
    raw.dataUrl.startsWith('data:audio/') &&
    raw.dataUrl.length <= 8_000_000
  );
}

function validateSettings(raw: unknown): AppSettings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS };
  return {
    theme: raw.theme === 'light' ? 'light' : 'dark',
    sound:
      raw.sound === 'bell' || raw.sound === 'chime' || raw.sound === 'none'
        ? raw.sound
        : raw.sound === 'custom' && isCustomSound(raw.customSound)
          ? 'custom'
          : 'soft',
    customSound: isCustomSound(raw.customSound) ? raw.customSound : null,
    vibration: raw.vibration !== false,
    notifications: raw.notifications !== false,
    defaultNotifyBefore:
      typeof raw.defaultNotifyBefore === 'number' && raw.defaultNotifyBefore >= 0
        ? Math.min(120, Math.round(raw.defaultNotifyBefore))
        : 10,
    sleepGoalHours:
      typeof raw.sleepGoalHours === 'number' && raw.sleepGoalHours >= 0
        ? Math.min(24, raw.sleepGoalHours)
        : 8,
  };
}

/** يتحقق من نسخة احتياطية JSON قبل استيرادها. */
export function validateBackup(raw: unknown): BackupValidation {
  if (!isRecord(raw)) return { ok: false, error: 'الملف ليس كائن JSON صالحًا.' };
  if (raw.app !== 'yawmi') {
    return { ok: false, error: 'هذا الملف ليس نسخة احتياطية من تطبيق يومي.' };
  }
  if (raw.version !== 1) {
    return { ok: false, error: 'إصدار النسخة الاحتياطية غير مدعوم.' };
  }
  if (!Array.isArray(raw.tasks)) {
    return { ok: false, error: 'قائمة المهام مفقودة أو غير صالحة.' };
  }
  const tasks: Task[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.tasks.length; i += 1) {
    const result = validateTask(raw.tasks[i], i);
    if (result.error || !result.task) {
      return { ok: false, error: result.error ?? 'مهمة غير صالحة.' };
    }
    if (seen.has(result.task.id)) {
      return { ok: false, error: 'توجد مهام بمعرفات مكررة.' };
    }
    seen.add(result.task.id);
    tasks.push(result.task);
  }
  let overrides: TaskOverride[] = [];
  if (Array.isArray(raw.overrides)) {
    overrides = raw.overrides
      .map(validateOverride)
      .filter((o): o is TaskOverride => o !== null);
  }
  const data: BackupFile = {
    app: 'yawmi',
    version: 1,
    exportedAt:
      typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    tasks,
    settings: validateSettings(raw.settings),
    overrides,
  };
  return { ok: true, data };
}

export function parseBackupJson(text: string): BackupValidation {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'الملف ليس JSON صالحًا.' };
  }
  return validateBackup(raw);
}

export function backupFileName(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `yawmi-backup-${y}-${m}-${d}.json`;
}
