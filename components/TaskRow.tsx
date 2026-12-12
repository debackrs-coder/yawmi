'use client';

import Link from 'next/link';
import type { Occurrence } from '@/lib/schedule';
import { formatClockFromMinutes, toMinutes } from '@/lib/time';
import { TYPE_META } from '@/lib/taskOptions';
import Icon from './Icon';

function statusOf(occ: Occurrence, now: number): {
  label: string;
  tone: string;
} {
  if (occ.status === 'completed') return { label: 'منجزة', tone: 'text-emerald-300' };
  if (occ.status === 'skipped') return { label: 'متخطاة', tone: 'text-rose-300' };
  if (now >= occ.startMs && now < occ.endMs) return { label: 'الآن', tone: 'text-cyan-300' };
  if (now >= occ.endMs) return { label: 'فائتة', tone: 'text-amber-300' };
  return { label: 'قادمة', tone: 'text-slate-400' };
}

export default function TaskRow({
  occ,
  now,
  href,
  onDelete,
  actions,
}: {
  occ: Occurrence;
  now: number;
  href?: string;
  onDelete?: () => void;
  actions?: React.ReactNode;
}) {
  const { task } = occ;
  const status = statusOf(occ, now);
  const current = now >= occ.startMs && now < occ.endMs && occ.status === 'scheduled';
  const start = formatClockFromMinutes(toMinutes(task.start) ?? 0);
  const end = formatClockFromMinutes(
    (toMinutes(task.start) ?? 0) + Math.round((occ.endMs - occ.startMs) / 60_000),
  );
  const meta = TYPE_META[task.type];

  const body = (
    <div
      className={`flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl border p-3 transition ${
        current
          ? 'border-cyan-300/40 bg-cyan-300/10'
          : 'border-transparent bg-white/[0.03] hover:bg-white/[0.06]'
      }`}
      style={{ borderInlineStartWidth: 3, borderInlineStartColor: task.color }}
    >
      <span
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
        style={{ background: `${task.color}22`, color: task.color }}
      >
        <Icon name={task.icon} size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <p
            className={`min-w-0 max-w-full truncate text-sm font-semibold ${
              occ.status === 'completed' || occ.status === 'skipped'
                ? 'line-through opacity-60'
                : ''
            }`}
          >
            {task.title}
          </p>
          {current ? (
            <span className="rounded-full bg-cyan-300/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
              الآن
            </span>
          ) : null}
          {!task.notify ? null : (
            <Icon name="bell" size={11} className="text-slate-500" aria-label="تنبيه مفعّل" />
          )}
        </div>
        <p className="mt-0.5 text-[11px] muted">
          {start} — {end} · {meta.label}
        </p>
      </div>
      <span className={`shrink-0 text-[11px] font-semibold ${status.tone}`}>{status.label}</span>
      {actions}
      {onDelete ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
          aria-label={`حذف ${task.title}`}
        >
          <Icon name="trash" size={16} />
        </button>
      ) : null}
      {href ? (
        <Link
          href={href}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
          aria-label={`تعديل ${task.title}`}
          onClick={(e) => e.stopPropagation()}
        >
          <Icon name="edit" size={15} />
        </Link>
      ) : null}
    </div>
  );

  return body;
}
