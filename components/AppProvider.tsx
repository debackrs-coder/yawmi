'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  AccountActionInput,
  AppSettings,
  BackupFile,
  PauseState,
  Task,
  TaskOverride,
  TaskType,
} from '@/lib/types';
import { DEFAULT_SETTINGS } from '@/lib/types';
import {
  buildOccurrences,
  computeSnapshot,
  copyDayTasks,
  occurrenceKey,
  taskDurationMinutes,
  type Occurrence,
  type Snapshot,
} from '@/lib/schedule';
import {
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
import { createBackup, parseBackupJson } from '@/lib/backup';
import {
  collectDueNotifications,
  showNotification,
  upcomingNotifications,
} from '@/lib/notifications';
import { PUSH_HORIZON_MS, PUSH_LEAD_MS, pushEnabled, syncReminders } from '@/lib/push';
import { playSound, unlockAudio, vibrate } from '@/lib/sound';
import {
  backupForSync,
  deleteAccount,
  dirtyAt,
  fetchAccountEmail,
  fetchRemoteData,
  lastSyncAt,
  loginAccount,
  logoutAccount,
  markDirty,
  markSynced,
  pushData,
  registerAccount,
  type SyncStatus,
} from '@/lib/sync';
import { DAY_MS, dateKey, uid } from '@/lib/time';

export type NewTaskInput = Omit<Task, 'id' | 'createdAt' | 'updatedAt'>;

interface AppContextValue {
  ready: boolean;
  error: string | null;
  now: number;
  tasks: Task[];
  settings: AppSettings;
  overrides: TaskOverride[];
  pause: PauseState | null;
  snapshot: Snapshot;
  createTask: (input: NewTaskInput) => Promise<Task>;
  updateTask: (task: Task) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  completeOccurrence: (occ: Occurrence) => Promise<void>;
  skipOccurrence: (occ: Occurrence) => Promise<void>;
  postponeOccurrence: (occ: Occurrence, minutes?: number) => Promise<void>;
  pauseOccurrence: (occ: Occurrence) => Promise<void>;
  resumeOccurrence: () => Promise<void>;
  copyDay: (sourceDay: number, targetDays: number[]) => Promise<number>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  resetSchedule: () => Promise<void>;
  getBackup: () => BackupFile;
  importBackup: (text: string) => Promise<{ ok: boolean; error?: string }>;
  accountEmail: string | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number;
  accountBusy: boolean;
  register: (input: AccountActionInput) => Promise<{ ok: boolean; error?: string }>;
  login: (input: AccountActionInput) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  deleteMyAccount: (password: string) => Promise<{ ok: boolean; error?: string }>;
  syncNow: () => Promise<void>;
  notify: (message: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const EMPTY_SNAPSHOT: Snapshot = {
  now: 0,
  current: null,
  next: null,
  nextBreak: null,
  todayOccurrences: [],
  remainingMs: null,
  progress: 0,
  freeUntilNextMs: null,
  dayProgress: { done: 0, total: 0, percent: 0 },
  isPaused: false,
};

const FIRED_KEY = 'yawmi-notified-keys';

function readFired(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}') as Record<string, number>;
    const cutoff = Date.now() - 2 * DAY_MS;
    const entries = Object.entries(raw).filter(([, ts]) => ts >= cutoff);
    if (entries.length !== Object.keys(raw).length) {
      localStorage.setItem(FIRED_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
    return new Set(entries.map(([k]) => k));
  } catch {
    return new Set();
  }
}

function writeFired(keys: Set<string>): void {
  if (typeof localStorage === 'undefined') return;
  const cutoff = Date.now() - 2 * DAY_MS;
  const current = JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}') as Record<string, number>;
  const next: Record<string, number> = {};
  for (const [k, ts] of Object.entries(current)) if (ts >= cutoff) next[k] = ts;
  const stamp = Date.now();
  for (const k of keys) if (!next[k]) next[k] = stamp;
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(next));
  } catch {
    /* التخزين ممتلئ أو محظور — لا نوقف التطبيق */
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [overrides, setOverrides] = useState<TaskOverride[]>([]);
  const [pause, setPause] = useState<PauseState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const firedRef = useRef<Set<string>>(new Set());
  const readyRef = useRef(false);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('off');
  const [lastSyncedAt, setLastSyncedAt] = useState(0);
  const [accountBusy, setAccountBusy] = useState(false);
  const dataRef = useRef({ tasks, settings, overrides });
  const syncTimer = useRef(0);
  const syncInFlight = useRef(false);
  const loggedInRef = useRef(false);

  // الساعة الحية: كل العدادات مشتقة من الوقت الفعلي للجهاز.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    const onVisible = () => tick();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadDatabase()
      .then((data) => {
        if (cancelled) return;
        setTasks(data.tasks);
        setSettings(data.settings);
        setOverrides(data.overrides);
        setPause(data.pause);
        setReady(true);
        readyRef.current = true;
        firedRef.current = readFired();
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? `تعذر تحميل البيانات المحلية: ${err.message}`
            : 'تعذر تحميل البيانات المحلية.',
        );
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  // مرجع حي لأحدث البيانات، لاستخدامه في أعمال المزامنة المؤجلة.
  useEffect(() => {
    dataRef.current = { tasks, settings, overrides };
  }, [tasks, settings, overrides]);

  const pushCurrentData = useCallback(async () => {
    if (!loggedInRef.current || syncInFlight.current) return;
    syncInFlight.current = true;
    setSyncStatus('syncing');
    try {
      const at = await pushData(
        backupForSync(createBackup(dataRef.current.tasks, dataRef.current.settings, dataRef.current.overrides)),
      );
      setLastSyncedAt(at);
      setSyncStatus('synced');
    } catch {
      setSyncStatus('error');
    } finally {
      syncInFlight.current = false;
    }
  }, []);

  const scheduleSync = useCallback(() => {
    if (!loggedInRef.current) return;
    markDirty();
    window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => void pushCurrentData(), 800);
  }, [pushCurrentData]);

  // عند فتح التطبيق: إن وجد حساب مسجل، نسحب أحدث نسخة من الخادم ونعرضها.
  // إن اختلفت البيانات المحلية الأحدث عن الخادم (تعديلات بلا اتصال)، نرفع نسختنا بدل فقدانها.
  const applyRemoteIfNewer = useCallback(async () => {
    const remote = await fetchRemoteData();
    if (!remote.data) return;
    const remoteAt = remote.updatedAt ?? 0;
    const localDirty = dirtyAt();
    const last = lastSyncAt();
    if (remoteAt > last && remoteAt >= localDirty) {
      const data = remote.data;
      await replaceDatabase({ tasks: data.tasks, settings: data.settings, overrides: data.overrides });
      setTasks(data.tasks.slice().sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title)));
      setSettings(data.settings);
      setOverrides(data.overrides);
      setPause(null);
      markSynced(remoteAt);
      setLastSyncedAt(remoteAt);
      setSyncStatus('synced');
    } else if (localDirty > last) {
      await pushCurrentData();
    } else {
      setSyncStatus('synced');
      setLastSyncedAt(last);
    }
  }, [pushCurrentData]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      const email = await fetchAccountEmail();
      if (cancelled || !email) return;
      loggedInRef.current = true;
      setAccountEmail(email);
      setLastSyncedAt(lastSyncAt());
      setSyncStatus('syncing');
      try {
        await applyRemoteIfNewer();
      } catch {
        if (!cancelled) setSyncStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, applyRemoteIfNewer]);

  useEffect(() => {
    if (!ready || !accountEmail) return;
    scheduleSync();
  }, [ready, accountEmail, tasks, settings, overrides, scheduleSync]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3200);
  }, []);

  const showError = useCallback((err: unknown) => {
    const message =
      err instanceof Error ? err.message : 'حدث خطأ غير متوقع في التخزين المحلي.';
    setError(message);
  }, []);

  const snapshot = useMemo(() => {
    if (!ready || !now) return EMPTY_SNAPSHOT;
    return computeSnapshot({ tasks, overrides, now, pause });
  }, [ready, now, tasks, overrides, pause]);

  // يفتح الصوت والاهتزاز بعد أول تفاعل، لأن الهواتف تمنعهما قبل ذلك.
  useEffect(() => {
    const unlock = () => unlockAudio(settings);
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, [settings]);

  // تنبيهات أثناء فتح التطبيق فقط. التنبيهات الخلفية تحتاج Push من خادم.
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      const occurrences = buildOccurrences(
        tasks,
        Date.now() - 60 * 60_000,
        Date.now() + 2 * 60 * 60_000,
        overrides,
      );
      const due = collectDueNotifications(
        occurrences,
        Date.now(),
        settings,
        firedRef.current,
      );
      if (!due.length) return;
      writeFired(firedRef.current);
      for (const item of due) {
        if (document.visibilityState === 'visible') {
          playSound(settings);
          vibrate(settings);
        }
        void showNotification(item.title, {
          body: item.body,
          tag: item.tag,
          dir: 'rtl',
          lang: 'ar',
          vibrate: settings.vibration ? [120, 80, 120] : undefined,
        });
      }
    };
    check();
    const id = window.setInterval(check, 10_000);
    return () => window.clearInterval(id);
  }, [ready, tasks, overrides, settings]);

  // إشعارات الخادم: نرسل التنبيهات القادمة إلى الخادم لتعمل والتطبيق مغلق.
  useEffect(() => {
    if (!ready || !pushEnabled()) return;
    let timer = 0;
    const sync = () => {
      const from = Date.now();
      const occurrences = buildOccurrences(tasks, from, from + PUSH_HORIZON_MS, overrides);
      const items = upcomingNotifications(occurrences, settings, from, from + PUSH_HORIZON_MS, PUSH_LEAD_MS);
      void syncReminders(items);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 2000);
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener('online', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      window.removeEventListener('online', schedule);
    };
  }, [ready, tasks, overrides, settings]);

  const createTask = useCallback(
    async (input: NewTaskInput) => {
      const stamp = Date.now();
      const task: Task = {
        ...input,
        id: uid(),
        createdAt: stamp,
        updatedAt: stamp,
      };
      setTasks((prev) =>
        [...prev, task].sort(
          (a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title),
        ),
      );
      try {
        await saveTaskToDb(task);
      } catch (err) {
        showError(err);
      }
      return task;
    },
    [showError],
  );

  const updateTask = useCallback(
    async (task: Task) => {
      const updated = { ...task, updatedAt: Date.now() };
      setTasks((prev) =>
        prev
          .map((t) => (t.id === task.id ? updated : t))
          .sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title)),
      );
      try {
        await saveTaskToDb(updated);
      } catch (err) {
        showError(err);
      }
    },
    [showError],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      try {
        await deleteTaskFromDb(id);
      } catch (err) {
        showError(err);
      }
    },
    [showError],
  );

  const persistOverride = useCallback(
    async (override: TaskOverride) => {
      setOverrides((prev) => {
        const others = prev.filter((o) => o.key !== override.key);
        return [...others, override];
      });
      try {
        await saveOverrideToDb(override);
      } catch (err) {
        showError(err);
      }
    },
    [showError],
  );

  const baseOverride = useCallback(
    (occ: Occurrence): TaskOverride => ({
      key: occ.key,
      taskId: occ.taskId,
      date: occ.anchorDate,
      title: occ.task.title,
      type: occ.task.type,
      minutes: taskDurationMinutes(occ.task),
      postponeMinutes: occ.postponeMinutes || undefined,
      extendMs: occ.extendMs || undefined,
    }),
    [],
  );

  const completeOccurrence = useCallback(
    async (occ: Occurrence) => {
      const stamp = Date.now();
      const planned = taskDurationMinutes(occ.task);
      const elapsed = Math.max(1, Math.round((stamp - occ.startMs) / 60_000));
      const minutes = Math.max(1, Math.min(planned, elapsed));
      await persistOverride({
        ...baseOverride(occ),
        status: 'completed',
        at: stamp,
        minutes,
      });
      await savePauseToDb(null).catch(showError);
      setPause(null);
      notify(`أُنجزت: ${occ.task.title}`);
    },
    [baseOverride, notify, persistOverride, showError],
  );

  const skipOccurrence = useCallback(
    async (occ: Occurrence) => {
      await persistOverride({
        ...baseOverride(occ),
        status: 'skipped',
        at: Date.now(),
        minutes: taskDurationMinutes(occ.task),
      });
      await savePauseToDb(null).catch(showError);
      setPause(null);
      notify(`تم تخطي: ${occ.task.title}`);
    },
    [baseOverride, notify, persistOverride, showError],
  );

  const postponeOccurrence = useCallback(
    async (occ: Occurrence, minutes = 10) => {
      const current = overrides.find((o) => o.key === occ.key);
      const nextPostpone = Math.max(0, (current?.postponeMinutes ?? occ.postponeMinutes) + minutes);
      await persistOverride({
        ...baseOverride(occ),
        ...current,
        status: current?.status,
        postponeMinutes: nextPostpone,
        minutes: taskDurationMinutes(occ.task),
      });
      notify(`تم تأجيل "${occ.task.title}" ${minutes} دقائق`);
    },
    [baseOverride, notify, overrides, persistOverride],
  );

  const pauseOccurrence = useCallback(
    async (occ: Occurrence) => {
      const next: PauseState = { key: occ.key, pausedAt: Date.now() };
      setPause(next);
      try {
        await savePauseToDb(next);
      } catch (err) {
        showError(err);
      }
      notify(`إيقاف مؤقت: ${occ.task.title}`);
    },
    [notify, showError],
  );

  const resumeOccurrence = useCallback(async () => {
    if (!pause) {
      notify('لا توجد مهمة موقوفة.');
      return;
    }
    const pausedAt = pause.pausedAt;
    const stamp = Date.now();
    const extra = Math.max(0, stamp - pausedAt);
    const occ = buildOccurrences(
      tasks,
      pausedAt - DAY_MS,
      stamp + DAY_MS,
      overrides,
    ).find((o) => o.key === pause.key);
    if (occ) {
      const existing = overrides.find((o) => o.key === occ.key);
      await persistOverride({
        ...baseOverride(occ),
        ...existing,
        extendMs: (existing?.extendMs ?? occ.extendMs ?? 0) + extra,
        minutes: taskDurationMinutes(occ.task),
      });
    }
    setPause(null);
    try {
      await savePauseToDb(null);
    } catch (err) {
      showError(err);
    }
    notify('تم استئناف المهمة.');
  }, [baseOverride, notify, overrides, pause, persistOverride, showError, tasks]);

  const copyDay = useCallback(
    async (sourceDay: number, targetDays: number[]) => {
      const next = copyDayTasks(tasks, sourceDay, targetDays);
      setTasks(next);
      try {
        await replaceTasksInDb(next);
      } catch (err) {
        showError(err);
      }
      return next.length;
    },
    [showError, tasks],
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      try {
        await saveSettingsToDb(next);
      } catch (err) {
        showError(err);
      }
    },
    [settings, showError],
  );

  const resetSchedule = useCallback(async () => {
    try {
      const data = await resetDatabase();
      setTasks(data.tasks);
      setSettings(data.settings);
      setOverrides([]);
      setPause(null);
      notify('أُعيد ضبط الجدول إلى الوضع الافتراضي.');
    } catch (err) {
      showError(err);
    }
  }, [notify, showError]);

  const getBackup = useCallback(
    () => createBackup(tasks, settings, overrides),
    [tasks, settings, overrides],
  );

  const importBackup = useCallback(
    async (text: string) => {
      const result = parseBackupJson(text);
      if (!result.ok || !result.data) {
        return { ok: false, error: result.error ?? 'نسخة احتياطية غير صالحة.' };
      }
      try {
        await replaceDatabase({
          tasks: result.data.tasks,
          settings: result.data.settings,
          overrides: result.data.overrides,
        });
        setTasks(
          result.data.tasks
            .slice()
            .sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title)),
        );
        setSettings(result.data.settings);
        setOverrides(result.data.overrides);
        setPause(null);
        notify('تم استيراد النسخة الاحتياطية بنجاح.');
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'فشل حفظ النسخة المستوردة.',
        };
      }
    },
    [notify],
  );

  const activateWithRemote = useCallback(
    async (message: string): Promise<{ ok: boolean }> => {
      try {
        const remote = await fetchRemoteData();
        if (remote.data) {
          const data = remote.data;
          if (dirtyAt() > Math.max(lastSyncAt(), remote.updatedAt ?? 0)) {
            // تعديلات محلية أحدث من الخادم: نحتفظ بها ونرفعها بدل الاستبدال.
            await pushCurrentData();
          } else {
            await replaceDatabase({ tasks: data.tasks, settings: data.settings, overrides: data.overrides });
            setTasks(data.tasks.slice().sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title)));
            setSettings(data.settings);
            setOverrides(data.overrides);
            setPause(null);
            const at = remote.updatedAt ?? Date.now();
            markSynced(at);
            setLastSyncedAt(at);
            setSyncStatus('synced');
          }
        } else {
          await pushCurrentData();
        }
        notify(message);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false };
      }
    },
    [notify, pushCurrentData],
  );

  const register = useCallback(
    async (input: AccountActionInput) => {
      setAccountBusy(true);
      try {
        const email = await registerAccount(input.email, input.password);
        loggedInRef.current = true;
        setAccountEmail(email);
        const result = await activateWithRemote('أُنشئ الحساب وبدأت المزامنة.');
        return result.ok ? { ok: true } : { ok: false, error: 'سُجّل الدخول لكن تعذّرت المزامنة الأولى.' };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'تعذّر إنشاء الحساب.' };
      } finally {
        setAccountBusy(false);
      }
    },
    [activateWithRemote],
  );

  const login = useCallback(
    async (input: AccountActionInput) => {
      setAccountBusy(true);
      try {
        const email = await loginAccount(input.email, input.password);
        loggedInRef.current = true;
        setAccountEmail(email);
        const result = await activateWithRemote('تم تسجيل الدخول وتمت المزامنة.');
        return result.ok ? { ok: true } : { ok: false, error: 'سُجّل الدخول لكن تعذّرت المزامنة الأولى.' };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'تعذّر تسجيل الدخول.' };
      } finally {
        setAccountBusy(false);
      }
    },
    [activateWithRemote],
  );

  const logout = useCallback(async () => {
    await logoutAccount();
    loggedInRef.current = false;
    setAccountEmail(null);
    setSyncStatus('off');
    setLastSyncedAt(0);
    notify('تم تسجيل الخروج. بقيت البيانات المحلية على هذا الجهاز.');
  }, [notify]);

  const deleteMyAccount = useCallback(
    async (password: string) => {
      setAccountBusy(true);
      try {
        await deleteAccount(password);
        loggedInRef.current = false;
        setAccountEmail(null);
        setSyncStatus('off');
        setLastSyncedAt(0);
        notify('حُذف الحساب نهائيًا من الخادم. بقيت بيانات هذا الجهاز محليًا.');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'تعذّر حذف الحساب.' };
      } finally {
        setAccountBusy(false);
      }
    },
    [notify],
  );

  const syncNow = useCallback(async () => {
    if (!loggedInRef.current) return;
    setSyncStatus('syncing');
    try {
      await pushCurrentData();
    } catch {
      setSyncStatus('error');
    }
  }, [pushCurrentData]);

  const value: AppContextValue = {
    ready,
    error,
    now,
    tasks,
    settings,
    overrides,
    pause,
    snapshot,
    createTask,
    updateTask,
    deleteTask,
    completeOccurrence,
    skipOccurrence,
    postponeOccurrence,
    pauseOccurrence,
    resumeOccurrence,
    copyDay,
    updateSettings,
    resetSchedule,
    getBackup,
    importBackup,
    accountEmail,
    syncStatus,
    lastSyncedAt,
    accountBusy,
    register,
    login,
    logout,
    deleteMyAccount,
    syncNow,
    notify,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      {error ? (
        <div className="fixed bottom-24 left-1/2 z-50 w-[92%] max-w-md -translate-x-1/2 rounded-2xl border border-red-400/40 bg-red-950/80 px-4 py-3 text-sm text-red-100 shadow-lg backdrop-blur sm:bottom-6">
          {error}
          <button
            type="button"
            className="mr-3 underline"
            onClick={() => setError(null)}
          >
            إغلاق
          </button>
        </div>
      ) : null}
      {toast ? (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 w-[92%] max-w-md -translate-x-1/2 rounded-2xl border border-cyan-300/30 bg-slate-900/90 px-4 py-3 text-center text-sm text-cyan-50 shadow-xl backdrop-blur sm:bottom-6"
        >
          {toast}
        </div>
      ) : null}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export const TASK_TYPE_NAMES: Record<TaskType, string> = {
  study: 'مذاكرة',
  review: 'مراجعة',
  work: 'عمل',
  freelance: 'عمل حر',
  break: 'راحة',
  quran: 'قرآن',
  other: 'أخرى',
};

export { dateKey, occurrenceKey };
