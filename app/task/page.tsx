'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import Icon from '@/components/Icon';
import { PageHeader, PageLoading, SectionCard } from '@/components/Ui';
import { taskDurationMinutes } from '@/lib/schedule';
import {
  COLOR_PALETTE,
  ICON_OPTIONS,
  TASK_TYPES,
  TYPE_META,
} from '@/lib/taskOptions';
import type { TaskType } from '@/lib/types';
import {
  DAY_NAMES_AR,
  WEEK_DAYS,
  formatClock,
  formatDurationMinutes,
  fromMinutes,
  toMinutes,
} from '@/lib/time';

interface FormState {
  title: string;
  description: string;
  type: TaskType;
  start: string;
  end: string;
  days: number[];
  color: string;
  icon: string;
  notify: boolean;
  notifyBefore: number;
}

function defaultForm(day?: number, now = Date.now()): FormState {
  const d = new Date(now);
  const nextHour = Math.min(22, d.getHours() + 1);
  const start = fromMinutes(nextHour * 60);
  const end = fromMinutes(nextHour * 60 + 60);
  const weekday = typeof day === 'number' && day >= 0 && day <= 6 ? day : d.getDay();
  return {
    title: '',
    description: '',
    type: 'study',
    start,
    end,
    days: [weekday],
    color: TYPE_META.study.color,
    icon: TYPE_META.study.icon,
    notify: true,
    notifyBefore: 10,
  };
}

function overlaps(
  a: { start: string; end: string },
  b: { start: string; end: string },
): boolean {
  const as = toMinutes(a.start);
  const ae = toMinutes(a.end);
  const bs = toMinutes(b.start);
  const be = toMinutes(b.end);
  if (as === null || ae === null || bs === null || be === null) return false;
  const aEnd = ae <= as ? ae + 1440 : ae;
  const bEnd = be <= bs ? be + 1440 : be;
  return as < bEnd && bs < aEnd;
}

export default function TaskPage() {
  const app = useApp();
  const router = useRouter();
  const { ready, now, tasks } = app;
  const [form, setForm] = useState<FormState | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const initialized = useRef(false);

  useEffect(() => {
    if (!ready || !now || initialized.current) return;
    initialized.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (id) {
      const task = tasks.find((t) => t.id === id);
      if (!task) {
        setNotFound(true);
        setForm(defaultForm(undefined, now));
        return;
      }
      setEditingId(task.id);
      setForm({
        title: task.title,
        description: task.description ?? '',
        type: task.type,
        start: task.start,
        end: task.end,
        days: task.days,
        color: task.color,
        icon: task.icon,
        notify: task.notify,
        notifyBefore: task.notifyBefore,
      });
      return;
    }
    const dayParam = Number(params.get('day'));
    setForm(
      defaultForm(Number.isFinite(dayParam) ? dayParam : undefined, now),
    );
  }, [ready, now, tasks]);

  const editingTask = useMemo(
    () => (editingId ? tasks.find((t) => t.id === editingId) : undefined),
    [editingId, tasks],
  );

  const warning = useMemo(() => {
    if (!form || !form.title) return null;
    const conflicts = tasks.filter(
      (t) =>
        t.id !== editingId &&
        t.days.some((d) => form.days.includes(d)) &&
        overlaps(form, t),
    );
    return conflicts.length ? conflicts : null;
  }, [form, tasks, editingId]);

  if (!ready || !now || !form) return <PageLoading label="نجهّز نموذج المهمة…" />;

  const patch = (p: Partial<FormState>) => setForm((prev) => (prev ? { ...prev, ...p } : prev));

  const duration = form ? taskDurationMinutes(form) : 0;

  const toggleDay = (day: number) => {
    setForm((prev) => {
      if (!prev) return prev;
      const exists = prev.days.includes(day);
      return {
        ...prev,
        days: exists ? prev.days.filter((d) => d !== day) : [...prev.days, day],
      };
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problems: string[] = [];
    const title = form.title.trim();
    if (!title) problems.push('اسم المهمة مطلوب.');
    if (toMinutes(form.start) === null) problems.push('وقت البداية غير صالح.');
    if (toMinutes(form.end) === null) problems.push('وقت النهاية غير صالح.');
    if (toMinutes(form.start) !== null && toMinutes(form.end) !== null && taskDurationMinutes(form) <= 0) {
      problems.push('مدة المهمة يجب أن تكون أكبر من صفر.');
    }
    if (form.days.length === 0) problems.push('اختر يومًا واحدًا على الأقل للتكرار.');
    setErrors(problems);
    if (problems.length) return;

    if (editingTask) {
      await app.updateTask({
        ...editingTask,
        title,
        description: form.description.trim() || undefined,
        type: form.type,
        start: form.start,
        end: form.end,
        days: [...form.days].sort(),
        color: form.color,
        icon: form.icon,
        notify: form.notify,
        notifyBefore: Math.max(0, Math.min(120, Math.round(form.notifyBefore))),
      });
      app.notify(`حُفظت التعديلات: ${title}`);
    } else {
      await app.createTask({
        title,
        description: form.description.trim() || undefined,
        type: form.type,
        start: form.start,
        end: form.end,
        days: [...form.days].sort(),
        color: form.color,
        icon: form.icon,
        notify: form.notify,
        notifyBefore: Math.max(0, Math.min(120, Math.round(form.notifyBefore))),
        fixed: false,
      });
      app.notify(`أُضيفت: ${title}`);
    }
    router.push('/schedule/');
  };

  const remove = () => {
    if (!editingTask) return;
    if (window.confirm(`حذف مهمة "${editingTask.title}" نهائيًا؟`)) {
      void app.deleteTask(editingTask.id);
      app.notify('حُذفت المهمة.');
      router.push('/schedule/');
    }
  };

  return (
    <div className="mx-auto max-w-3xl animate-fadeUp">
      <PageHeader
        title={editingTask ? 'تعديل مهمة' : 'إضافة مهمة'}
        description={editingTask ? 'عدّل الوقت أو الأيام أو التنبيه.' : 'املأ التفاصيل وأضفها إلى جدولك الأسبوعي.'}
        action={
          <Link href="/schedule/" className="btn btn-ghost">
            <Icon name="calendar" size={16} />
            الجدول
          </Link>
        }
      />

      {notFound ? (
        <div className="mb-4 rounded-2xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">
          المهمة المطلوبة غير موجودة — ربما حُذفت. يمكنك إضافة مهمة جديدة.
        </div>
      ) : null}
      {editingTask?.fixed ? (
        <div className="mb-4 rounded-2xl border border-emerald-300/30 bg-emerald-300/10 px-4 py-3 text-sm text-emerald-100">
          هذه مهمة ثابتة (تسميع القرآن). تعديلها هنا يغير موعدها الأسبوعي، لكن إعادة ضبط بقية الجدول لا تمسها.
        </div>
      ) : null}

      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <SectionCard title="بيانات المهمة" icon="book">
          <div className="grid gap-4">
            <div>
              <label htmlFor="task-title" className="label">
                اسم المهمة
              </label>
              <input
                id="task-title"
                className="field"
                value={form.title}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="مثال: مذاكرة برمجة"
                maxLength={80}
                required
                data-testid="task-title-input"
              />
            </div>
            <div>
              <label htmlFor="task-desc" className="label">
                وصف اختياري
              </label>
              <textarea
                id="task-desc"
                className="field min-h-[72px] resize-y"
                value={form.description}
                onChange={(e) => patch({ description: e.target.value })}
                placeholder="ما الذي ستنجزه في هذه المهمة؟"
                maxLength={300}
              />
            </div>
            <div>
              <span className="label">نوع المهمة</span>
              <div className="flex flex-wrap gap-2">
                {TASK_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() =>
                      patch({
                        type,
                        color: TYPE_META[type].color,
                        icon: TYPE_META[type].icon,
                      })
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      form.type === type
                        ? 'border-transparent text-slate-950'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                    style={
                      form.type === type
                        ? { background: TYPE_META[type].color }
                        : undefined
                    }
                    aria-pressed={form.type === type}
                  >
                    {TYPE_META[type].label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="الوقت والتكرار" icon="clock">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="task-start" className="label">
                وقت البداية
              </label>
              <input
                id="task-start"
                type="time"
                className="field"
                value={form.start}
                onChange={(e) => patch({ start: e.target.value })}
                required
                data-testid="task-start-input"
              />
            </div>
            <div>
              <label htmlFor="task-end" className="label">
                وقت النهاية
              </label>
              <input
                id="task-end"
                type="time"
                className="field"
                value={form.end}
                onChange={(e) => patch({ end: e.target.value })}
                required
                data-testid="task-end-input"
              />
            </div>
          </div>
          <p className="mt-2 text-[11px] muted">
            المدة: {formatDurationMinutes(duration)} · {formatClock(form.start)} — {formatClock(form.end)}
            {toMinutes(form.end) !== null &&
            toMinutes(form.start) !== null &&
            toMinutes(form.end)! <= toMinutes(form.start)!
              ? ' (تمتد بعد منتصف الليل)'
              : ''}
          </p>

          <div className="mt-4">
            <span className="label">أيام التكرار</span>
            <div className="flex flex-wrap gap-2">
              {WEEK_DAYS.map((day) => {
                const on = form.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      on
                        ? 'border-cyan-300/50 bg-cyan-300/15 text-cyan-100'
                        : 'border-white/10 bg-white/5 text-slate-400'
                    }`}
                    aria-pressed={on}
                  >
                    {DAY_NAMES_AR[day]}
                  </button>
                );
              })}
            </div>
          </div>

          {warning ? (
            <div className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">
              <p className="flex items-center gap-1 font-semibold">
                <Icon name="alert" size={14} />
                تنبيه: تتداخل مع مهام موجودة
              </p>
              <p className="mt-1 opacity-90">
                {warning.map((t) => t.title).join('، ')} — يمكنك الحفظ، لكن قد تتراكم المهام فوق بعضها.
              </p>
            </div>
          ) : null}
        </SectionCard>

        <SectionCard title="التنبيه والمظهر" icon="bell">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">تفعيل التنبيه</p>
              <p className="mt-0.5 text-xs muted">
                تنبيه داخل التطبيق قبل البدء والانتهاء. يعمل أثناء فتح الموقع.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.notify}
              aria-label="تفعيل التنبيه"
              onClick={() => patch({ notify: !form.notify })}
              className={`relative h-7 w-12 shrink-0 rounded-full border transition ${
                form.notify ? 'border-cyan-300/50 bg-cyan-400/80' : 'border-white/15 bg-white/10'
              }`}
            >
              <span
                className={`absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-white transition-all ${
                  form.notify ? 'right-1' : 'right-6'
                }`}
              />
            </button>
          </div>
          <div className="mt-4">
            <label htmlFor="notify-before" className="label">
              مدة التنبيه المسبق (دقائق)
            </label>
            <input
              id="notify-before"
              type="number"
              min={0}
              max={120}
              className="field max-w-[10rem]"
              value={form.notifyBefore}
              onChange={(e) => patch({ notifyBefore: Number(e.target.value) || 0 })}
              disabled={!form.notify}
            />
          </div>

          <div className="mt-4">
            <span className="label">اللون</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => patch({ color })}
                  className={`h-8 w-8 rounded-full border-2 transition ${
                    form.color === color ? 'scale-110 border-white' : 'border-transparent'
                  }`}
                  style={{ background: color }}
                  aria-label={`اللون ${color}`}
                  aria-pressed={form.color === color}
                />
              ))}
            </div>
          </div>

          <div className="mt-4">
            <span className="label">الأيقونة</span>
            <div className="flex flex-wrap gap-2">
              {ICON_OPTIONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => patch({ icon })}
                  className={`grid h-9 w-9 place-items-center rounded-xl border transition ${
                    form.icon === icon
                      ? 'border-cyan-300/60 bg-cyan-300/15 text-cyan-100'
                      : 'border-white/10 bg-white/5 text-slate-300'
                  }`}
                  aria-label={`الأيقونة ${icon}`}
                  aria-pressed={form.icon === icon}
                >
                  <Icon name={icon} size={17} />
                </button>
              ))}
            </div>
          </div>
        </SectionCard>

        {errors.length ? (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
            {errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary flex-1 sm:flex-none" data-testid="task-save">
            <Icon name="check" size={18} />
            {editingTask ? 'حفظ التعديلات' : 'إضافة المهمة'}
          </button>
          <Link href="/schedule/" className="btn btn-ghost">
            إلغاء
          </Link>
          {editingTask ? (
            <button type="button" className="btn btn-danger" onClick={remove}>
              <Icon name="trash" size={16} />
              حذف المهمة
            </button>
          ) : null}
        </div>

        {!app.settings.notifications ? (
          <p className="text-[11px] muted">
            تذكير: التنبيهات متوقفة من الإعدادات، لذا لن يظهر إشعار لهذه المهمة حتى تفعّلها.
          </p>
        ) : null}
      </form>
    </div>
  );
}
