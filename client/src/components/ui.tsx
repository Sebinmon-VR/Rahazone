import { useEffect, useState, type ReactNode, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { X, Loader2, Inbox, ChevronLeft, ChevronRight, Search, ArrowUpRight } from 'lucide-react';
import { currencyCode } from '../lib/format';

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <div className="mb-4">
      {back && <div className="mb-1.5 text-[13px]">{back}</div>}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
          {subtitle && <div className="mt-0.5 text-[13px] text-ink-2">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/**
 * `fill` makes the card as tall as its grid row (set by its neighbours) and scrolls its own
 * content, so a long list never stretches the page. On narrow screens it gets a fixed height.
 */
export function Card({ children, className = '', title, actions, padded = true, fill }:
  { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; padded?: boolean; fill?: boolean }) {
  const head = (title || actions) && (
    <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 border-b border-line">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
  if (fill) return (
    <div className={`relative h-80 lg:h-auto lg:min-h-64 ${className}`}>
      <div className="card absolute inset-0 flex flex-col overflow-hidden">
        {head}
        <div className={`min-h-0 flex-1 overflow-auto ${padded ? 'p-4' : ''}`}>{children}</div>
      </div>
    </div>
  );
  return (
    <div className={`card ${className}`}>
      {head}
      <div className={padded ? 'p-4' : ''}>{children}</div>
    </div>
  );
}

/** A headline figure. With `to` or `onClick` the whole card opens the page behind the number. */
export function Stat({ label, value, hint, tone, to, onClick }:
  { label: string; value: ReactNode; hint?: ReactNode; tone?: 'pos' | 'neg' | 'neutral'; to?: string; onClick?: () => void }) {
  const color = tone === 'pos' ? 'text-emerald-700' : tone === 'neg' ? 'text-red-600' : 'text-ink';
  const body = (
    <>
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">
        <span className="truncate">{label}</span>
        {(to || onClick) && <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition group-hover:opacity-100" />}
      </div>
      <div className={`mt-1 truncate text-xl font-semibold tracking-tight tabular-nums ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 truncate text-xs text-ink-2">{hint}</div>}
    </>
  );
  const cls = 'card block w-full px-4 py-3 text-left';
  const live = `${cls} group transition hover:border-brand-500/50 hover:bg-brand-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30`;
  if (to) return <Link to={to} className={live}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={live}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

const badgeTones: Record<string, string> = {
  rented: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  vacant: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  maintenance: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  expired: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  terminated: 'bg-red-50 text-red-700 ring-red-600/20',
  income: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  expense: 'bg-orange-50 text-orange-700 ring-orange-600/20',
  admin: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  accountant: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  user: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  completed: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  planning: 'bg-blue-50 text-blue-700 ring-blue-600/20',
};
export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const cls = badgeTones[tone || String(children)] || 'bg-slate-100 text-slate-700 ring-slate-500/20';
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset capitalize whitespace-nowrap ${cls}`}>{children}</span>;
}

export function Spinner({ className = '' }: { className?: string }) {
  return <div className={`flex justify-center py-16 text-ink-3 ${className}`}><Loader2 className="h-6 w-6 animate-spin" /></div>;
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center">
      <div className="rounded-full bg-slate-100 p-3 text-ink-3"><Inbox className="h-5 w-5" /></div>
      <div className="mt-3 text-sm font-medium">{title}</div>
      {hint && <div className="mt-1 text-sm text-ink-2 max-w-sm">{hint}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message }: { message?: string | null }) {
  if (!message) return null;
  return <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{message}</div>;
}

export function Modal({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean | 'xl' }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 p-0 sm:p-4" onMouseDown={onClose}>
      <div className={`w-full ${wide === 'xl' ? 'sm:max-w-5xl' : wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'} max-h-[92vh] overflow-y-auto rounded-t-xl sm:rounded-xl bg-white shadow-xl`}
        onMouseDown={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-line sticky top-0 bg-white z-10">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button className="btn-ghost -mr-2 p-1.5" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export type FieldDef = {
  name: string; label: string;
  type?: 'text' | 'number' | 'date' | 'email' | 'password' | 'textarea' | 'select' | 'tel';
  options?: { value: string | number; label: string }[];
  /** For text fields: values offered in a dropdown while still allowing free typing. */
  suggestions?: string[];
  required?: boolean; placeholder?: string; hint?: string; span?: 1 | 2; step?: string;
};

type Values = Record<string, unknown>;
const toStr = (v: unknown) => (v == null || typeof v === 'object' ? '' : String(v));

/** Generic modal form driven by a field list. */
export function FormModal({ title, fields: fieldsProp, initial = {}, onSubmit, onClose, submitLabel = 'Save', wide, footer }: {
  title: ReactNode; fields: FieldDef[] | ((values: Record<string, string>) => FieldDef[]); initial?: Values;
  onSubmit: (values: Record<string, string>) => Promise<void>; onClose: () => void; submitLabel?: string; wide?: boolean; footer?: ReactNode;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const names = (typeof fieldsProp === 'function' ? fieldsProp({}) : fieldsProp).map(f => f.name);
    return Object.fromEntries(names.map(n => [n, toStr(initial[n])]));
  });
  const fields = typeof fieldsProp === 'function' ? fieldsProp(values) : fieldsProp;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null); setBusy(true);
    try { await onSubmit(values); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  const set = (name: string, v: string) => setValues(s => ({ ...s, [name]: v }));

  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      <form onSubmit={submit} className="space-y-4">
        <div className={`grid gap-4 ${wide ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
          {fields.map(f => (
            <Field key={f.name} label={f.label.replace('{cur}', currencyCode()) + (f.required ? ' *' : '')} hint={f.hint}
              className={f.span === 2 || (!wide) ? 'sm:col-span-2' : ''}>
              {f.type === 'textarea' ? (
                <textarea className="input min-h-[88px]" value={values[f.name]} placeholder={f.placeholder}
                  required={f.required} onChange={e => set(f.name, e.target.value)} />
              ) : f.type === 'select' ? (
                <select className="input" value={values[f.name]} required={f.required} onChange={e => set(f.name, e.target.value)}>
                  {!f.required && <option value="">—</option>}
                  {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <>
                  <input className="input" type={f.type || 'text'} value={values[f.name]} placeholder={f.placeholder}
                    list={f.suggestions ? `${f.name}-suggestions` : undefined}
                    required={f.required} step={f.step ?? (f.type === 'number' ? 'any' : undefined)} onChange={e => set(f.name, e.target.value)} />
                  {f.suggestions && <datalist id={`${f.name}-suggestions`}>{f.suggestions.map(s => <option key={s} value={s} />)}</datalist>}
                </>
              )}
            </Field>
          ))}
        </div>
        <ErrorBanner message={error} />
        <div className="flex items-center justify-between gap-2 pt-1">
          <div>{footer}</div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{submitLabel}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string; count?: number }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line mb-4 -mx-1 px-1 print:hidden">
      {tabs.map(t => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={`relative px-3 py-2 text-[13px] whitespace-nowrap transition ${value === t.key ? 'text-brand-600 font-medium' : 'text-ink-2 hover:text-ink'}`}>
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-ink-2">{t.count}</span>}
          {value === t.key && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600" />}
        </button>
      ))}
    </div>
  );
}

export function ConfirmButton({ onConfirm, children, className = 'btn-danger', message = 'Are you sure? This cannot be undone.' }:
  { onConfirm: () => Promise<void> | void; children: ReactNode; className?: string; message?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className={className} disabled={busy} onClick={async () => {
      if (!window.confirm(message)) return;
      setBusy(true); try { await onConfirm(); } finally { setBusy(false); }
    }}>{children}</button>
  );
}

// ----- Dense data screens -----

export interface Kpi { label: string; value: ReactNode; hint?: ReactNode; tone?: 'pos' | 'neg'; to?: string; onClick?: () => void }

/** Headline figures in one bordered strip. A figure with `to` or `onClick` opens the page behind it. */
export function KpiStrip({ items }: { items: Kpi[] }) {
  return (
    <div className="card grid grid-cols-2 overflow-hidden sm:grid-cols-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:divide-x lg:divide-line">
      {items.map(k => {
        const live = !!(k.to || k.onClick);
        const cls = `group min-w-0 border-b border-line px-4 py-2.5 text-left lg:border-b-0 ${live ? 'transition hover:bg-brand-50/50 focus-visible:outline-none focus-visible:bg-brand-50/60' : ''}`;
        const body = (
          <>
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">
              <span className="truncate">{k.label}</span>
              {live && <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition group-hover:opacity-100" />}
            </div>
            <div className={`mt-0.5 truncate text-lg font-semibold tracking-tight tabular-nums ${k.tone === 'pos' ? 'text-emerald-700' : k.tone === 'neg' ? 'text-red-600' : ''}`}>{k.value}</div>
            {k.hint && <div className="truncate text-xs text-ink-2">{k.hint}</div>}
          </>
        );
        if (k.to) return <Link key={k.label} to={k.to} className={cls}>{body}</Link>;
        if (k.onClick) return <button key={k.label} type="button" onClick={k.onClick} className={cls}>{body}</button>;
        return <div key={k.label} className={cls}>{body}</div>;
      })}
    </div>
  );
}

/** True while the browser is printing, so paged lists can print in full. */
export function usePrinting() {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const on = () => flushSync(() => setPrinting(true)); // must be on screen before the print snapshot
    const off = () => setPrinting(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => { window.removeEventListener('beforeprint', on); window.removeEventListener('afterprint', off); };
  }, []);
  return printing;
}

/** Splits a list into pages. Printing shows every row. */
export function usePaged<T>(list: T[], size = 20) {
  const [page, setPage] = useState(1);
  const printing = usePrinting();
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(page, pages);
  const start = (current - 1) * size;
  return {
    rows: printing ? list : list.slice(start, start + size),
    page: current, pages, setPage, total: list.length,
    from: list.length ? start + 1 : 0, to: Math.min(start + size, list.length),
  };
}

export function Pager({ paged, noun = 'rows' }: { paged: { page: number; pages: number; setPage: (p: number) => void; total: number; from: number; to: number }; noun?: string }) {
  const { page, pages, setPage, total, from, to } = paged;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-1.5 text-xs text-ink-2 print:hidden">
      <span className="tabular-nums">{total === 0 ? `No ${noun}` : `${from}–${to} of ${total} ${noun}`}</span>
      <div className="flex items-center gap-1">
        <button className="btn-icon disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span className="px-1 tabular-nums">{page} / {pages}</span>
        <button className="btn-icon disabled:opacity-40" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search', className = 'w-56' }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
      <input className="input !pl-8" type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

/** A small set of mutually exclusive choices shown as one joined control. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { key: T; label: string; count?: number }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-md border border-line bg-white p-0.5">
      {options.map(o => (
        <button key={o.key} onClick={() => onChange(o.key)}
          className={`rounded px-2.5 py-1 text-[13px] leading-5 whitespace-nowrap transition ${value === o.key ? 'bg-brand-600 text-white font-medium' : 'text-ink-2 hover:text-ink'}`}>
          {o.label}{o.count !== undefined && <span className={`ml-1.5 text-[11px] ${value === o.key ? 'text-white/80' : 'text-ink-3'}`}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
