import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteDatabaseForTests,
  deleteTaskFromDb,
  loadDatabase,
  replaceDatabase,
  replaceTasksInDb,
  resetDatabase,
  saveOverrideToDb,
  savePauseToDb,
  saveSettingsToDb,
  saveTaskToDb,
} from '@/lib/db';
import { buildDefaultTasks } from '@/lib/defaultData';
import { DEFAULT_SETTINGS, type Task } from '@/lib/types';

function sampleTask(id: string, title: string): Task {
  return {
    id,
    title,
    type: 'study',
    days: [6],
    start: '08:00',
    end: '09:00',
    color: '#22d3ee',
    icon: 'book',
    notify: true,
    notifyBefore: 10,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('التخزين المحلي في IndexedDB', () => {
  beforeEach(async () => {
    await deleteDatabaseForTests();
  });

  afterEach(async () => {
    await deleteDatabaseForTests();
  });

  it('يزرع الجدول الافتراضي في أول تشغيل', async () => {
    const data = await loadDatabase();
    expect(data.tasks.length).toBeGreaterThan(30);
    expect(data.settings).toEqual(DEFAULT_SETTINGS);
    expect(data.overrides).toEqual([]);
    expect(data.pause).toBeNull();
    expect(data.tasks.some((t) => t.title === 'تسميع القرآن')).toBe(true);
  });

  it('يحفظ المهمة ويعيد تحميلها بعد إعادة فتح قاعدة البيانات', async () => {
    await loadDatabase();
    const task = sampleTask('custom-1', 'مهمة محفوظة');
    await saveTaskToDb(task);
    const reloaded = await loadDatabase();
    expect(reloaded.tasks.find((t) => t.id === 'custom-1')?.title).toBe('مهمة محفوظة');
  });

  it('يعدل المهمة', async () => {
    await loadDatabase();
    const task = sampleTask('edit-1', 'قبل');
    await saveTaskToDb(task);
    await saveTaskToDb({ ...task, title: 'بعد', end: '10:00' });
    const reloaded = await loadDatabase();
    const stored = reloaded.tasks.find((t) => t.id === 'edit-1')!;
    expect(stored.title).toBe('بعد');
    expect(stored.end).toBe('10:00');
  });

  it('يحذف المهمة', async () => {
    await loadDatabase();
    await saveTaskToDb(sampleTask('delete-1', 'للحذف'));
    await deleteTaskFromDb('delete-1');
    const reloaded = await loadDatabase();
    expect(reloaded.tasks.some((t) => t.id === 'delete-1')).toBe(false);
  });

  it('لا يعيد زرع المهام بعد حذفها كلها', async () => {
    await loadDatabase();
    await replaceTasksInDb([]);
    const reloaded = await loadDatabase();
    expect(reloaded.tasks).toEqual([]);
  });

  it('يحفظ الإعدادات', async () => {
    await loadDatabase();
    await saveSettingsToDb({ ...DEFAULT_SETTINGS, theme: 'light', sound: 'chime' });
    const reloaded = await loadDatabase();
    expect(reloaded.settings.theme).toBe('light');
    expect(reloaded.settings.sound).toBe('chime');
  });

  it('يحفظ حالة الإيقاف والاستئناف', async () => {
    await loadDatabase();
    await savePauseToDb({ key: '2026-01-03#x', pausedAt: 123 });
    expect((await loadDatabase()).pause?.key).toBe('2026-01-03#x');
    await savePauseToDb(null);
    expect((await loadDatabase()).pause).toBeNull();
  });

  it('يحفظ سجلات الإنجاز والتخطي', async () => {
    await loadDatabase();
    await saveOverrideToDb({
      key: '2026-01-03#x',
      taskId: 'x',
      date: '2026-01-03',
      status: 'completed',
      at: 1000,
      title: 'مهمة',
      type: 'study',
      minutes: 60,
    });
    const reloaded = await loadDatabase();
    expect(reloaded.overrides).toHaveLength(1);
    expect(reloaded.overrides[0].status).toBe('completed');
  });

  it('يستبدل كل البيانات عند الاستيراد', async () => {
    await loadDatabase();
    const custom = [sampleTask('imported-1', 'مستوردة')];
    await replaceDatabase({
      tasks: custom,
      settings: { ...DEFAULT_SETTINGS, theme: 'light' },
      overrides: [],
    });
    const reloaded = await loadDatabase();
    expect(reloaded.tasks).toHaveLength(1);
    expect(reloaded.tasks[0].title).toBe('مستوردة');
    expect(reloaded.settings.theme).toBe('light');
  });

  it('يعيد ضبط الجدول إلى النسخة الافتراضية', async () => {
    await loadDatabase();
    await replaceTasksInDb([]);
    const data = await resetDatabase();
    expect(data.tasks.length).toBe(buildDefaultTasks().length);
    const reloaded = await loadDatabase();
    expect(reloaded.tasks.length).toBe(data.tasks.length);
    expect(reloaded.overrides).toEqual([]);
  });
});
