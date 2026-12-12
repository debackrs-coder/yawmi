'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';

const LINKS = [
  { href: '/', label: 'الرئيسية', icon: 'home' },
  { href: '/schedule/', label: 'الجدول', icon: 'calendar' },
  { href: '/stats/', label: 'الإحصائيات', icon: 'chart' },
  { href: '/settings/', label: 'الإعدادات', icon: 'settings' },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname.startsWith(href.replace(/\/$/, ''));
}

export default function Nav() {
  const pathname = usePathname() ?? '/';

  return (
    <>
      <header className="mb-6 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-3" aria-label="يومي — الرئيسية">
          <span className="relative grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-cyan-300 to-violet-400 text-slate-950 shadow-glow">
            <Icon name="clock" size={24} strokeWidth={2} />
          </span>
          <span className="leading-tight">
            <span className="block text-lg font-bold tracking-tight">يومي</span>
            <span className="block text-[11px] uppercase tracking-[0.3em] muted">YAWMI</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 rounded-2xl border border-white/10 bg-white/5 p-1 backdrop-blur lg:flex">
          {LINKS.map((link) => {
            const active = isActive(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`btn !rounded-xl !px-4 !py-2 ${
                  active
                    ? '!border-white/10 !bg-white/10 !text-white'
                    : '!bg-transparent !text-slate-300 hover:!bg-white/5'
                }`}
              >
                <Icon name={link.icon} size={17} />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <Link href="/task/" className="btn btn-primary hidden sm:inline-flex">
          <Icon name="plus" size={18} />
          مهمة جديدة
        </Link>

        <Link
          href="/task/"
          className="btn btn-primary !rounded-2xl !px-3 sm:hidden"
          aria-label="إضافة مهمة"
        >
          <Icon name="plus" size={20} />
        </Link>
      </header>

      <nav
        className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-stretch justify-between gap-1 rounded-2xl border border-white/10 bg-slate-950/80 p-1.5 shadow-2xl backdrop-blur-xl lg:hidden"
        style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {LINKS.map((link) => {
          const active = isActive(pathname, link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition ${
                active ? 'bg-white/10 text-cyan-200' : 'text-slate-400'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon name={link.icon} size={20} />
              {link.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
