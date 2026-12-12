'use client';

import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import Icon from '@/components/Icon';
import InstallButton from '@/components/InstallButton';
import { PageHeader, PageLoading, SectionCard, Toggle } from '@/components/Ui';
import { backupFileName } from '@/lib/backup';
import { excelFileName, monthRows, parseScheduleRows, weekRows } from '@/lib/excel';
import { TYPE_META } from '@/lib/taskOptions';
import { buildXlsx, readXlsx } from '@/lib/xlsx';
import { requestNotificationPermission, upcomingNotifications } from '@/lib/notifications';
import {
  PUSH_HORIZON_MS,
  PUSH_LEAD_MS,
  disablePush,
  enablePush,
  pushState,
  sendTestPush,
  syncReminders,
  type PushState,
} from '@/lib/push';
import { buildOccurrences } from '@/lib/schedule';
import { playSound, previewCustomSound, stopSound, vibrate } from '@/lib/sound';
import type { AppSettings } from '@/lib/types';


function AccountSection() {
  const app = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteWord, setDeleteWord] = useState('');
  const [deleteMessage, setDeleteMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const submitDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      setDeleteMessage({ ok: false, text: 'أدخل كلمة المرور لتأكيد الحذف.' });
      return;
    }
    if (deleteWord.trim() !== 'حذف') {
      setDeleteMessage({ ok: false, text: 'اكتب «حذف» في خانة التأكيد.' });
      return;
    }
    setDeleteBusy(true);
    setDeleteMessage(null);
    const result = await app.deleteMyAccount(deletePassword);
    setDeleteBusy(false);
    if (result.ok) {
      setShowDeleteConfirm(false);
      setDeletePassword('');
      setDeleteWord('');
      setMessage({ ok: true, text: 'حُذف الحساب نهائيًا من الخادم.' });
    } else {
      setDeleteMessage({ ok: false, text: result.error ?? 'تعذّر حذف الحساب.' });
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setMessage({ ok: false, text: 'أدخل البريد الإلكتروني.' });
      return;
    }
    if (password.length < 8) {
      setMessage({ ok: false, text: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' });
      return;
    }
    const result =
      mode === 'register'
        ? await app.register({ email: cleanEmail, password })
        : await app.login({ email: cleanEmail, password });
    setMessage({
      ok: result.ok,
      text: result.ok
        ? 'تم تسجيل الدخول وبدأت مزامنة بياناتك.'
        : result.error ?? 'تعذر إتمام العملية.',
    });
    if (result.ok) setPassword('');
  };

  if (app.accountEmail) {
    return (
      <SectionCard title="الحساب والمزامنة" icon="download">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Icon name="check" size={16} className="text-emerald-300" />
          مسجّل بصفتك <b dir="ltr">{app.accountEmail}</b>
        </p>
        <p className="mt-2 text-xs muted">
          {app.syncStatus === 'syncing'
            ? 'جارٍ حفظ بياناتك في الخادم…'
            : app.syncStatus === 'error'
              ? 'تعذّرت المزامنة الأخيرة. ستُعاد المحاولة تلقائيًا عند أي تعديل أو فتح التطبيق.'
              : app.lastSyncedAt
                ? `آخر مزامنة: ${new Date(app.lastSyncedAt).toLocaleString('ar-EG')}`
                : 'مُزامَن مع الخادم.'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={() => void app.syncNow()} disabled={app.accountBusy || app.syncStatus === 'syncing'}>
            <Icon name="refresh" size={16} />
            مزامنة الآن
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void app.logout()} disabled={app.accountBusy}>
            تسجيل الخروج
          </button>
        </div>
        <p className="mt-3 text-[11px] muted">
          تُحفظ المهام والإعدادات وسجل الإنجاز تلقائيًا في حسابك بعد كل تعديل، وتعود عند فتح التطبيق من أي جهاز.
        </p>
        <div className="mt-4 border-t border-rose-300/15 pt-3">
          <p className="text-sm font-semibold text-rose-200">حذف الحساب نهائيًا</p>
          <p className="mt-1 text-xs muted">
            يحذف حسابك وبياناتك المزامَنة وجميع جلساتك من الخادم. لا يمكن التراجع. تبقى نسخة البيانات على هذا الجهاز فقط.
          </p>
          {!showDeleteConfirm ? (
            <button
              type="button"
              className="btn btn-danger mt-3 !text-xs"
              onClick={() => {
                setDeleteMessage(null);
                setShowDeleteConfirm(true);
              }}
            >
              حذف حسابي نهائيًا
            </button>
          ) : (
            <form onSubmit={(e) => void submitDelete(e)} className="mt-3 space-y-3">
              <div>
                <label htmlFor="delete-account-password" className="label">كلمة المرور</label>
                <input
                  id="delete-account-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="field"
                  dir="ltr"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="delete-account-word" className="label">اكتب «حذف» للتأكيد</label>
                <input
                  id="delete-account-word"
                  type="text"
                  required
                  className="field"
                  value={deleteWord}
                  onChange={(e) => setDeleteWord(e.target.value)}
                />
              </div>
              {deleteMessage ? (
                <p className="mt-2 rounded-xl border border-rose-300/30 bg-rose-300/10 px-3 py-2 text-xs text-rose-100" role="alert">
                  {deleteMessage.text}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="btn btn-danger !text-xs" disabled={deleteBusy}>
                  {deleteBusy ? 'جارٍ الحذف…' : 'نعم، احذف حسابي نهائيًا'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !text-xs"
                  disabled={deleteBusy}
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setDeletePassword('');
                    setDeleteWord('');
                    setDeleteMessage(null);
                  }}
                >
                  إلغاء
                </button>
              </div>
            </form>
          )}
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard title="الحساب والمزامنة" icon="download">
      <p className="text-xs muted">
        سجّل بالبريد وكلمة المرور لتُحفظ بياناتك في الخادم وتُزامَن بين الأجهزة. بدون حساب تبقى البيانات على هذا الجهاز فقط.
      </p>
      <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-3">
        <div>
          <label htmlFor="account-email" className="label">البريد الإلكتروني</label>
          <input
            id="account-email"
            type="email"
            autoComplete="email"
            required
            className="field"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </div>
        <div>
          <label htmlFor="account-password" className="label">كلمة المرور</label>
          <input
            id="account-password"
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            required
            minLength={8}
            className="field"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="8 أحرف على الأقل"
          />
        </div>
        {message ? (
          <p
            className={`mt-2 rounded-xl border px-3 py-2 text-xs ${message.ok ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100' : 'border-rose-300/30 bg-rose-300/10 text-rose-100'}`}
            role="status"
          >
            {message.text}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-primary" disabled={app.accountBusy}>
            {app.accountBusy ? 'جارٍ…' : mode === 'register' ? 'إنشاء حساب وحفظ بياناتي' : 'تسجيل الدخول'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setMode((m) => (m === 'login' ? 'register' : 'login'));
              setMessage(null);
            }}
          >
            {mode === 'login' ? 'ليس لديك حساب؟ أنشئ حسابًا' : 'لديك حساب؟ سجّل الدخول'}
          </button>
        </div>
      </form>
    </SectionCard>
  );
}

export default function SettingsPage() {
  const app = useApp();
  const { ready, now, settings } = app;
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupMessage, setBackupMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [permission, setPermission] = useState<string>('');
  const toneRef = useRef<HTMLInputElement>(null);
  const [toneMessage, setToneMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pushStatus, setPushStatus] = useState<PushState>('off');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushTestBusy, setPushTestBusy] = useState(false);
  const [pushTestMessage, setPushTestMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const excelRef = useRef<HTMLInputElement>(null);
  const [excelMessage, setExcelMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void pushState().then((state) => {
      if (!cancelled) setPushStatus(state);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready || !now) return <PageLoading label="نحمّل الإعدادات…" />;

  const PUSH_LABELS: Record<PushState, string> = {
    on: 'مفعّل',
    off: 'غير مفعّل',
    denied: 'مرفوض من المتصفح',
    unsupported: 'غير مدعوم في هذا المتصفح',
  };

  const syncPushReminders = async () => {
    const from = Date.now();
    const occurrences = buildOccurrences(app.tasks, from, from + PUSH_HORIZON_MS, app.overrides);
    await syncReminders(
      upcomingNotifications(occurrences, settings, from, from + PUSH_HORIZON_MS, PUSH_LEAD_MS),
    );
  };

  const turnPushOn = async () => {
    setPushBusy(true);
    const state = await enablePush();
    setPushStatus(state);
    setPushBusy(false);
    if (state === 'on') {
      await syncPushReminders();
      app.notify('تم تشغيل إشعارات الخادم.');
    } else if (state === 'denied') {
      app.notify('رفض المتصفح صلاحية الإشعارات.');
    } else {
      app.notify('تعذر تشغيل إشعارات الخادم.');
    }
  };

  const turnPushOff = async () => {
    await disablePush();
    setPushStatus('off');
    app.notify('تم إيقاف إشعارات الخادم.');
  };

  const sendTestNotification = async () => {
    setPushTestBusy(true);
    const result = await sendTestPush();
    setPushTestBusy(false);
    setPushTestMessage({ ok: result.ok, text: result.message });
    app.notify(result.message);
  };

  const set = (patch: Partial<AppSettings>) => void app.updateSettings(patch);

  const exportBackup = () => {
    const data = app.getBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = backupFileName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setBackupMessage({ ok: true, text: 'تم تنزيل النسخة الاحتياطية.' });
  };

  const importBackup = async (file: File) => {
    const text = await file.text();
    const result = await app.importBackup(text);
    setBackupMessage({
      ok: result.ok,
      text: result.ok ? 'تم استيراد النسخة الاحتياطية واستبدال البيانات.' : result.error ?? 'فشل الاستيراد.',
    });
  };

  const downloadSheet = (name: string, sheetName: string, rows: string[][]) => {
    const blob = buildXlsx(sheetName, rows);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const exportExcel = (kind: 'week' | 'month') => {
    const today = new Date();
    const rows =
      kind === 'week'
        ? weekRows(app.tasks, app.overrides, today)
        : monthRows(app.tasks, app.overrides, today.getFullYear(), today.getMonth());
    downloadSheet(excelFileName(kind, today), kind === 'week' ? 'الأسبوع' : 'الشهر', rows);
    setExcelMessage({
      ok: true,
      text: `صُدّر ${rows.length - 1} صفًا إلى ملف Excel.`,
    });
  };

  const importExcel = async (file: File) => {
    try {
      const rows = await readXlsx(file);
      const result = parseScheduleRows(rows);
      if (result.error) {
        setExcelMessage({ ok: false, text: result.error });
        return;
      }
      let created = 0;
      let updated = 0;
      let unchanged = 0;
      for (const item of result.tasks) {
        const matches = app.tasks.filter(
          (task) =>
            task.title === item.title &&
            task.start === item.start &&
            task.end === item.end &&
            task.type === item.type,
        );
        if (matches.length) {
          const covered = new Set(matches.flatMap((task) => task.days));
          const missing = item.days.filter((day) => !covered.has(day));
          if (!missing.length) {
            unchanged += 1;
            continue;
          }
          const target = matches[0];
          const days = [...new Set([...target.days, ...missing])].sort((a, b) => a - b);
          await app.updateTask({ ...target, days });
          updated += 1;
          continue;
        }
        const meta = TYPE_META[item.type] ?? TYPE_META.other;
        await app.createTask({
          title: item.title,
          type: item.type,
          days: item.days,
          start: item.start,
          end: item.end,
          color: meta.color,
          icon: meta.icon,
          notify: true,
          notifyBefore: settings.defaultNotifyBefore,
        });
        created += 1;
      }
      setExcelMessage({
        ok: true,
        text: `أُضيفت ${created} مهمة، وحُدّثت ${updated}، وبقيت ${unchanged} كما هي.`,
      });
    } catch (err) {
      setExcelMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر قراءة ملف Excel.',
      });
    }
  };

  const reset = () => {
    const first = window.confirm(
      'إعادة ضبط الجدول ستحذف كل المهام والتعديلات والإحصاءات المحلية وتعيد الجدول الافتراضي. متابعة؟',
    );
    if (!first) return;
    const second = window.confirm('تأكيد نهائي: لا يمكن التراجع عن إعادة الضبط. هل أنت متأكد؟');
    if (!second) return;
    void app.resetSchedule();
    setBackupMessage({ ok: true, text: 'أُعيد ضبط الجدول إلى الوضع الافتراضي.' });
  };

  const MAX_TONE_BYTES = 3 * 1024 * 1024;

  const pickTone = (file: File) => {
    if (!file.type.startsWith('audio/')) {
      setToneMessage({ ok: false, text: 'اختر ملفًا صوتيًا: mp3 أو m4a أو wav.' });
      return;
    }
    if (file.size > MAX_TONE_BYTES) {
      setToneMessage({ ok: false, text: 'حجم الملف أكبر من 3 ميغابايت. اختر ملفًا أصغر.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl.startsWith('data:audio/')) {
        setToneMessage({ ok: false, text: 'تعذر قراءة الملف الصوتي.' });
        return;
      }
      const name = file.name.replace(/\.[^.]+$/, '') || 'نغمة خاصة';
      set({ sound: 'custom', customSound: { name, dataUrl } });
      previewCustomSound(dataUrl);
      setToneMessage({ ok: true, text: `أُضيفت النغمة: ${name}` });
    };
    reader.onerror = () => setToneMessage({ ok: false, text: 'تعذر قراءة الملف.' });
    reader.readAsDataURL(file);
  };

  const removeTone = () => {
    stopSound();
    set({ sound: 'soft', customSound: null });
    setToneMessage({ ok: true, text: 'حُذفت النغمة. عاد الرنين إلى النغمة الهادئة.' });
  };

  const askPermission = async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      app.notify('تم تفعيل صلاحية التنبيهات.');
      set({ notifications: true });
    } else if (result === 'denied') {
      app.notify('رفض المتصفح صلاحية التنبيهات. فعّلها من إعدادات الموقع.');
    } else if (result === 'unsupported') {
      app.notify('هذا المتصفح لا يدعم التنبيهات.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl animate-fadeUp">
      <PageHeader
        title="الإعدادات"
        description="المظهر والتنبيهات والنسخ الاحتياطي — بياناتك محفوظة على جهازك وتُزامَن مع حسابك إن سجّلت الدخول."
      />

      <div className="space-y-4">
        <AccountSection />

        <SectionCard title="المظهر" icon="sun">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">وضع العرض</p>
              <p className="mt-0.5 text-xs muted">الداكن هو الافتراضي، والفاتح مريح للنهار.</p>
            </div>
            <div className="flex rounded-xl border border-white/10 bg-white/5 p-1">
              {(
                [
                  { value: 'dark', label: 'داكن', icon: 'moon' },
                  { value: 'light', label: 'فاتح', icon: 'sun' },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => set({ theme: option.value })}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    settings.theme === option.value
                      ? 'bg-white/10 text-cyan-200'
                      : 'text-slate-400'
                  }`}
                  aria-pressed={settings.theme === option.value}
                >
                  <Icon name={option.icon} size={14} />
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="الصوت والاهتزاز" icon="bell">
          <div className="space-y-4">
            <div>
              <label htmlFor="sound-select" className="label">
                صوت التنبيه
              </label>
              <div className="flex gap-2">
                <select
                  id="sound-select"
                  className="field"
                  value={settings.sound}
                  onChange={(e) => set({ sound: e.target.value as AppSettings['sound'] })}
                >
                  <option value="soft">نغمة هادئة</option>
                  <option value="bell">جرس</option>
                  <option value="chime">أجراس متتابعة</option>
                  <option value="custom" disabled={!settings.customSound}>
                    {settings.customSound ? `من الهاتف: ${settings.customSound.name}` : 'نغمة من الهاتف (لم تُضف بعد)'}
                  </option>
                  <option value="none">بلا صوت</option>
                </select>
                <button
                  type="button"
                  className="btn btn-ghost shrink-0"
                  onClick={() => playSound(settings)}
                  disabled={settings.sound === 'none'}
                >
                  تجربة
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-ghost !py-1.5 !text-xs"
                  onClick={() => toneRef.current?.click()}
                >
                  <Icon name="upload" size={14} />
                  اختيار نغمة من الهاتف
                </button>
                {settings.customSound ? (
                  <button type="button" className="btn btn-ghost !py-1.5 !text-xs" onClick={removeTone}>
                    حذف النغمة
                  </button>
                ) : null}
                <input
                  ref={toneRef}
                  type="file"
                  accept="audio/*"
                  aria-label="ملف نغمة من الهاتف"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) pickTone(file);
                    e.target.value = '';
                  }}
                />
              </div>
              <p className="mt-1 text-[11px] muted">
                ملف صوتي من الهاتف حتى 3 ميغابايت. يُحفظ داخل التطبيق على جهازك.
              </p>
              {toneMessage ? (
                <p
                  className={`mt-2 rounded-xl border px-3 py-2 text-xs ${
                    toneMessage.ok
                      ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
                      : 'border-rose-300/30 bg-rose-300/10 text-rose-100'
                  }`}
                  role="status"
                >
                  {toneMessage.text}
                </p>
              ) : null}
            </div>
            <div className="divider" />
            <Toggle
              checked={settings.vibration}
              onChange={(v) => set({ vibration: v })}
              label="الاهتزاز عند التنبيه"
              description="يعمل على الأجهزة المدعومة (معظم هواتف Android). لا يدعم iPhone الاهتزاز من المتصفح."
            />
            <button
              type="button"
              className="btn btn-ghost !py-1.5 !text-xs"
              onClick={() => vibrate(settings)}
            >
              تجربة الاهتزاز
            </button>
          </div>
        </SectionCard>

        <SectionCard title="التنبيهات" icon="bell">
          <div className="space-y-4">
            <Toggle
              checked={settings.notifications}
              onChange={(v) => {
                set({ notifications: v });
                if (v) void askPermission();
              }}
              label="تفعيل التنبيهات"
              description="قبل بدء المهمة، عند بدئها وانتهائها، وقبل الاستراحة."
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-ghost !py-1.5 !text-xs" onClick={() => void askPermission()}>
                <Icon name="bell" size={14} />
                طلب صلاحية الإشعارات
              </button>
              {permission ? (
                <span className="chip">
                  النتيجة: {permission === 'granted' ? 'مسموح' : permission === 'denied' ? 'مرفوض' : permission === 'unsupported' ? 'غير مدعوم' : 'بانتظار الموافقة'}
                </span>
              ) : null}
            </div>
            <div>
              <label htmlFor="notify-default" className="label">
                التنبيه المسبق الافتراضي (دقائق)
              </label>
              <input
                id="notify-default"
                type="number"
                min={0}
                max={120}
                className="field max-w-[10rem]"
                value={settings.defaultNotifyBefore}
                onChange={(e) => set({ defaultNotifyBefore: Number(e.target.value) || 0 })}
              />
              <p className="mt-1 text-[11px] muted">
                يُستخدم عند إضافة مهمة جديدة. كل مهمة تحتفظ بقيمة التنبيه الخاصة بها.
              </p>
            </div>
            <div className="divider" />
            <div>
              <p className="text-sm font-semibold">الإشعارات عند إغلاق التطبيق</p>
              <p className="mt-0.5 text-xs muted">
                يرسل الخادم التنبيه إلى هاتفك حتى لو كان التطبيق مغلقًا. يحتاج اتصالًا بالإنترنت.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-ghost !py-1.5 !text-xs"
                  onClick={() => void turnPushOn()}
                  disabled={pushBusy || pushStatus === 'on' || pushStatus === 'unsupported'}
                >
                  <Icon name="bell" size={14} />
                  تشغيل إشعارات الخادم
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !py-1.5 !text-xs"
                  onClick={() => void turnPushOff()}
                  disabled={pushStatus !== 'on'}
                >
                  إيقاف
                </button>
                <button
                  type="button"
                  className="btn btn-primary !py-1.5 !text-xs"
                  onClick={() => void sendTestNotification()}
                  disabled={pushTestBusy || pushStatus !== 'on'}
                >
                  <Icon name="bell" size={14} />
                  إرسال إشعار تجريبي الآن
                </button>
                <span className="chip">{PUSH_LABELS[pushStatus]}</span>
              </div>
              <p className="mt-2 text-[11px] muted">
                الرنين في هذه الحالة هو رنين الإشعارات الافتراضي في الهاتف، وليس النغمة المخصصة داخل
                التطبيق.
              </p>
              <p className="mt-1 text-[11px] muted">
                على iPhone: أضف التطبيق إلى الشاشة الرئيسية أولًا (iOS 16.4 أو أحدث).
              </p>
              <p className="mt-1 text-[11px] muted">
                يُرسل جدول الأسبوع القادم. افتح التطبيق مرة كل أسبوع لتجديده.
              </p>
              {pushTestMessage ? (
                <p
                  className={`mt-2 rounded-xl border px-3 py-2 text-xs ${
                    pushTestMessage.ok
                      ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
                      : 'border-rose-300/30 bg-rose-300/10 text-rose-100'
                  }`}
                  role="status"
                >
                  {pushTestMessage.text}
                </p>
              ) : null}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="النسخ الاحتياطي" icon="download">
          <p className="text-xs muted">
            صدّر بياناتك إلى ملف JSON، أو استعد نسخة سابقة. يتحقق التطبيق من صحة الملف قبل الاستيراد.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={exportBackup}>
              <Icon name="download" size={16} />
              تصدير نسخة احتياطية
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={16} />
              استيراد نسخة
            </button>
            <input
              ref={fileRef}
              type="file"
              aria-label="ملف النسخة الاحتياطية"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importBackup(file);
                e.target.value = '';
              }}
            />
          </div>
          {backupMessage ? (
            <p
              className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
                backupMessage.ok
                  ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
                  : 'border-rose-300/30 bg-rose-300/10 text-rose-100'
              }`}
              role="status"
            >
              {backupMessage.text}
            </p>
          ) : null}
          <p className="mt-3 text-[11px] muted">
            الاستيراد يستبدل كل المهام والإحصاءات الحالية بالنسخة المستوردة.
          </p>
        </SectionCard>

        <SectionCard title="Excel: الأسبوع والشهر" icon="download">
          <p className="text-xs muted">
            صدّر جدول أسبوع كامل أو شهر كامل إلى ملف Excel. يمكنك تعديل الملف ثم استيراده.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => exportExcel('week')}>
              <Icon name="download" size={16} />
              تصدير الأسبوع
            </button>
            <button type="button" className="btn btn-primary" onClick={() => exportExcel('month')}>
              <Icon name="download" size={16} />
              تصدير الشهر
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => excelRef.current?.click()}
            >
              <Icon name="upload" size={16} />
              استيراد من Excel
            </button>
            <input
              ref={excelRef}
              type="file"
              aria-label="ملف Excel للجدول"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importExcel(file);
                e.target.value = '';
              }}
            />
          </div>
          {excelMessage ? (
            <p
              className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
                excelMessage.ok
                  ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
                  : 'border-rose-300/30 bg-rose-300/10 text-rose-100'
              }`}
              role="status"
            >
              {excelMessage.text}
            </p>
          ) : null}
          <p className="mt-3 text-[11px] muted">
            الأعمدة: اليوم، التاريخ، البداية، النهاية، المهمة، النوع، الحالة. الاستيراد يضيف المهام
            الجديدة ويحدّث أيام المهام المتشابهة، ولا يحذف شيئًا. حالة الإنجاز لا تُستورد.
          </p>
        </SectionCard>

        <SectionCard title="التطبيق والتخزين" icon="download">
          <div className="space-y-4">
            <InstallButton />
            <div className="divider" />
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="muted">مكان البيانات</span>
              <span className="chip">
                <Icon name="check" size={12} />
                IndexedDB على جهازك + حسابك إن سجّلت الدخول
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="muted">الإصدار</span>
              <span className="chip">1.0.0</span>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="منطقة الخطر" icon="alert">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-rose-200">إعادة ضبط الجدول</p>
              <p className="mt-0.5 text-xs muted">
                يحذف المهام المعدّلة والإحصاءات ويعيد الجدول الافتراضي (بما فيه مواعيد تسميع القرآن).
              </p>
            </div>
            <button type="button" className="btn btn-danger" onClick={reset}>
              <Icon name="refresh" size={16} />
              إعادة الضبط
            </button>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
