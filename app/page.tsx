'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useApp } from '@/components/AppProvider';
import Icon from '@/components/Icon';
import TaskRow from '@/components/TaskRow';
import { EmptyState, PageLoading, ProgressBar, SectionCard } from '@/components/Ui';
import { TYPE_META } from '@/lib/taskOptions';
import {
  addDays,
  dateKey,
  formatArabicDate,
  formatCountdown,
  formatDurationAr,
  formatDurationMinutes,
  formatClockFromMinutes,
  formatShortDate,
  toMinutes,
} from '@/lib/time';

function liveClock(now: number): string {
  const d = new Date(now);
  const h24 = d.getHours();
  const suffix = h24 < 12 ? 'ص' : 'م';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')} ${suffix}`;
}

function CountdownBlock({
  ms,
  label,
  color = '#22d3ee',
  size = 'lg',
}: {
  ms: number | null;
  label: string;
  color?: string;
  size?: 'lg' | 'sm';
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold muted">{label}</p>
      <p
        className={`countdown mt-1 font-bold ${
          size === 'lg' ? 'text-[2.6rem] leading-none sm:text-6xl' : 'text-2xl leading-tight'
        }`}
        style={{ color }}
      >
        {ms === null ? '--:--:--' : formatCountdown(ms)}
      </p>
    </div>
  );
}

export default function HomePage() {
  const app = useApp();
  const { snapshot, now, ready } = app;

  const current = snapshot.current;
  const isPaused = snapshot.isPaused;
  const next = snapshot.next;
  const nextBreak = snapshot.nextBreak;
  const progressPercent = Math.round(snapshot.progress * 100);

  const todayLabel = useMemo(() => (now ? formatArabicDate(new Date(now)) : ''), [now]);
  const todayKey = now ? dateKey(new Date(now)) : '';
  const dayLabel = (key: string) =>
    key === todayKey ? 'اليوم' : key === addDays(todayKey, 1) ? 'غدًا' : formatShortDate(key);

  if (!ready || !now) {
    return <PageLoading label="نجهّز جدول اليوم…" />;
  }

  const currentIsBreak = current?.task.type === 'break';
  const accent = current?.task.color ?? '#22d3ee';
  const nextColor = next?.task.color ?? '#a78bfa';

  const untilNextMs = next ? next.startMs - now : null;
  const untilBreakMs = nextBreak ? nextBreak.startMs - now : null;

  return (
    <div className="space-y-5 animate-fadeUp">
      {/* التاريخ والوقت */}
      <section className="glass flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-cyan-400/25 to-violet-400/25 text-cyan-200">
            <Icon name="calendar" size={24} />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest muted">اليوم</p>
            <h1 className="text-base font-bold sm:text-lg">{todayLabel}</h1>
          </div>
        </div>
        <div className="flex items-center gap-5">
          <div className="text-left">
            <p className="text-[11px] font-semibold muted">الوقت الآن</p>
            <p className="countdown text-xl font-bold text-cyan-200">{liveClock(now)}</p>
          </div>
          <div className="hidden items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 sm:flex">
            <Icon name={app.settings.notifications ? 'bell' : 'wifiOff'} size={14} className="text-violet-300" />
            <span className="text-[11px] muted">
              {app.settings.notifications ? 'التنبيهات مفعّلة' : 'التنبيهات متوقفة'}
            </span>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* بطاقة المهمة الحالية */}
        <section className="glass-strong relative overflow-hidden p-5 sm:p-7 lg:col-span-2">
          <div
            className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-30 blur-3xl"
            style={{ background: accent }}
            aria-hidden="true"
          />
          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="chip" style={{ color: accent, borderColor: `${accent}55` }}>
                <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
                {isPaused ? 'متوقفة مؤقتًا' : currentIsBreak ? 'الاستراحة الحالية' : 'المهمة الحالية'}
              </span>
              {current ? (
                <span className="chip">
                  <Icon name="clock" size={13} />
                  {formatClockFromMinutes(toMinutes(current.task.start) ?? 0)} —{' '}
                  {formatClockFromMinutes(
                    (toMinutes(current.task.start) ?? 0) +
                      Math.round((current.endMs - current.startMs) / 60_000),
                  )}
                </span>
              ) : (
                <span className="chip">
                  <Icon name={app.settings.notifications ? 'bell' : 'clock'} size={13} />
                  {next ? 'المهمة التالية جاهزة' : 'لا مهام قادمة'}
                </span>
              )}
            </div>

            {current ? (
              <>
                <div className="mt-4 flex items-start gap-3">
                  <span
                    className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl"
                    style={{ background: `${accent}22`, color: accent }}
                  >
                    <Icon name={current.task.icon} size={28} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-2xl font-bold sm:text-3xl">{current.task.title}</h2>
                    <p className="mt-1 text-sm muted">
                      {TYPE_META[current.task.type].label}
                      {current.task.description ? ` · ${current.task.description}` : ''}
                    </p>
                  </div>
                </div>

                <div className="mt-6 grid gap-5 sm:grid-cols-2 sm:items-end">
                  <CountdownBlock
                    ms={snapshot.remainingMs}
                    label={isPaused ? 'الوقت المتبقي (موقوف)' : 'الوقت المتبقي حتى الانتهاء'}
                    color={accent}
                  />
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="muted">تقدّم المهمة</span>
                      <span className="font-bold" style={{ color: accent }}>
                        {progressPercent}%
                      </span>
                    </div>
                    <div className="mt-2">
                      <ProgressBar value={progressPercent} color={accent} height={10} label="تقدّم المهمة" />
                    </div>
                    <p className="mt-2 text-[11px] muted">
                      {snapshot.freeUntilNextMs !== null && snapshot.freeUntilNextMs > 0
                        ? `يبدأ وقتك الحر بعدها · ${formatDurationAr(snapshot.freeUntilNextMs)}`
                        : next
                          ? 'المهمة التالية تبدأ مباشرة بعدها'
                          : 'آخر مهمة في الجدول'}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="mt-5">
                  <h2 className="text-2xl font-bold sm:text-3xl">
                    {next ? 'لا توجد مهمة جارية الآن' : 'انتهى جدول اليوم'}
                  </h2>
                  <p className="mt-1 text-sm muted">
                    {next
                      ? 'استمتع بوقتك الحر، أو ابدأ المهمة التالية مبكرًا من الجدول.'
                      : 'أنجزت ما عليك اليوم. جدولك القادم يبدأ غدًا.'}
                  </p>
                </div>
                <div className="mt-6 grid gap-5 sm:grid-cols-2 sm:items-end">
                  <CountdownBlock
                    ms={untilNextMs}
                    label="الوقت المتبقي حتى المهمة التالية"
                    color={nextColor}
                  />
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                    <p className="text-xs muted">المهمة التالية</p>
                    <p className="mt-1 font-semibold">{next ? next.task.title : 'لا توجد مهام قادمة'}</p>
                    <p className="mt-0.5 text-[11px] muted">
                      {next
                        ? `${formatClockFromMinutes(toMinutes(next.task.start) ?? 0)} · ${TYPE_META[next.task.type].label}`
                        : 'يمكنك إضافة مهام من الجدول الأسبوعي.'}
                    </p>
                  </div>
                </div>
              </>
            )}

            {/* أزرار التحكم */}
            <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {isPaused ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void app.resumeOccurrence()}
                >
                  <Icon name="play" size={17} />
                  استئناف
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={!current || currentIsBreak}
                  onClick={() => current && void app.pauseOccurrence(current)}
                >
                  <Icon name="pause" size={17} />
                  إيقاف مؤقت
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!current}
                onClick={() => current && void app.completeOccurrence(current)}
              >
                <Icon name="check" size={17} />
                إنهاء المهمة
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!current}
                onClick={() => current && void app.skipOccurrence(current)}
              >
                <Icon name="skip" size={17} />
                تخطي
              </button>
              <button
                type="button"
                className="btn btn-gold"
                disabled={!current}
                onClick={() => current && void app.postponeOccurrence(current, 10)}
              >
                <Icon name="timer" size={17} />
                تأجيل 10 د
              </button>
            </div>
          </div>
        </section>

        {/* البطاقات الجانبية */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <section className="glass p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="chip">
                <Icon name="sparkles" size={13} />
                المهمة التالية
              </span>
              {next ? (
                <Link href={`/task/?id=${encodeURIComponent(next.taskId)}`} className="text-xs text-cyan-300 hover:underline">
                  تعديل
                </Link>
              ) : null}
            </div>
            {next ? (
              <>
                <p className="mt-3 truncate text-lg font-bold">{next.task.title}</p>
                <p className="mt-1 text-xs muted">
                  {formatClockFromMinutes(toMinutes(next.task.start) ?? 0)} ·{' '}
                  {TYPE_META[next.task.type].label}
                  {` · ${dayLabel(next.anchorDate)}`}
                </p>
                <div className="mt-4">
                  <CountdownBlock ms={untilNextMs} label="متبقي حتى البداية" color={nextColor} size="sm" />
                </div>
              </>
            ) : (
              <p className="mt-4 text-sm muted">لا توجد مهمة تالية اليوم.</p>
            )}
          </section>

          <section className="glass p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="chip">
                <Icon name="coffee" size={13} />
                الاستراحة القادمة
              </span>
            </div>
            {nextBreak ? (
              <>
                <p className="mt-3 text-lg font-bold">
                  {formatClockFromMinutes(toMinutes(nextBreak.task.start) ?? 0)}
                </p>
                <p className="mt-1 text-xs muted">
                  {dayLabel(nextBreak.anchorDate)}{' '}
                  · {formatDurationMinutes(Math.round((nextBreak.endMs - nextBreak.startMs) / 60_000))}
                </p>
                <div className="mt-4">
                  <CountdownBlock ms={untilBreakMs} label="متبقي حتى الاستراحة" color="#fbbf24" size="sm" />
                </div>
              </>
            ) : (
              <p className="mt-4 text-sm muted">لا توجد استراحة قادمة في الجدول.</p>
            )}
          </section>

          <section className="glass p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="chip">
                <Icon name="target" size={13} />
                إنجاز اليوم
              </span>
              <span className="text-sm font-bold text-cyan-300">{snapshot.dayProgress.percent}%</span>
            </div>
            <div className="mt-4 flex items-center gap-4">
              <div
                className="grid h-20 w-20 shrink-0 place-items-center rounded-full"
                style={{
                  background: `conic-gradient(#22d3ee ${snapshot.dayProgress.percent * 3.6}deg, var(--track) 0deg)`,
                }}
              >
                <div className="grid h-[62px] w-[62px] place-items-center rounded-full bg-slate-950/80">
                  <span className="text-sm font-bold text-cyan-200">
                    {snapshot.dayProgress.done}/{snapshot.dayProgress.total}
                  </span>
                </div>
              </div>
              <div className="text-xs muted">
                <p>أنجزت {snapshot.dayProgress.done} مهمة من أصل {snapshot.dayProgress.total}.</p>
                <p className="mt-1">
                  {snapshot.dayProgress.done === snapshot.dayProgress.total && snapshot.dayProgress.total > 0
                    ? 'أنجزت كل مهام اليوم. أحسنت!'
                    : 'الاستراحات لا تُحتسب في نسبة الإنجاز.'}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* جدول اليوم */}
      <SectionCard
        title="جدول اليوم"
        icon="calendar"
        action={
          <Link href="/schedule/" className="text-xs font-semibold text-cyan-300 hover:underline">
            الجدول الأسبوعي
          </Link>
        }
      >
        {snapshot.todayOccurrences.length ? (
          <div className="space-y-2">
            {snapshot.todayOccurrences.map((occ) => (
              <TaskRow
                key={occ.key}
                occ={occ}
                now={now}
                href={`/task/?id=${encodeURIComponent(occ.taskId)}`}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon="calendar"
            title="لا مهام في جدول اليوم"
            description="أضف مهامك من الجدول الأسبوعي لتبدأ المتابعة."
            action={
              <Link href="/task/" className="btn btn-primary mt-2">
                <Icon name="plus" size={17} />
                إضافة مهمة
              </Link>
            }
          />
        )}
      </SectionCard>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="glass p-4 text-center">
          <p className="text-[11px] muted">وقت المذاكرة اليوم</p>
          <p className="stat-number mt-2 text-xl font-bold text-cyan-300">
            {formatDurationMinutes(
              snapshot.todayOccurrences
                .filter((o) => o.status === 'completed' && o.task.type === 'study')
                .reduce((sum, o) => sum + Math.round((o.endMs - o.startMs) / 60_000), 0),
            )}
          </p>
        </div>
        <div className="glass p-4 text-center">
          <p className="text-[11px] muted">وقت المراجعة اليوم</p>
          <p className="stat-number mt-2 text-xl font-bold text-violet-300">
            {formatDurationMinutes(
              snapshot.todayOccurrences
                .filter((o) => o.status === 'completed' && o.task.type === 'review')
                .reduce((sum, o) => sum + Math.round((o.endMs - o.startMs) / 60_000), 0),
            )}
          </p>
        </div>
        <div className="glass p-4 text-center">
          <p className="text-[11px] muted">الوقت الحر القادم</p>
          <p className="stat-number mt-2 text-xl font-bold text-amber-300">
            {snapshot.freeUntilNextMs !== null
              ? formatDurationAr(snapshot.freeUntilNextMs)
              : '—'}
          </p>
        </div>
      </div>
    </div>
  );
}
