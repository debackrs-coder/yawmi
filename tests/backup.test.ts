import { describe, expect, it } from 'vitest';
import {
  backupFileName,
  createBackup,
  parseBackupJson,
  validateBackup,
} from '@/lib/backup';
import { buildDefaultTasks } from '@/lib/defaultData';
import { DEFAULT_SETTINGS } from '@/lib/types';

describe('النسخ الاحتياطي', () => {
  const tasks = buildDefaultTasks();
  const backup = createBackup(tasks, DEFAULT_SETTINGS, [
    {
      key: 'k',
      taskId: 'x',
      date: '2026-01-03',
      status: 'completed',
      at: Date.now(),
      title: 'مهمة',
      type: 'study',
      minutes: 45,
    },
    {
      key: 'k2',
      taskId: 'y',
      date: '2026-01-03',
      postponeMinutes: 10,
      title: 'مؤجلة',
      type: 'study',
      minutes: 45,
    },
  ]);

  it('ينشئ نسخة سليمة قابلة للتحقق', () => {
    const result = validateBackup(backup);
    expect(result.ok).toBe(true);
    expect(result.data?.tasks).toHaveLength(tasks.length);
    expect(result.data?.settings.theme).toBe('dark');
  });

  it('يحافظ على إعدادات التشغيل المؤقتة في النسخة', () => {
    const result = validateBackup(backup);
    expect(result.data?.overrides).toHaveLength(2);
    expect(result.data?.overrides[1].postponeMinutes).toBe(10);
  });

  it('يرفض ملفًا ليس من يومي', () => {
    const result = validateBackup({ app: 'other', version: 1, tasks: [] });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('يومي');
  });

  it('يرفض إصدارًا غير مدعوم', () => {
    const result = validateBackup({ app: 'yawmi', version: 2, tasks: [] });
    expect(result.ok).toBe(false);
  });

  it('يرفض مهمة بوقت غير صالح', () => {
    const bad = {
      ...backup,
      tasks: [{ ...backup.tasks[0], start: '25:99' }],
    };
    const result = validateBackup(bad);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('وقت البداية');
  });

  it('يرفض مهمة بلا أيام تكرار', () => {
    const bad = {
      ...backup,
      tasks: [{ ...backup.tasks[0], days: [] }],
    };
    const result = validateBackup(bad);
    expect(result.ok).toBe(false);
  });

  it('يرفض المعرفات المكررة', () => {
    const bad = {
      ...backup,
      tasks: [backup.tasks[0], { ...backup.tasks[0] }],
    };
    expect(validateBackup(bad).ok).toBe(false);
  });

  it('يتعامل مع JSON غير صالح', () => {
    expect(parseBackupJson('{not json').ok).toBe(false);
    expect(parseBackupJson('[]').ok).toBe(false);
  });

  it('يقرأ نسخة صالحة من نص JSON', () => {
    const text = JSON.stringify(backup);
    const result = parseBackupJson(text);
    expect(result.ok).toBe(true);
    expect(result.data?.tasks[0].title).toBe(tasks[0].title);
  });

  it('يولد اسم ملف بتاريخ صحيح', () => {
    expect(backupFileName(new Date(2026, 0, 5))).toBe('yawmi-backup-2026-01-05.json');
  });

  it('يستخدم إعدادات افتراضية عند غيابها', () => {
    const result = validateBackup({ app: 'yawmi', version: 1, tasks: [] });
    expect(result.ok).toBe(true);
    expect(result.data?.settings).toEqual(DEFAULT_SETTINGS);
  });
});
