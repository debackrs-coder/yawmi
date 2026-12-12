'use client';

import type { ReactNode } from 'react';
import Icon from './Icon';

export function PageLoading({ label = 'نجهّز جدولك…' }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
      <span className="grid h-14 w-14 animate-pulseSoft place-items-center rounded-3xl bg-gradient-to-br from-cyan-300/30 to-violet-400/30 text-cyan-200">
        <Icon name="clock" size={28} />
      </span>
      <p className="muted text-sm">{label}</p>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 text-sm muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ProgressBar({
  value,
  color = '#22d3ee',
  height = 8,
  label,
}: {
  value: number;
  color?: string;
  height?: number;
  label?: string;
}) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div
      className="w-full overflow-hidden rounded-full"
      style={{ height, background: 'var(--track)' }}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className="h-full rounded-full transition-all duration-700"
        style={{
          width: `${pct}%`,
          background: `linear-gradient(90deg, ${color}, #818cf8)`,
          boxShadow: `0 0 18px -4px ${color}`,
        }}
      />
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  color = '#22d3ee',
}: {
  label: string;
  value: string;
  sub?: string;
  icon: string;
  color?: string;
}) {
  return (
    <div className="glass p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold muted">{label}</span>
        <span
          className="grid h-8 w-8 place-items-center rounded-xl"
          style={{ background: `${color}1f`, color }}
        >
          <Icon name={icon} size={16} />
        </span>
      </div>
      <p className="stat-number mt-3 text-2xl font-bold">{value}</p>
      {sub ? <p className="mt-1 text-[11px] muted">{sub}</p> : null}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description ? <span className="mt-0.5 block text-xs muted">{description}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full border transition ${
          checked
            ? 'border-cyan-300/50 bg-cyan-400/80'
            : 'border-white/15 bg-white/10'
        }`}
      >
        <span
          className={`absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
            checked ? 'right-1' : 'right-6'
          }`}
        />
      </button>
    </label>
  );
}

export function SectionCard({
  children,
  className = '',
  title,
  icon,
  action,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
  icon?: string;
  action?: ReactNode;
}) {
  return (
    <section className={`glass min-w-0 p-4 sm:p-5 ${className}`}>
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            {icon ? <Icon name={icon} size={17} className="text-cyan-300" /> : null}
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function EmptyState({
  icon = 'sparkles',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-white/10 px-4 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/5 text-cyan-200">
        <Icon name={icon} size={24} />
      </span>
      <p className="font-semibold">{title}</p>
      {description ? <p className="max-w-sm text-sm muted">{description}</p> : null}
      {action}
    </div>
  );
}
