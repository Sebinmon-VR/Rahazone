import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, isStaff } from '../lib/auth';
import type { Portfolio } from '../lib/types';
import { money, num, pct, date, daysUntil } from '../lib/format';
import { Card, Empty, KpiStrip, PageHeader, Spinner, ErrorBanner } from '../components/ui';
import MonthlyChart from '../components/MonthlyChart';

const linkBtn = 'text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap';

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<Portfolio | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Portfolio>('/projects/portfolio').then(setData).catch(e => setError(e.message)); }, []);

  if (error) return <ErrorBanner message={error} />;
  if (!data) return <Spinner />;
  const staff = isStaff(user); // whole-portfolio view
  const t = data.totals;
  const occupancy = t.items ? (t.rented / t.items) * 100 : 0;
  // Each headline figure opens the page that explains it.
  const pnl = staff ? '/accounts/pnl?period=all' : '/distributions';

  return (
    <div>
      <PageHeader title={`Good ${greeting()}, ${user?.name.split(' ')[0]}`}
        subtitle={staff ? 'Portfolio overview across all projects.' : 'Your share of income and expenses across the projects you hold.'} />

      <KpiStrip items={[
        { label: staff ? 'Net profit' : 'My net profit', value: money(t.net), tone: t.net >= 0 ? 'pos' : 'neg', hint: 'All time', to: pnl },
        { label: staff ? 'Income' : 'My income', value: money(t.income), hint: 'All time', to: staff ? pnl : '/projects' },
        { label: staff ? 'Expenses' : 'My expenses', value: money(t.expense), hint: 'All time', to: staff ? pnl : '/projects' },
        { label: 'Occupancy', value: `${num(occupancy)}%`, hint: `${t.rented} of ${t.items} units rented`, to: user?.role === 'admin' ? '/contracts' : '/projects' },
        { label: staff ? 'Total investment' : 'My investment', value: money(t.invested), hint: `${data.project_count} project${data.project_count === 1 ? '' : 's'}`, to: '/projects' },
        { label: user?.role === 'admin' ? 'Open feedback' : 'My feedback', value: data.feedback_count, hint: user?.role === 'admin' ? 'Unanswered' : 'Posts', to: '/feedback' },
      ]} />

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={staff ? 'Monthly income vs expense' : 'My monthly share'}>
          <MonthlyChart data={data.monthly} height={200} />
        </Card>

        {staff ? (
          <Card fill title="Contracts ending soon" padded={false} actions={user?.role === 'admin' && <Link to="/contracts" className={linkBtn}>All contracts</Link>}>
            {data.expiring_contracts.length === 0 ? <div className="px-4 py-6 text-center text-[13px] text-ink-3">Nothing expiring in the next 60 days.</div> : (
              <ul className="divide-y divide-line">
                {data.expiring_contracts.map(c => {
                  const d = daysUntil(c.end_date);
                  return (
                    <li key={c.id}>
                      <Link to={`/items/${c.item_id}`} className="flex items-center gap-2.5 px-4 py-2 hover:bg-slate-50">
                        <AlertCircle className={`h-4 w-4 shrink-0 ${d < 0 ? 'text-red-500' : d <= 30 ? 'text-amber-500' : 'text-ink-3'}`} />
                        <div className="min-w-0 flex-1 text-[13px]">
                          <div className="truncate"><span className="font-medium">{c.item_name}</span><span className="text-ink-3"> · {c.project_name}</span></div>
                          <div className="truncate text-xs text-ink-2">{c.tenant_name}</div>
                        </div>
                        <div className="text-right text-xs"><div>{date(c.end_date)}</div><div className={d < 0 ? 'text-red-600' : 'text-ink-3'}>{d < 0 ? `${-d}d overdue` : `${d}d left`}</div></div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        ) : <ProjectsCard fill data={data} staff={false} onOpen={id => navigate(`/projects/${id}`)} />}
      </div>

      {staff && <div className="mt-3"><ProjectsCard data={data} staff onOpen={id => navigate(`/projects/${id}`)} /></div>}
    </div>
  );
}

function ProjectsCard({ data, staff, onOpen, fill }: { data: Portfolio; staff: boolean; onOpen: (id: number) => void; fill?: boolean }) {
  return (
    <Card fill={fill} title="Projects" padded={false} actions={<Link to="/projects" className={linkBtn}>All projects</Link>}>
      {data.projects.length === 0 ? <Empty title="No projects yet" hint={staff ? 'Create your first project to get started.' : 'You have not been assigned shares in any project yet.'} /> : (
        <div className={fill ? '' : 'max-h-[300px] overflow-auto'}>
          <table className="tbl tbl-dense">
            <thead><tr><th>Project</th>{staff && <th>Units</th>}{staff ? <><th className="num">Income</th><th className="num">Expenses</th></> : <th className="num">My share</th>}<th className="num">{staff ? 'Net' : 'My net'}</th></tr></thead>
            <tbody>
              {data.projects.map(p => {
                const net = staff ? p.net : p.my_net ?? 0;
                return (
                  <tr key={p.id} className="clickable" onClick={() => onOpen(p.id)}>
                    {staff
                      ? <><td><span className="font-medium">{p.name}</span>{p.location && <span className="ml-2 text-xs text-ink-3">{p.location}</span>}</td>
                        <td className="whitespace-nowrap">{p.rented_count}/{p.item_count} rented</td></>
                      : <td><div className="font-medium">{p.name}</div><div className="text-xs text-ink-3">{p.rented_count}/{p.item_count} units rented</div></td>}
                    {staff ? <><td className="num">{money(p.income)}</td><td className="num">{money(p.expense)}</td></> : <td className="num">{pct(p.share_percent)}</td>}
                    <td className={`num font-medium ${net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{money(net)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function greeting() { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'; }
