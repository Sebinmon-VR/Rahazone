import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Building2, Banknote, MessageSquare, Landmark, Receipt, CalendarDays, BookOpenText, Scale, TrendingUp, Columns2,
  ListTree, SlidersHorizontal, FileSignature, Users, Settings, LogOut, Menu, X, type LucideIcon,
} from 'lucide-react';
import { useAuth, isStaff } from '../lib/auth';

interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; admin?: boolean; staff?: boolean }
interface NavSection { label?: string; items: NavItem[] }

/** The accounts pages sit directly in the menu, grouped the way an accountant works: books, reports, setup. */
const sections: NavSection[] = [
  { items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/projects', label: 'Projects', icon: Building2 },
    { to: '/distributions', label: 'Distributions', icon: Banknote },
    { to: '/feedback', label: 'Feedback', icon: MessageSquare },
  ] },
  { label: 'Books', items: [
    { to: '/accounts', label: 'Overview', icon: Landmark, end: true, staff: true },
    { to: '/accounts/vouchers', label: 'Vouchers', icon: Receipt, staff: true },
    { to: '/accounts/daybook', label: 'Day book', icon: CalendarDays, staff: true },
    { to: '/accounts/ledger', label: 'Ledger', icon: BookOpenText, staff: true },
  ] },
  { label: 'Reports', items: [
    { to: '/accounts/trial', label: 'Trial balance', icon: Scale, staff: true },
    { to: '/accounts/pnl', label: 'Profit & loss', icon: TrendingUp, staff: true },
    { to: '/accounts/balance', label: 'Balance sheet', icon: Columns2, staff: true },
  ] },
  { label: 'Setup', items: [
    { to: '/accounts/chart', label: 'Chart of accounts', icon: ListTree, staff: true },
    { to: '/accounts/settings', label: 'Accounting settings', icon: SlidersHorizontal, staff: true },
    { to: '/contracts', label: 'Contracts', icon: FileSignature, admin: true },
    { to: '/users', label: 'Users', icon: Users, admin: true },
    { to: '/settings', label: 'My settings', icon: Settings },
  ] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const allowed = (n: NavItem) => (!n.admin || user?.role === 'admin') && (!n.staff || isStaff(user));
  const visible = sections.map(s => ({ ...s, items: s.items.filter(allowed) })).filter(s => s.items.length > 0);
  const roleLabel = user?.role === 'admin' ? 'Administrator' : user?.role === 'accountant' ? 'Accountant' : 'Shareholder';

  const nav = (
    <nav className="flex flex-col gap-4">
      {visible.map((s, i) => (
        <div key={s.label || i}>
          {s.label && <div className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">{s.label}</div>}
          <div className="flex flex-col gap-px">
            {s.items.map(n => (
              <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}
                className={({ isActive }) => `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition ${
                  isActive ? 'bg-brand-600 text-white font-medium' : 'text-slate-300 hover:bg-nav-hover hover:text-white'}`}>
                <n.icon className="h-4 w-4 shrink-0 opacity-80" />{n.label}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  const userBlock = (
    <div className="flex items-center gap-2.5 border-t border-nav-line px-1 pt-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-nav-hover text-[11px] font-semibold text-slate-200">
        {user?.name.split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-white">{user?.name}</div>
        <div className="truncate text-[11px] text-slate-400">{roleLabel}</div>
      </div>
      <button className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-nav-hover hover:text-white" title="Sign out"
        onClick={() => { logout(); navigate('/login'); }}><LogOut className="h-4 w-4" /></button>
    </div>
  );

  return (
    <div className="flex h-full overflow-hidden print:block print:h-auto print:overflow-visible">
      <aside className="hidden lg:flex print:!hidden w-[216px] shrink-0 flex-col bg-nav px-2.5 py-3.5">
        <Brand />
        <div className="mt-5 flex-1 overflow-y-auto">{nav}</div>
        {userBlock}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="lg:hidden print:hidden flex items-center justify-between bg-nav px-3 py-2.5">
          <Brand />
          <button className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-300 hover:bg-nav-hover" onClick={() => setOpen(o => !o)} aria-label="Menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>
        {open && (
          <div className="lg:hidden print:hidden max-h-[70vh] overflow-y-auto bg-nav px-2.5 pb-3">
            {nav}
            <div className="mt-3">{userBlock}</div>
          </div>
        )}
        {/* The page scrolls here, inside the frame; long tables scroll inside themselves. */}
        <main className="flex-1 overflow-y-auto print:overflow-visible">
          <div className="mx-auto w-full max-w-[1440px] px-4 py-4 sm:px-6 print:max-w-none print:p-0">
            <Outlet />
          </div>
          <p className="px-4 pb-4 pt-2 text-center text-xs text-ink-2 print:hidden">
          Developed by Hamdaz Technologies · <a className="font-medium hover:underline" href="https://hamdaz.com" target="_blank" rel="noreferrer">hamdaz.com</a>
        </p>
        </main>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2 px-2">
      <div className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-500 text-white"><Building2 className="h-4 w-4" /></div>
      <span className="text-[15px] font-semibold tracking-tight text-white">Rahazone</span>
    </div>
  );
}
