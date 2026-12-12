'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import Icon from '@/components/Icon';
import TaskRow from '@/components/TaskRow';
import { EmptyState, PageHeader, PageLoading, SectionCard } from '@/components/Ui';
import { buildOccurrences, occurrenceDate, taskDurationMinutes } from '@/lib/schedule';
import { startOfWeekKey } from '@/lib/stats';
import {
  DAY_MS,
  DAY_NAMES_AR,
  SHORT_DAYS_AR,
  WEEK_DAYS,
  addDays,
  formatArabicDate,
  formatDurationMinutes,
  formatShortDate,
  parseDateKey,
} from '@/lib/time';

export default function SchedulePage() {
  const app = useApp();
  const { now, ready, tasks, overrides } = app;
  const [selected, setSelected] = useState<number | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [targets, setTargets] = useState<number[]>([]);

  const weekStart = now ? startOfWeekKey(now) : '';
  const todayWeekday = now ? new Date(now).getDay() : 6;
  const activeDay = selected ?? todayWeekday;
  const activeDate = useMemo(() => {
    if (!weekStart) return '';
    const index = WEEK_DAYS.indexOf(activeDay as (typeof WEEK_DAYS)[number]);
    return addDays(weekStart, index < 0 ? 0 : index);
  }, [weekStart, activeDay]);

  const dayOccurrences = useMemo(() => {
    if (!activeDate || !ready) return [];
    const start = parseDateKey(activeDate).getTime();
    // buildOccurrences يعيد كل مهمة تتقاطع مع اليوم، بما فيها ما بدأ أمس
    return buildOccurrences(tasks, start, start + DAY_MS, overrides);
  }, [activeDate, ready, tasks, overrides]);

  const dayTasks = useMemo(    () => tasks.filter((t) => t.days.includes(activeDay)),
    [tasks, activeDay],
  );

  // المنجزة تُحسب مرة واحدة، في يوم انتهاء المهمة (مثل عدّاد اليوم)
  const completedCount = useMemo(
    () =>
      dayOccurrences.filter(
        (o) => o.status === 'completed' && occurrenceDate(o) === activeDate,
      ).length,
    [dayOccurrences, activeDate],
  );

  const totalPlanned = dayTasks.reduce((sum, t) => sum + taskDurationMinutes(t), 0);

  if (!ready || !now) return <PageLoading label="نحمّل الجدول الأسبوعي…" />;

  const counts = WEEK_DAYS.map((day) => ({
    day,
    count: tasks.filter((t) => t.days.includes(day)).length,
  }));

  const handleDelete = (id: string, title: string) => {
    if (window.confirm(`حذف مهمة "${title}"؟ لا يمكن التراجع.`)) {
      void app.deleteTask(id);
      app.notify(`حُذفت: ${title}`);
    }
  };

  const doCopy = async () => {
    if (!targets.length) return;
    await app.copyDay(activeDay, targets);
    app.notify(`تم نسخ جدول ${DAY_NAMES_AR[activeDay]} إلى ${targets.length} يوم.`);
    setCopyOpen(false);
    setTargets([]);
  };

  return (
    <div className="min-w-0 animate-fadeUp">
      <PageHeader
        title="الجدول الأسبوعي"
        description="اختر يومًا لعرض مهامه وتعديلها. كل التغييرات تُحفظ على جهازك."
        action={
          <Link href={`/task/?day=${activeDay}`} className="btn btn-primary" data-testid="add-task-button">
            <Icon name="plus" size={18} />
            إضافة مهمة
          </Link>
        }
      />

      {/* اختيار اليوم */}
      <div className="glass mb-4 p-2">
        <div className="no-scrollbar flex gap-1 overflow-x-auto">
          {WEEK_DAYS.map((day, index) => {
            const date = addDays(weekStart, index);
            const active = day === activeDay;
            const isToday = day === todayWeekday;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelected(day)}
                className={`flex min-w-[4.5rem] flex-1 flex-col items-center gap-0.5 rounded-xl px-2 py-2.5 text-xs transition ${
                  active
                    ? 'bg-gradient-to-br from-cyan-400/20 to-violet-400/20 text-white ring-1 ring-cyan-300/40'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
                aria-pressed={active}
              >
                <span className="font-bold">{SHORT_DAYS_AR[day]}</span>
                <span className={`text-[10px] ${active ? 'text-cyan-200' : 'muted'}`}>
                  {date.slice(8)}
                </span>
                {isToday ? <span className="h-1 w-1 rounded-full bg-cyan-300" aria-label="اليوم" /> : null}
                <span className={`text-[10px] ${active ? 'text-cyan-200/80' : 'muted'}`}>
                  {counts[index].count} مهام
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <SectionCard
          className="lg:col-span-2"
          title={`${DAY_NAMES_AR[activeDay]} · ${formatArabicDate(parseDateKey(activeDate))}`}
          icon="calendar"
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost !px-3 !py-1.5 !text-xs"
                onClick={() => {
                  setCopyOpen((v) => !v);
                  setTargets([]);
                }}
              >
                <Icon name="copy" size={14} />
                نسخ اليوم
              </button>
            </div>
          }
        >
          {copyOpen ? (
            <div className="mb-4 rounded-2xl border border-cyan-300/25 bg-cyan-300/5 p-4">
              <p className="text-sm font-semibold">نسخ جدول {DAY_NAMES_AR[activeDay]} إلى:</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {WEEK_DAYS.filter((d) => d !== activeDay).map((d) => {
                  const on = targets.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        setTargets((prev) =>
                          on ? prev.filter((x) => x !== d) : [...prev, d],
                        )
                      }
                      className={`rounded-full border px-3 py-1 text-xs transition ${
                        on
                          ? 'border-cyan-300/60 bg-cyan-300/20 text-cyan-100'
                          : 'border-white/10 bg-white/5 text-slate-300'
                      }`}
                      aria-pressed={on}
                    >
                      {DAY_NAMES_AR[d]}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] muted">
                سيحل جدول هذا اليوم محل المهام غير الثابتة في الأيام المختارة. تسميع القرآن يبقى كما هو.
              </p>
              <div className="mt-3 flex gap-2">
                <button type="button" className="btn btn-primary !py-2" disabled={!targets.length} onClick={() => void doCopy()}>
                  تأكيد النسخ
                </button>
                <button type="button" className="btn btn-ghost !py-2" onClick={() => setCopyOpen(false)}>
                  إلغاء
                </button>
              </div>
            </div>
          ) : null}

          {dayOccurrences.length ? (
            <div className="space-y-2" data-testid="day-task-list">
              {dayOccurrences.map((occ) => (
                <TaskRow
                  key={occ.key}
                  occ={occ}
                  now={now}
                  href={`/task/?id=${encodeURIComponent(occ.taskId)}`}
                  onDelete={() => handleDelete(occ.taskId, occ.task.title)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="لا مهام في هذا اليوم"
              description="أضف مهمة جديدة، أو انسخ جدول يوم آخر."
              action={
                <Link href={`/task/?day=${activeDay}`} className="btn btn-primary mt-2">
                  <Icon name="plus" size={17} />
                  إضافة مهمة
                </Link>
              }
            />
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-[11px] muted">
            <span className="chip">
              <Icon name="clock" size={12} />
              {dayTasks.length} مهمة
            </span>
            <span className="chip">
              <Icon name="timer" size={12} />
              {formatDurationMinutes(totalPlanned)} مجدولة
            </span>
            <span className="chip">
              <Icon name="check" size={12} />
              {completedCount} منجزة
            </span>
          </div>
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="لمحة عن الأسبوع" icon="chart">
            <div className="space-y-2">
              {WEEK_DAYS.map((day, index) => {
                const count = counts[index].count;
                const date = addDays(weekStart, index);
                const isActive = day === activeDay;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelected(day)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-start text-xs transition ${
                      isActive ? 'border-cyan-300/40 bg-cyan-300/10' : 'border-white/5 hover:bg-white/5'
                    }`}
                  >
                    <span className="font-semibold">{DAY_NAMES_AR[day]}</span>
                    <span className="flex items-center gap-2 muted">
                      <span>{formatShortDate(date)}</span>
                      <span
                        className={`inline-block rounded-md px-1.5 py-0.5 ${
                          count ? 'bg-white/10 text-slate-200' : 'bg-white/5'
                        }`}
                      >
                        {count}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </SectionCard>

          <SectionCard title="تسميع القرآن" icon="quran">
            <p className="text-xs muted">مواعيد ثابتة لا تتغير عند نسخ الأيام أو إعادة الضبط:</p>
            <ul className="mt-2 space-y-1 text-sm">
              <li className="flex items-center justify-between">
                <span>الثلاثاء</span>
                <span className="chip">9:00 م — 10:00 م</span>
              </li>
              <li className="flex items-center justify-between">
                <span>الجمعة</span>
                <span className="chip">9:00 م — 10:00 م</span>
              </li>
            </ul>
            <p className="mt-3 text-[11px] muted">يمكنك تعديلها من قائمة مهام اليوم.</p>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
