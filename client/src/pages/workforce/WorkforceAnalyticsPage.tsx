import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Download, Printer, ShieldCheck, Users, Wallet } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Button, Card, CardGridSkeleton, Select } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { downloadCsvFile, fmtCurrency, fmtDateOnly } from '../../lib/utils';

const PIE_COLORS = ['#059669', '#0ea5e9', '#f59e0b', '#e11d48'];

export function WorkforceAnalyticsPage() {
  const [days, setDays] = useState(14);

  const { data, isLoading } = useQuery<any>({
    queryKey: ['enterprise', 'workforce-analytics', days],
    queryFn: () => apiFetch(`/enterprise/workforce-analytics?days=${days}`),
  });

  const kpis = data?.kpis ?? {};
  const headcountByDept: any[] = data?.headcountByDept ?? [];
  const attendanceTrend: any[] = data?.attendanceTrend ?? [];
  const payrollBreakdown: any[] = data?.payrollBreakdown ?? [];

  const handleExportCsv = () => {
    downloadCsvFile(
      `workforce-analytics-${days}d.csv`,
      ['Department', 'Code', 'Headcount', 'Budget'],
      headcountByDept.map((d) => [d.department, d.code, d.count, Number(d.budget ?? 0).toFixed(2)]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Workforce Analytics</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
            Executive view of headcount distribution, attendance &amp; overtime trends, payroll structure, and compliance readiness.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="w-36">
            <option value="7">Last 7 Days</option>
            <option value="14">Last 14 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </Select>
          <Button variant="secondary" onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print / PDF
          </Button>
        </div>
      </div>

      {isLoading ? (
        <CardGridSkeleton count={4} />
      ) : (
        <>
          {/* KPI Strip with Drill-Down Links */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Link to="/employees" className="block h-full">
              <KpiCard
                title="Active Headcount"
                value={kpis.activeHeadcount ?? 0}
                icon={Users}
                tone="sky"
                subtitle={`${kpis.onLeaveCount ?? 0} currently on leave`}
                trendIcon="none"
              />
            </Link>
            <Link to="/attendance" className="block h-full">
              <KpiCard
                title={`Attendance Rate (${days}d)`}
                value={`${kpis.attendanceRate ?? 0}%`}
                icon={CheckCircle2}
                tone="lime"
                subtitle={`${kpis.presentMarks ?? 0} present check-ins`}
                progress={Number(kpis.attendanceRate ?? 0)}
                trendIcon="up"
              />
            </Link>
            <Link to="/payroll" className="block h-full">
              <KpiCard
                title="Gross Payroll"
                value={fmtCurrency(kpis.grossPayroll ?? 0)}
                icon={Wallet}
                tone="butter"
                subtitle={`Net: ${fmtCurrency(kpis.netPayroll ?? 0)}`}
                trendIcon="none"
              />
            </Link>
            <Link to="/credentialing" className="block h-full">
              <KpiCard
                title="Compliance Readiness"
                value={kpis.verifiedCredentials ?? 0}
                icon={ShieldCheck}
                tone="aqua"
                subtitle={`Verified creds · ${kpis.completedTrainings ?? 0} trainings done`}
                trendIcon="none"
              />
            </Link>
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">Headcount by Department</h2>
                  <p className="text-xs text-slate-500">Active staff distribution across hospital units</p>
                </div>
                <Link to="/departments" className="text-xs text-emerald-600 hover:underline">Manage →</Link>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={headcountByDept} margin={{ top: 8, right: 12, left: -12, bottom: 48 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" interval={0} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: any) => [val, 'Staff']}
                      labelFormatter={(code) => headcountByDept.find((d) => d.code === code)?.department ?? code}
                    />
                    <Bar dataKey="count" name="Staff Count" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">Payroll Cost Breakdown</h2>
                  <p className="text-xs text-slate-500">Base salary, allowances, overtime, and deductions</p>
                </div>
                <Link to="/payroll" className="text-xs text-emerald-600 hover:underline">Details →</Link>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={payrollBreakdown}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="45%"
                      innerRadius={52}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {payrollBreakdown.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => fmtCurrency(Number(val))} />
                    <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Attendance & Overtime Trend */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">Attendance &amp; Overtime Trend ({days} days)</h2>
                <p className="text-xs text-slate-500">Daily present, late, and leave counts overlaid with total overtime hours</p>
              </div>
              <Link to="/attendance" className="text-xs text-emerald-600 hover:underline">Attendance →</Link>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={attendanceTrend} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tickFormatter={(v) => fmtDateOnly(v).replace(/,\s*\d{4}$/, '')} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip labelFormatter={(v) => fmtDateOnly(v)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="present" name="Present" stackId="a" fill="#059669" />
                  <Bar yAxisId="left" dataKey="late" name="Late" stackId="a" fill="#f59e0b" />
                  <Bar yAxisId="left" dataKey="leave" name="Leave" stackId="a" fill="#94a3b8" />
                  <Line yAxisId="right" type="monotone" dataKey="overtime" name="Overtime (hrs)" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
