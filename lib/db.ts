import type { AppSettings, PauseState, Task, TaskOverride } from './types';
import { DEFAULT_SETTINGS } from './types';
import { buildDefaultTasks } from './defaultData';

const DB_NAME = 'yawmi-db';
const DB_VERSION = 1;

const STORES = {
  tasks: 'tasks',
  overrides: 'overrides',
  settings: 'settings',
  meta: 'meta',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB غير متاح في هذه البيئة.'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.tasks)) {
          db.createObjectStore(STORES.tasks, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.overrides)) {
          db.createObjectStore(STORES.overrides, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings);
        }
        if (!db.objectStoreNames.contains(STORES.meta)) {
          db.createObjectStore(STORES.meta);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => reject(req.error ?? new Error('فشل فتح قاعدة البيانات.'));
    });
  }
  return dbPromise;
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('خطأ في IndexedDB.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('فشلت معاملة قاعدة البيانات.'));
    tx.onabort = () => reject(tx.error ?? new Error('أُلغيت معاملة قاعدة البيانات.'));
  });
}

async function getAll<T>(store: string): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(store, 'readonly');
  return promisify(tx.objectStore(store).getAll() as IDBRequest<T[]>);
}

async function getValue<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(store, 'readonly');
  return promisify(tx.objectStore(store).get(key) as IDBRequest<T | undefined>);
}

async function putValue(store: string, value: unknown, key?: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  if (key === undefined) os.put(value);
  else os.put(value, key);
  await txDone(tx);
}

async function deleteValue(store: string, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await txDone(tx);
}

async function clearStore(store: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  await txDone(tx);
}

async function putMany(store: string, values: unknown[]): Promise<void> {
  if (!values.length) return;
  const db = await openDatabase();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const value of values) os.put(value);
  await txDone(tx);
}

export interface LoadedData {
  tasks: Task[];
  settings: AppSettings;
  overrides: TaskOverride[];
  pause: PauseState | null;
}

const SEEDED_KEY = 'seeded';
const PAUSE_KEY = 'pause';

/** يحمّل البيانات، ويزرع الجدول الافتراضي في أول تشغيل فقط. */
export async function loadDatabase(): Promise<LoadedData> {
  await openDatabase();
  const seeded = await getValue<boolean>(STORES.meta, SEEDED_KEY);
  let settings = await getValue<AppSettings>(STORES.settings, 'app');
  let overrides = await getAll<TaskOverride>(STORES.overrides);
  let pause = (await getValue<PauseState>(STORES.meta, PAUSE_KEY)) ?? null;
  let tasks = await getAll<Task>(STORES.tasks);

  if (!seeded) {
    const defaults = buildDefaultTasks();
    await putMany(STORES.tasks, defaults);
    settings = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
    await putValue(STORES.settings, settings, 'app');
    await putValue(STORES.meta, true, SEEDED_KEY);
    tasks = defaults;
    overrides = [];
    pause = null;
    await clearStore(STORES.overrides);
    await deleteValue(STORES.meta, PAUSE_KEY);
  }

  if (!settings) {
    settings = { ...DEFAULT_SETTINGS };
    await putValue(STORES.settings, settings, 'app');
  }

  tasks.sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
  return { tasks, settings, overrides, pause };
}

export async function saveTaskToDb(task: Task): Promise<void> {
  await putValue(STORES.tasks, task);
}

export async function deleteTaskFromDb(id: string): Promise<void> {
  await deleteValue(STORES.tasks, id);
}

export async function replaceTasksInDb(tasks: Task[]): Promise<void> {
  await clearStore(STORES.tasks);
  await putMany(STORES.tasks, tasks);
}

export async function saveSettingsToDb(settings: AppSettings): Promise<void> {
  await putValue(STORES.settings, settings, 'app');
}

export async function saveOverrideToDb(override: TaskOverride): Promise<void> {
  await putValue(STORES.overrides, override);
}

export async function saveOverridesToDb(overrides: TaskOverride[]): Promise<void> {
  await clearStore(STORES.overrides);
  await putMany(STORES.overrides, overrides);
}

export async function savePauseToDb(pause: PauseState | null): Promise<void> {
  if (pause) await putValue(STORES.meta, pause, PAUSE_KEY);
  else await deleteValue(STORES.meta, PAUSE_KEY);
}

export async function clearRuntimeInDb(): Promise<void> {
  await clearStore(STORES.overrides);
  await deleteValue(STORES.meta, PAUSE_KEY);
  await putValue(STORES.meta, true, SEEDED_KEY);
}

/** إعادة ضبط الجدول: يحذف المهام والتشغيل ويعيد الجدول الافتراضي. */
export async function resetDatabase(): Promise<LoadedData> {
  await openDatabase();
  await clearStore(STORES.tasks);
  await clearStore(STORES.overrides);
  await deleteValue(STORES.meta, PAUSE_KEY);
  const defaults = buildDefaultTasks();
  await putMany(STORES.tasks, defaults);
  const settings = (await getValue<AppSettings>(STORES.settings, 'app')) ?? {
    ...DEFAULT_SETTINGS,
  };
  await putValue(STORES.settings, settings, 'app');
  await putValue(STORES.meta, true, SEEDED_KEY);
  return {
    tasks: defaults.slice().sort((a, b) => a.start.localeCompare(b.start)),
    settings,
    overrides: [],
    pause: null,
  };
}

/** استبدال كامل البيانات (استيراد نسخة احتياطية). */
export async function replaceDatabase(data: {
  tasks: Task[];
  settings: AppSettings;
  overrides: TaskOverride[];
}): Promise<void> {
  await openDatabase();
  await clearStore(STORES.tasks);
  await clearStore(STORES.overrides);
  await deleteValue(STORES.meta, PAUSE_KEY);
  await putMany(STORES.tasks, data.tasks);
  await putMany(STORES.overrides, data.overrides);
  await putValue(STORES.settings, data.settings, 'app');
  await putValue(STORES.meta, true, SEEDED_KEY);
}

/** للاختبارات فقط: إغلاق وحذف قاعدة البيانات. */
export async function deleteDatabaseForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise.catch(() => null);
    db?.close();
  }
  dbPromise = null;
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}
