'use client';

import { useMemo } from 'react';
import { useApp } from '@/components/AppProvider';
import Icon from '@/components/Icon';
import { PageHeader, PageLoading, SectionCard, StatCard } from '@/components/Ui';
import { computeStats } from '@/lib/stats';
import { SHORT_DAYS_AR, formatDurationMinutes, formatShortDate } from '@/lib/time';

function Gauge({
  value,
  label,
  color,
}: {
  value: number;
  label: string;
  color: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-4">
      <div
        className="grid h-24 w-24 shrink-0 place-items-center rounded-full"
        style={{ background: `conic-gradient(${color} ${pct * 3.6}deg, var(--track) 0deg)` }}
        role="img"
        aria-label={`${label}: ${pct}%`}
      >
        <div className="grid h-[74px] w-[74px] place-items-center rounded-full bg-slate-950/80">
          <span className="text-lg font-bold" style={{ color }}>
            {pct}%
          </span>
        </div>
      </div>
      <div>
        <p className="text-sm font-bold">{label}</p>
        <p className="mt-1 text-xs muted">
          {pct >= 80
            ? 'التزام ممتاز، واصل.'
            : pct >= 50
              ? 'التزام جيد، يمكنك التحسن.'
              : 'ابدأ بإنجاز مهمة واحدة لإعادة الزخم.'}
        </p>
      </div>
    </div>
  );
}

export default function StatsPage() {
  const app = useApp();
  const { now, ready, tasks, overrides } = app;

  const stats = useMemo(
    () => (ready && now ? computeStats(tasks, overrides, now) : null),
    [ready, now, tasks, overrides],
  );

  if (!ready || !now || !stats) return <PageLoading label="نجمع إحصاءات أسبوعك…" />;

  const focusTotal = stats.studyMinutes + stats.reviewMinutes;
  const maxDay = Math.max(
    60,
    ...stats.byDay.map((d) => d.study + d.review + d.freelance),
  );

  return (
    <div className="animate-fadeUp">
      <PageHeader
        title="الإحصائيات"
        description="ملخص هذا الأسبوع (يبدأ السبت). تُحسب من المهام التي أنهيتها أو تخطيتها."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="وقت المذاكرة"
          value={formatDurationMinutes(stats.studyMinutes)}
          sub="هذا الأسبوع"
          icon="book"
          color="#22d3ee"
        />
        <StatCard
          label="وقت المراجعة"
          value={formatDurationMinutes(stats.reviewMinutes)}
          sub="هذا الأسبوع"
          icon="refresh"
          color="#a78bfa"
        />
        <StatCard
          label="وقت العمل الحر"
          value={formatDurationMinutes(stats.freelanceMinutes)}
          sub="هذا الأسبوع"
          icon="laptop"
          color="#818cf8"
        />
        <StatCard
          label="مهام منجزة"
          value={String(stats.completed)}
          sub={`${stats.missed} فائتة · ${stats.skipped} متخطاة`}
          icon="check"
          color="#34d399"
        />
        <StatCard
          label="وقت التركيز"
          value={formatDurationMinutes(focusTotal)}
          sub="مذاكرة + مراجعة"
          icon="timer"
          color="#fbbf24"
        />
        <StatCard
          label="متوسط التركيز اليومي"
          value={formatDurationMinutes(Math.round(focusTotal / 7))}
          sub="على مدى الأسبوع"
          icon="target"
          color="#f472b6"
        />
      </div>

      <div className="mt-4 glass p-4">
        <h2 className="mb-3 text-sm font-bold">ملخص الأسبوع</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="text-[11px] muted">مخطط</p>
            <p className="mt-1 text-xl font-bold">{stats.planned}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="text-[11px] muted">منجز</p>
            <p className="mt-1 text-xl font-bold text-emerald-300">{stats.completed}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="text-[11px] muted">فائت</p>
            <p className="mt-1 text-xl font-bold text-amber-300">{stats.missed}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="text-[11px] muted">سلسلة</p>
            <p className="mt-1 text-xl font-bold text-cyan-200">{stats.streak} يوم</p>
          </div>
        </div>
        <p className="mt-3 text-[11px] muted">
          الالتزام الأسبوعي {stats.weeklyCommitment}% · متخطى {stats.skipped}.
        </p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <SectionCard title="نسبة الالتزام" icon="flame">
          <div className="grid gap-5 sm:grid-cols-2">
            <Gauge value={stats.dailyCommitment} label="اليوم" color="#22d3ee" />
            <Gauge value={stats.weeklyCommitment} label="هذا الأسبوع" color="#a78bfa" />
          </div>
          <p className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3 text-[11px] muted">
            الالتزام = المهام المنجزة ÷ (المنجزة + المتخطاة + الفائتة). الاستراحات ومهام النوم لا تُحتسب.
            المهام التي لم تُحدَّد بعد انتهاء وقتها تُعد فائتة، باستثناء ما قبل أول استخدام للتطبيق.
          </p>
        </SectionCard>

        <SectionCard title="التركيز خلال الأسبوع" icon="chart">
          <div className="flex h-48 items-end justify-between gap-2" dir="ltr">
            {stats.byDay.map((day) => {
              const total = day.study + day.review + day.freelance;
              const height = Math.max(3, Math.round((total / maxDay) * 100));
              const isToday =
                new Date(now).getDay() === day.weekday &&
                formatShortDate(day.date) === formatShortDate(new Date(now).toISOString().slice(0, 10));
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1" dir="rtl">
                  <span className="text-[10px] muted">{total ? formatDurationMinutes(total) : ''}</span>
                  <div
                    className="flex w-full max-w-[2.2rem] flex-col justify-end overflow-hidden rounded-lg"
                    style={{ height: '8.5rem', background: 'var(--track)' }}
                    title={`${SHORT_DAYS_AR[day.weekday]}: ${formatDurationMinutes(total)}`}
                  >
                    <div
                      className="w-full rounded-lg transition-all duration-700"
                      style={{
                        height: `${height}%`,
                        background: isToday
                          ? 'linear-gradient(180deg, #22d3ee, #818cf8)'
                          : 'linear-gradient(180deg, rgba(167,139,250,0.85), rgba(129,140,248,0.35))',
                      }}
                    />
                  </div>
                  <span className={`text-[10px] ${isToday ? 'font-bold text-cyan-200' : 'muted'}`}>
                    {SHORT_DAYS_AR[day.weekday]}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-[11px] muted">
            <span className="chip">
              <Icon name="check" size={12} />
              {stats.completed} منجزة
            </span>
            <span className="chip">
              <Icon name="skip" size={12} />
              {stats.skipped} متخطاة
            </span>
            <span className="chip">
              <Icon name="alert" size={12} />
              {stats.missed} فائتة
            </span>
          </div>
        </SectionCard>
      </div>

      <div className="mt-4 glass p-4">
        <h2 className="mb-3 text-sm font-bold">تفصيل الأيام</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-xs">
            <thead className="text-muted">
              <tr className="border-b border-white/10 text-start">
                <th className="px-2 py-2 text-start font-semibold">اليوم</th>
                <th className="px-2 py-2 text-start font-semibold">مذاكرة</th>
                <th className="px-2 py-2 text-start font-semibold">مراجعة</th>
                <th className="px-2 py-2 text-start font-semibold">عمل حر</th>
                <th className="px-2 py-2 text-start font-semibold">منجزة</th>
                <th className="px-2 py-2 text-start font-semibold">فائتة</th>
              </tr>
            </thead>
            <tbody>
              {stats.byDay.map((day) => (
                <tr key={day.date} className="border-b border-white/5 last:border-0">
                  <td className="px-2 py-2 font-semibold">
                    {SHORT_DAYS_AR[day.weekday]} <span className="muted">{formatShortDate(day.date)}</span>
                  </td>
                  <td className="px-2 py-2">{formatDurationMinutes(day.study)}</td>
                  <td className="px-2 py-2">{formatDurationMinutes(day.review)}</td>
                  <td className="px-2 py-2">{formatDurationMinutes(day.freelance)}</td>
                  <td className="px-2 py-2 text-emerald-300">{day.completed}</td>
                  <td className="px-2 py-2 text-amber-300">{day.missed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
