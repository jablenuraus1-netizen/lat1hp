import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, CreditCard, Download, FileText, MinusCircle, Plus, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input, Select } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { fmtCurrency, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const formatPeriod = (m: number, y: number) => `${MONTHS[m - 1] ?? m} ${y}`;

export function PayrollPage() {
  const qc = useQueryClient();
  const now = new Date();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const { data: items = [], isLoading, error, refetch } = useQuery<any[]>({
    queryKey: ['payroll'],
    queryFn: () => apiFetch('/payroll'),
  });

  const periods = useMemo(() => {
    const set = new Set<string>();
    items.forEach((p) => set.add(`${p.year}-${String(p.month).padStart(2, '0')}`));
    return Array.from(set).sort().reverse();
  }, [items]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    items.forEach((p) => {
      if (p.employee?.department?.name) set.add(p.employee.department.name);
    });
    return sortByNameAsc(Array.from(set));
  }, [items]);

  const totals = useMemo(() => {
    return items.reduce(
      (acc, p) => {
        acc.base += Number(p.baseSalary ?? 0);
        acc.allowances += Number(p.allowances ?? 0);
        acc.overtime += Number(p.overtimePay ?? 0);
        acc.gross += Number(p.grossSalary ?? 0);
        acc.deductions += Number(p.taxDeduction ?? 0) + Number(p.pfDeduction ?? 0);
        acc.tax += Number(p.taxDeduction ?? 0);
        acc.pf += Number(p.pfDeduction ?? 0);
        acc.net += Number(p.netSalary ?? 0);
        if (p.status === 'PAID') acc.paidCount += 1;
        else if (p.status === 'APPROVED') acc.approvedCount += 1;
        else acc.pendingCount += 1;
        return acc;
      },
      { base: 0, allowances: 0, overtime: 0, gross: 0, deductions: 0, tax: 0, pf: 0, net: 0, paidCount: 0, approvedCount: 0, pendingCount: 0 },
    );
  }, [items]);

  const genMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/payroll/generate', {
        method: 'POST',
        body: JSON.stringify({ month: Number(month), year: Number(year) }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['payroll'] });
      setOpen(false);
      toast.success(`Payroll generated for ${fmtPlural(res?.count ?? 0, 'employee')}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to generate payroll'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/payroll/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['payroll'] });
      toast.success(`Payroll marked as ${fmtEnum(vars.status)}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update payroll status'),
  });

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'employee',
      label: 'Employee',
      accessor: (r) => `${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''}`.trim(),
      sortable: true,
      minWidth: 165,
      mobilePrimary: true,
      render: (r) => (
        <div className="leading-tight">
          <div className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">
            {r.employee?.firstName} {r.employee?.lastName}
          </div>
          <div className="text-[11px] font-mono text-slate-500">{r.employee?.employeeCode ?? '—'}</div>
        </div>
      ),
    },
    {
      id: 'department',
      label: 'Role & Dept',
      accessor: (r) => r.employee?.department?.name ?? '—',
      sortable: true,
      filterType: 'select',
      filterOptions: departments.map((d) => ({ value: d, label: d })),
      minWidth: 155,
      render: (r) => (
        <div className="text-xs leading-tight">
          <div className="font-medium text-slate-700 dark:text-slate-300">{r.employee?.designation ?? '—'}</div>
          <div className="text-slate-500">{r.employee?.department?.name ?? '—'}</div>
        </div>
      ),
    },
    {
      id: 'period',
      label: 'Period',
      accessor: (r) => `${r.year}-${String(r.month).padStart(2, '0')}`,
      sortable: true,
      filterType: 'select',
      filterOptions: periods.map((key) => {
        const [y, m] = key.split('-').map(Number);
        return { value: key, label: formatPeriod(m, y) };
      }),
      minWidth: 100,
      mobileSecondary: true,
      render: (r) => <span className="text-xs font-medium whitespace-nowrap">{formatPeriod(r.month, r.year)}</span>,
    },
    {
      id: 'baseSalary',
      label: 'Base',
      align: 'right',
      accessor: (r) => Number(r.baseSalary ?? 0),
      sortable: true,
      minWidth: 105,
      render: (r) => <span className="font-mono text-xs tabular-nums whitespace-nowrap">{fmtCurrency(r.baseSalary)}</span>,
    },
    {
      id: 'allowances',
      label: 'Allow.',
      align: 'right',
      accessor: (r) => Number(r.allowances ?? 0),
      sortable: true,
      defaultHidden: true,
      minWidth: 95,
      render: (r) => <span className="font-mono text-xs tabular-nums whitespace-nowrap">{fmtCurrency(r.allowances)}</span>,
    },
    {
      id: 'overtimePay',
      label: 'OT',
      align: 'right',
      accessor: (r) => Number(r.overtimePay ?? 0),
      sortable: true,
      minWidth: 95,
      render: (r) => <span className="font-mono text-xs tabular-nums whitespace-nowrap text-blue-600">{fmtCurrency(r.overtimePay)}</span>,
    },
    {
      id: 'deductions',
      label: 'Tax+PF',
      align: 'right',
      accessor: (r) => Number(r.taxDeduction ?? 0) + Number(r.pfDeduction ?? 0),
      sortable: true,
      minWidth: 100,
      render: (r) => {
        const ded = Number(r.taxDeduction ?? 0) + Number(r.pfDeduction ?? 0);
        return (
          <span
            className="font-mono text-xs tabular-nums whitespace-nowrap text-rose-600"
            title={`Tax: ${fmtCurrency(r.taxDeduction)} | PF: ${fmtCurrency(r.pfDeduction)}`}
          >
            -{fmtCurrency(ded)}
          </span>
        );
      },
    },
    {
      id: 'grossSalary',
      label: 'Gross',
      align: 'right',
      accessor: (r) => Number(r.grossSalary ?? 0),
      sortable: true,
      minWidth: 110,
      render: (r) => <span className="font-mono text-xs font-medium tabular-nums whitespace-nowrap">{fmtCurrency(r.grossSalary)}</span>,
    },
    {
      id: 'netSalary',
      label: 'Net',
      align: 'right',
      accessor: (r) => Number(r.netSalary ?? 0),
      sortable: true,
      filterType: 'numberRange',
      minWidth: 115,
      render: (r) => (
        <span className="font-mono text-xs font-semibold tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">
          {fmtCurrency(r.netSalary)}
        </span>
      ),
    },
    {
      id: 'status',
      label: 'Status',
      accessor: (r) => r.status,
      sortable: true,
      filterType: 'select',
      filterOptions: sortByNameAsc(['APPROVED', 'DRAFT', 'PAID', 'PENDING'], fmtEnum).map((st) => ({
        value: st,
        label: fmtEnum(st),
      })),
      render: (r) => (
        <Badge tone={r.status === 'PAID' ? 'emerald' : r.status === 'APPROVED' ? 'blue' : 'amber'}>
          {fmtEnum(r.status)}
        </Badge>
      ),
    },
  ], [departments, periods]);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'approve',
      label: 'Approve',
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      variant: 'primary',
      hidden: (p) => p.status !== 'DRAFT' && p.status !== 'PENDING',
      onClick: (p) => statusMut.mutate({ id: p.id, status: 'APPROVED' }),
    },
    {
      id: 'paid',
      label: 'Mark Paid',
      icon: <CreditCard className="h-3.5 w-3.5" />,
      variant: 'primary',
      hidden: (p) => p.status !== 'APPROVED',
      onClick: (p) => statusMut.mutate({ id: p.id, status: 'PAID' }),
    },
    {
      id: 'payslip',
      label: 'Payslip PDF',
      icon: <FileText className="h-3.5 w-3.5" />,
      onClick: (p) =>
        downloadAuthFile(
          `/api/payroll/${p.id}/payslip`,
          `payslip-${p.employee?.employeeCode ?? p.id}-${p.year}-${p.month}.pdf`,
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Payroll</h1>
          <p className="text-sm text-slate-500">
            Generate monthly payroll runs with overtime &amp; deductions, approve payouts, download payslips, and export bank CSV.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadAuthFile('/api/payroll/export/bank-csv', 'payroll-bank-export.csv')}>
            <Download className="h-4 w-4" /> Bank CSV
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Generate Payroll
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="sky"
          title="Gross Payroll"
          value={fmtCurrency(totals.gross)}
          icon={Banknote}
          meta={`Base ${fmtCurrency(totals.base, 0)}`}
          subtitle={`${fmtPlural(items.length, 'payslip')} across ${fmtPlural(periods.length, 'period')}`}
          loading={isLoading}
        />

        <KpiCard
          tone="aqua"
          title="Net Payable"
          value={fmtCurrency(totals.net)}
          icon={CheckCircle2}
          progress={items.length > 0 ? Math.round((totals.paidCount / items.length) * 100) : 0}
          progressLabel={`${items.length > 0 ? Math.round((totals.paidCount / items.length) * 100) : 0}% disbursed (${totals.paidCount} paid)`}
          subtitle={totals.approvedCount > 0 ? `${totals.approvedCount} approved · ${totals.pendingCount} draft` : 'After tax & PF'}
          loading={isLoading}
        />

        <KpiCard
          tone="lime"
          title="Overtime & Allowances"
          value={fmtCurrency(totals.allowances + totals.overtime)}
          icon={TrendingUp}
          meta={`OT ${fmtCurrency(totals.overtime)} · Allow. ${fmtCurrency(totals.allowances)}`}
          subtitle={totals.gross > 0 ? `${Math.round(((totals.allowances + totals.overtime) / totals.gross) * 100)}% of gross payroll` : 'Earnings supplement'}
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="Total Deductions"
          value={fmtCurrency(totals.deductions)}
          icon={MinusCircle}
          progress={totals.gross > 0 ? Math.round((totals.deductions / totals.gross) * 100) : 0}
          progressLabel={`${totals.gross > 0 ? Math.round((totals.deductions / totals.gross) * 100) : 0}% effective deduction`}
          subtitle={`Tax ${fmtCurrency(totals.tax)} · PF ${fmtCurrency(totals.pf)}`}
          trendIcon="down"
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="payroll-runs"
        data={items}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search employee name, code, designation, department..."
        searchFields={(p) =>
          [p.employee?.firstName, p.employee?.lastName, p.employee?.employeeCode, p.employee?.designation, p.employee?.department?.name]
            .filter(Boolean).join(' ')
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'period', dir: 'desc' }]}
        itemLabel={['payslip', 'payslips']}
        exportFilename="evercare-payroll"
        emptyTitle="No payroll records found"
        emptyDescription="Generate monthly payroll or adjust your filters."
        drawerTitle={(p) => `Payslip — ${p.employee?.firstName ?? ''} ${p.employee?.lastName ?? ''} (${formatPeriod(p.month, p.year)})`}
        renderDrawer={(p, close) => {
          const ded = Number(p.taxDeduction ?? 0) + Number(p.pfDeduction ?? 0);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                    {p.employee?.firstName} {p.employee?.lastName}
                  </p>
                  <p className="text-xs text-slate-500">{p.employee?.designation ?? '—'} · {p.employee?.department?.name ?? '—'}</p>
                </div>
                <Badge tone={p.status === 'PAID' ? 'emerald' : p.status === 'APPROVED' ? 'blue' : 'amber'}>
                  {fmtEnum(p.status)}
                </Badge>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs space-y-1.5">
                <p className="font-semibold uppercase text-slate-500 mb-1">Earnings</p>
                <div className="flex justify-between"><span>Base Salary</span><span className="font-mono tabular-nums">{fmtCurrency(p.baseSalary)}</span></div>
                <div className="flex justify-between"><span>Allowances</span><span className="font-mono tabular-nums">{fmtCurrency(p.allowances)}</span></div>
                <div className="flex justify-between text-blue-600"><span>Overtime Pay</span><span className="font-mono tabular-nums">{fmtCurrency(p.overtimePay)}</span></div>
                <div className="flex justify-between font-semibold pt-1 border-t border-[#232A3F]/12 dark:border-[#EEF0F6]/12">
                  <span>Gross Salary</span><span className="font-mono tabular-nums">{fmtCurrency(p.grossSalary)}</span>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs space-y-1.5">
                <p className="font-semibold uppercase text-slate-500 mb-1">Deductions</p>
                <div className="flex justify-between text-rose-600"><span>Tax Deduction</span><span className="font-mono tabular-nums">-{fmtCurrency(p.taxDeduction)}</span></div>
                <div className="flex justify-between text-rose-600"><span>Provident Fund (PF)</span><span className="font-mono tabular-nums">-{fmtCurrency(p.pfDeduction)}</span></div>
                <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-[#232A3F]/12 dark:border-[#EEF0F6]/12">
                  <span>Net Payable (Total -{fmtCurrency(ded)})</span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{fmtCurrency(p.netSalary)}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() =>
                    downloadAuthFile(
                      `/api/payroll/${p.id}/payslip`,
                      `payslip-${p.employee?.employeeCode ?? p.id}-${p.year}-${p.month}.pdf`,
                    )
                  }
                >
                  <FileText className="h-4 w-4" /> Payslip PDF
                </Button>
                {(p.status === 'DRAFT' || p.status === 'PENDING') && (
                  <Button onClick={() => { statusMut.mutate({ id: p.id, status: 'APPROVED' }); close(); }}>
                    <CheckCircle2 className="h-4 w-4" /> Approve
                  </Button>
                )}
                {p.status === 'APPROVED' && (
                  <Button onClick={() => { statusMut.mutate({ id: p.id, status: 'PAID' }); close(); }}>
                    <CreditCard className="h-4 w-4" /> Mark Paid
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      />

      {open && (
        <QuickModal title="Generate Monthly Payroll" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); genMut.mutate(); }}>
            <p className="text-xs text-slate-500">
              Automatically calculates base salary, 15% allowances, overtime pay from attendance logs, and tax/PF deductions for all active staff.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Month</label>
                <Select value={String(month)} onChange={(e) => setMonth(Number(e.target.value))}>
                  {MONTHS.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>{mName}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Year</label>
                <Input required type="number" min={2020} max={2035} value={year} onChange={(e) => setYear(Number(e.target.value))} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={genMut.isPending}>
                {genMut.isPending ? 'Generating...' : 'Generate Payroll'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
