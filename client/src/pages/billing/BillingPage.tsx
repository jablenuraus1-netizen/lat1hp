import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  CreditCard,
  FileCheck,
  FileDown,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input, Select } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtDoctorName, fmtEnum, fmtPlural, getDoctorVisitFee, sortByNameAsc } from '../../lib/utils';

type LineItem = { description: string; category: string; quantity: number; unitPrice: number };

const statusTone = (s: string) =>
  s === 'PAID' ? 'emerald' : s === 'PARTIAL' ? 'amber' : s === 'VOID' ? 'neutral' : 'rose';

export function BillingPage() {
  const qc = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [patientId, setPatientId] = useState('');
  const [payerId, setPayerId] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [taxRate, setTaxRate] = useState(5);
  const [taxExempt, setTaxExempt] = useState(false);
  const [discountType, setDiscountType] = useState<'FIXED' | 'PERCENT'>('FIXED');
  const [discountValue, setDiscountValue] = useState(0);
  const [notes, setNotes] = useState('');
  const [consultDoctorId, setConsultDoctorId] = useState('');
  const [consultVisitType, setConsultVisitType] = useState<'OPD' | 'FOLLOW_UP'>('OPD');
  const [lines, setLines] = useState<LineItem[]>([{ description: '', category: 'CONSULTATION', quantity: 1, unitPrice: 1000 }]);

  const [voidInv, setVoidInv] = useState<any | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [payInv, setPayInv] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CARD', reference: '', notes: '' });

  const { data: invoices = [], isLoading, error, refetch } = useQuery<any[]>({
    queryKey: ['invoices'],
    queryFn: () => apiFetch('/billing/invoices'),
  });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=500');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=500');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: providers = [] } = useQuery<any[]>({
    queryKey: ['insurance-providers'],
    queryFn: () => apiFetch('/insurance/providers'),
  });

  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`),
    [patients],
  );
  const sortedProviders = useMemo(
    () => sortByNameAsc(providers, (p: any) => p.name ?? ''),
    [providers],
  );
  const sortedDoctors = useMemo(() => {
    const matched = employees.filter((e: any) => {
      const deptName = String(e.department?.name ?? '');
      if (/administration|hr|human resource|finance|billing|it\b/i.test(deptName)) return false;
      return (
        /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i.test(
          `${e.designation ?? ''} ${e.specialization ?? ''}`,
        ) || /^dr\.?\s/i.test(String(e.firstName ?? ''))
      );
    });
    return sortByNameAsc(matched.length > 0 ? matched : employees, (d: any) => fmtDoctorName(d));
  }, [employees]);

  const applyDoctorConsultationFee = (docId: string, visitType: 'OPD' | 'FOLLOW_UP') => {
    setConsultDoctorId(docId);
    setConsultVisitType(visitType);
    const doc = sortedDoctors.find((d: any) => d.id === docId);
    if (!doc) return;
    const fee = getDoctorVisitFee(doc, visitType);
    const label = visitType === 'FOLLOW_UP' ? 'Follow-up Consultation' : 'Consultation';
    const desc = `${label} — ${fmtDoctorName(doc)}${doc.specialization ? ` (${doc.specialization})` : ''}`;
    setLines((prev) => {
      const idx = prev.findIndex((it) => it.category === 'CONSULTATION');
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], description: desc, category: 'CONSULTATION', unitPrice: fee || next[idx].unitPrice };
        return next;
      }
      return [{ description: desc, category: 'CONSULTATION', quantity: 1, unitPrice: fee || 1000 }, ...prev];
    });
  };

  const subtotal = lines.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
  const discountAmount = Math.min(
    subtotal,
    discountType === 'PERCENT'
      ? subtotal * (Math.max(0, Math.min(100, discountValue)) / 100)
      : Math.max(0, discountValue),
  );
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const tax = taxExempt ? 0 : Math.round(taxableBase * (Math.max(0, taxRate) / 100) * 100) / 100;
  const total = Math.max(0, Math.round((taxableBase + tax) * 100) / 100);

  const openCreate = () => {
    setEditing(null);
    setPatientId('');
    setPayerId('');
    setConsultDoctorId('');
    setConsultVisitType('OPD');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setTaxRate(5);
    setTaxExempt(false);
    setDiscountType('FIXED');
    setDiscountValue(0);
    setNotes('');
    setLines([{ description: '', category: 'CONSULTATION', quantity: 1, unitPrice: 1000 }]);
    setModalOpen(true);
  };

  const openEdit = (inv: any) => {
    setEditing(inv);
    setPatientId(inv.patientId);
    setPayerId(inv.payerId ?? '');
    setIssueDate((inv.issueDate ?? inv.createdAt).slice(0, 10));
    setDueDate((inv.dueDate ?? inv.createdAt).slice(0, 10));
    setTaxRate(Number(inv.taxRate ?? 5));
    setTaxExempt(Boolean(inv.taxExempt));
    setDiscountType(inv.discountType === 'PERCENT' ? 'PERCENT' : 'FIXED');
    setDiscountValue(Number(inv.discountValue ?? inv.discount ?? 0));
    setNotes(inv.notes ?? '');
    setLines(
      (inv.items ?? []).length > 0
        ? inv.items.map((it: any) => ({ description: it.description, category: it.category, quantity: it.quantity, unitPrice: it.unitPrice }))
        : [{ description: '', category: 'CONSULTATION', quantity: 1, unitPrice: 1000 }],
    );
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/billing/invoices/${editing.id}` : '/billing/invoices', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          patientId,
          payerId: payerId || null,
          issueDate,
          dueDate,
          taxRate: Number(taxRate),
          taxExempt,
          discountType,
          discountValue: Number(discountValue),
          discount: discountAmount,
          notes,
          items: lines,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['enterprise', 'rcm'] });
      toast.success(editing ? 'Invoice updated' : 'Invoice created');
      setModalOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const voidMut = useMutation({
    mutationFn: () =>
      apiFetch(`/billing/invoices/${voidInv.id}/void`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: voidReason }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success('Invoice voided');
      setVoidInv(null);
      setVoidReason('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const payMut = useMutation({
    mutationFn: () =>
      apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: payInv.id,
          amount: Number(payForm.amount),
          method: payForm.method,
          reference: payForm.reference || undefined,
          notes: payForm.notes || undefined,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      toast.success('Payment recorded');
      setPayInv(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const active = invoices.filter((i) => i.status !== 'VOID');
    const totalBilled = active.reduce((s, i) => s + Number(i.totalAmount ?? 0), 0);
    const grossCollected = active.reduce((s, i) => s + Number(i.grossPaid ?? i.paidAmount ?? 0), 0);
    const refunded = active.reduce((s, i) => s + Number(i.refundedAmount ?? 0), 0);
    const netCollected = active.reduce((s, i) => s + Number(i.paidAmount ?? 0), 0);
    const outstanding = active.reduce((s, i) => s + Math.max(0, Number(i.totalAmount ?? 0) - Number(i.paidAmount ?? 0)), 0);
    const openCount = active.filter((i) => Math.max(0, Number(i.totalAmount ?? 0) - Number(i.paidAmount ?? 0)) > 0).length;
    const paidCount = active.filter((i) => i.status === 'PAID').length;
    const voidCount = invoices.length - active.length;
    const collectionPct = totalBilled > 0 ? Math.round((netCollected / totalBilled) * 100) : 0;
    const paidPct = active.length > 0 ? Math.round((paidCount / active.length) * 100) : 0;
    const billedSpark = buildSeriesFromDates(active, (i) => i.issueDate ?? i.createdAt, 7, (i) => Number(i.totalAmount ?? 0));
    const collectedSpark = buildSeriesFromDates(active, (i) => i.issueDate ?? i.createdAt, 7, (i) => Number(i.paidAmount ?? 0));
    return {
      totalBilled,
      grossCollected,
      refunded,
      netCollected,
      outstanding,
      openCount,
      paidCount,
      voidCount,
      totalCount: active.length,
      collectionPct,
      paidPct,
      billedSpark,
      collectedSpark,
    };
  }, [invoices]);

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'invoiceCode',
      label: 'Invoice #',
      accessor: (r) => r.invoiceCode,
      sortable: true,
      minWidth: 130,
      mobileSecondary: true,
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
          {r.invoiceCode}
        </span>
      ),
    },
    {
      id: 'patient',
      label: 'Patient / Payer',
      accessor: (r) => `${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`.trim(),
      sortable: true,
      minWidth: 190,
      mobilePrimary: true,
      render: (r) => (
        <div className="leading-tight">
          <div className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">
            {r.patient ? `${r.patient.firstName} ${r.patient.lastName}` : '—'}
          </div>
          <div className="text-xs text-slate-500">{r.payerName ?? 'Self-Pay'}</div>
        </div>
      ),
    },
    {
      id: 'payerName',
      label: 'Payer',
      accessor: (r) => r.payerName ?? 'Self-Pay',
      defaultHidden: true,
      filterType: 'select',
      filterOptions: [
        { value: 'Self-Pay', label: 'Self-Pay' },
        ...sortedProviders.map((p: any) => ({ value: p.name, label: p.name })),
      ],
    },
    {
      id: 'issueDate',
      label: 'Issue Date',
      accessor: (r) => (r.issueDate ?? r.createdAt ?? '').slice(0, 10),
      sortable: true,
      filterType: 'dateRange',
      minWidth: 120,
      render: (r) => <span className="text-xs whitespace-nowrap">{fmtDateOnly(r.issueDate ?? r.createdAt)}</span>,
    },
    {
      id: 'dueDate',
      label: 'Due Date',
      accessor: (r) => (r.dueDate ?? '').slice(0, 10),
      sortable: true,
      minWidth: 120,
      render: (r) => <span className="text-xs whitespace-nowrap">{fmtDateOnly(r.dueDate)}</span>,
    },
    {
      id: 'totalAmount',
      label: 'Total',
      align: 'right',
      accessor: (r) => Number(r.totalAmount ?? 0),
      sortable: true,
      filterType: 'numberRange',
      minWidth: 120,
      render: (r) => <span className="font-mono font-medium tabular-nums">{fmtCurrency(Number(r.totalAmount ?? 0))}</span>,
      exportValue: (r) => Number(r.totalAmount ?? 0).toFixed(2),
    },
    {
      id: 'paidAmount',
      label: 'Net Paid',
      align: 'right',
      accessor: (r) => Number(r.paidAmount ?? 0),
      sortable: true,
      minWidth: 125,
      render: (r) => {
        const refunded = Number(r.refundedAmount ?? 0);
        return (
          <div className="font-mono tabular-nums text-right">
            <div className="text-emerald-700 dark:text-emerald-400 font-medium">{fmtCurrency(Number(r.paidAmount ?? 0))}</div>
            {refunded > 0 && <div className="text-[11px] text-rose-600">-{fmtCurrency(refunded)} ref.</div>}
          </div>
        );
      },
      exportValue: (r) => Number(r.paidAmount ?? 0).toFixed(2),
    },
    {
      id: 'balanceDue',
      label: 'Balance Due',
      align: 'right',
      accessor: (r) => (r.status === 'VOID' ? 0 : Math.max(0, Number(r.totalAmount ?? 0) - Number(r.paidAmount ?? 0))),
      sortable: true,
      minWidth: 125,
      render: (r) => {
        const bal = r.status === 'VOID' ? 0 : Math.max(0, Number(r.totalAmount ?? 0) - Number(r.paidAmount ?? 0));
        return (
          <span className={`font-mono font-semibold tabular-nums ${bal > 0 ? 'text-rose-600' : 'text-slate-500'}`}>
            {fmtCurrency(bal)}
          </span>
        );
      },
    },
    {
      id: 'status',
      label: 'Status',
      accessor: (r) => r.status,
      sortable: true,
      filterType: 'select',
      filterOptions: [
        { value: 'UNPAID', label: 'Unpaid' },
        { value: 'PARTIAL', label: 'Partial' },
        { value: 'PAID', label: 'Paid' },
        { value: 'OVERDUE', label: 'Overdue' },
        { value: 'VOID', label: 'Void' },
      ],
      render: (r) => <Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge>,
    },
  ], [sortedProviders]);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'pay',
      label: 'Record Payment',
      icon: <CreditCard className="h-3.5 w-3.5" />,
      variant: 'primary',
      hidden: (inv) => inv.status === 'VOID' || Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)) <= 0,
      onClick: (inv) => {
        const bal = Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
        setPayInv(inv);
        setPayForm({ amount: bal.toFixed(2), method: 'CARD', reference: '', notes: '' });
      },
    },
    {
      id: 'edit',
      label: 'Edit Invoice',
      icon: <Pencil className="h-3.5 w-3.5" />,
      hidden: (inv) => inv.status === 'VOID',
      onClick: openEdit,
    },
    {
      id: 'pdf',
      label: 'Download PDF',
      icon: <FileDown className="h-3.5 w-3.5" />,
      onClick: (inv) => downloadAuthFile(`/api/billing/invoices/${inv.id}/pdf`, `invoice-${inv.invoiceCode}.pdf`),
    },
    {
      id: 'void',
      label: 'Void Invoice',
      icon: <Ban className="h-3.5 w-3.5" />,
      variant: 'danger',
      hidden: (inv) => inv.status === 'VOID',
      onClick: (inv) => { setVoidInv(inv); setVoidReason(''); },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Billing &amp; Invoices</h1>
          <p className="text-sm text-slate-500">
            Create itemized invoices with configurable tax, discounts, payer linkage, and PDF exports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadAuthFile('/api/billing/export/csv', 'invoices-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Create Invoice
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="sky"
          title="Total Billed"
          value={fmtCurrency(kpis.totalBilled)}
          icon={Receipt}
          sparkData={kpis.billedSpark}
          meta={kpis.voidCount > 0 ? `${kpis.voidCount} voided excluded` : 'All active invoices'}
          subtitle={fmtPlural(kpis.totalCount, 'active invoice')}
          loading={isLoading}
        />

        <KpiCard
          tone="aqua"
          title="Net Collected"
          value={fmtCurrency(kpis.netCollected)}
          icon={CheckCircle2}
          sparkData={kpis.collectedSpark}
          meta={
            kpis.refunded > 0
              ? `Gross ${fmtCurrency(kpis.grossCollected)} · -${fmtCurrency(kpis.refunded)} ref.`
              : 'After refunds'
          }
          progress={kpis.collectionPct}
          progressLabel={`${kpis.collectionPct}% collected`}
          subtitle="Realized collections"
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="Outstanding"
          value={fmtCurrency(kpis.outstanding)}
          icon={Wallet}
          subtitle={`${fmtPlural(kpis.openCount, 'open invoice')}`}
          badge={
            kpis.outstanding > 0
              ? { tone: 'warning', label: 'Receivable' }
              : { tone: 'ok', label: 'All Settled' }
          }
          trendIcon="none"
          loading={isLoading}
        />

        <KpiCard
          tone="lime"
          title="Paid Invoices"
          value={`${kpis.paidCount} / ${kpis.totalCount}`}
          icon={FileCheck}
          progress={kpis.paidPct}
          progressLabel={`${kpis.paidPct}% settled in full`}
          subtitle={kpis.openCount > 0 ? `${kpis.openCount} awaiting balance` : 'No pending balances'}
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="billing-invoices"
        data={invoices}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search invoice #, patient, payer..."
        searchFields={(inv) =>
          `${inv.invoiceCode} ${inv.patient?.firstName ?? ''} ${inv.patient?.lastName ?? ''} ${inv.patient?.patientCode ?? ''} ${inv.payerName ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'issueDate', dir: 'desc' }]}
        itemLabel={['invoice', 'invoices']}
        exportFilename="evercare-invoices"
        emptyTitle="No invoices found"
        emptyDescription="No invoices match your active filters. Create an invoice to get started."
        drawerTitle={(inv) => `Invoice ${inv.invoiceCode}`}
        renderDrawer={(inv, close) => {
          const bal = inv.status === 'VOID' ? 0 : Math.max(0, Number(inv.totalAmount ?? 0) - Number(inv.paidAmount ?? 0));
          const refunded = Number(inv.refundedAmount ?? 0);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                    {inv.patient ? `${inv.patient.firstName} ${inv.patient.lastName}` : '—'}
                  </p>
                  <p className="text-xs text-slate-500">{inv.payerName ?? 'Self-Pay'}</p>
                </div>
                <Badge tone={statusTone(inv.status)}>{fmtEnum(inv.status)}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Issue Date</p>
                  <p className="font-semibold mt-0.5">{fmtDateOnly(inv.issueDate ?? inv.createdAt)}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Due Date</p>
                  <p className="font-semibold mt-0.5">{fmtDateOnly(inv.dueDate)}</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 overflow-hidden">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Description</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Price</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                    {(inv.items ?? []).map((it: any) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2">
                          <div className="font-medium">{it.description}</div>
                          <div className="text-[11px] text-slate-500">{fmtEnum(it.category)}</div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{it.quantity}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtCurrency(Number(it.unitPrice))}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{fmtCurrency(Number(it.totalPrice))}</td>
                      </tr>
                    ))}
                    {(inv.items ?? []).length === 0 && (
                      <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">No line items.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between"><span>Subtotal</span><span className="font-mono tabular-nums">{fmtCurrency(Number(inv.subtotal ?? 0))}</span></div>
                <div className="flex justify-between text-rose-600"><span>Discount</span><span className="font-mono tabular-nums">-{fmtCurrency(Number(inv.discount ?? 0))}</span></div>
                <div className="flex justify-between"><span>Tax ({inv.taxExempt ? 'Exempt' : `${inv.taxRate ?? 0}%`})</span><span className="font-mono tabular-nums">{fmtCurrency(Number(inv.taxAmount ?? 0))}</span></div>
                <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-[#232A3F]/12 dark:border-[#EEF0F6]/12">
                  <span>Total</span><span className="font-mono tabular-nums">{fmtCurrency(Number(inv.totalAmount ?? 0))}</span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Net Paid{refunded > 0 ? ` (-${fmtCurrency(refunded)} ref.)` : ''}</span>
                  <span className="font-mono tabular-nums">{fmtCurrency(Number(inv.paidAmount ?? 0))}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Balance Due</span>
                  <span className={`font-mono tabular-nums ${bal > 0 ? 'text-rose-600' : 'text-slate-500'}`}>{fmtCurrency(bal)}</span>
                </div>
              </div>

              {inv.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>Notes:</strong> {inv.notes}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <Button variant="secondary" onClick={() => downloadAuthFile(`/api/billing/invoices/${inv.id}/pdf`, `invoice-${inv.invoiceCode}.pdf`)}>
                  <FileDown className="h-4 w-4" /> PDF
                </Button>
                {inv.status !== 'VOID' && (
                  <>
                    <Button variant="secondary" onClick={() => { close(); openEdit(inv); }}>
                      <Pencil className="h-4 w-4" /> Edit
                    </Button>
                    {bal > 0 && (
                      <Button onClick={() => { close(); setPayInv(inv); setPayForm({ amount: bal.toFixed(2), method: 'CARD', reference: '', notes: '' }); }}>
                        <CreditCard className="h-4 w-4" /> Pay
                      </Button>
                    )}
                    <Button variant="danger" onClick={() => { close(); setVoidInv(inv); setVoidReason(''); }}>
                      <Ban className="h-4 w-4" /> Void
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        }}
      />

      {modalOpen && (
        <QuickModal title={editing ? `Edit Invoice — ${editing.invoiceCode}` : 'Create Invoice'} size="xl" onClose={() => setModalOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
                <SearchableSelect
                  required
                  value={patientId}
                  onChange={setPatientId}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient name or phone..."
                  options={sortedPatients.map((p: any) => ({
                    value: p.id,
                    label: `${p.firstName} ${p.lastName}`,
                    sublabel: p.phone || undefined,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Insurance / Payer</label>
                <Select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
                  <option value="">Self-Pay</option>
                  {sortedProviders.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Issue Date *</label>
                <Input required type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Due Date *</label>
                <Input required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Consulting Doctor (Auto-fill Visit Fee)
                </label>
                <SearchableSelect
                  value={consultDoctorId}
                  onChange={(docId) => applyDoctorConsultationFee(docId, consultVisitType)}
                  placeholder="Select doctor to auto-fill consultation fee..."
                  searchPlaceholder="Search doctor or specialty..."
                  options={sortedDoctors.map((d: any) => ({
                    value: d.id,
                    label: fmtDoctorName(d),
                    sublabel: `${d.specialization ?? d.designation ?? ''}${Number(d.consultationFee ?? 0) > 0 ? ` · ${fmtCurrency(getDoctorVisitFee(d, consultVisitType), 0)}` : ''}`,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Visit Type</label>
                <Select
                  value={consultVisitType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'OPD' | 'FOLLOW_UP';
                    setConsultVisitType(nextType);
                    if (consultDoctorId) applyDoctorConsultationFee(consultDoctorId, nextType);
                  }}
                >
                  <option value="OPD">Initial Consultation</option>
                  <option value="FOLLOW_UP">Follow-Up Visit</option>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase text-slate-500">Line Items</label>
                <Button type="button" variant="secondary" className="py-1 px-2.5 text-xs" onClick={() => setLines([...lines, { description: '', category: 'PROCEDURE', quantity: 1, unitPrice: 500 }])}>
                  + Add Item
                </Button>
              </div>
              <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold uppercase text-slate-500">
                <span className="col-span-5">Description</span>
                <span className="col-span-2">Category</span>
                <span className="col-span-1">Qty</span>
                <span className="col-span-2">Unit Price (৳)</span>
                <span className="col-span-1 text-right">Line</span>
                <span className="col-span-1"></span>
              </div>
              {lines.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <Input required placeholder="Service description" value={it.description} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, description: e.target.value }; setLines(n); }} className="col-span-5 py-1.5 text-xs" />
                  <Select value={it.category} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, category: e.target.value }; setLines(n); }} className="col-span-2 py-1.5 text-xs">
                    <option value="CONSULTATION">Consult</option>
                    <option value="LAB">Lab</option>
                    <option value="RADIOLOGY">Radiology</option>
                    <option value="PHARMACY">Pharmacy</option>
                    <option value="PROCEDURE">Procedure</option>
                    <option value="BED">Inpatient Bed</option>
                    <option value="SURGERY">Surgery</option>
                  </Select>
                  <Input type="number" min={1} value={it.quantity} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, quantity: Number(e.target.value) }; setLines(n); }} className="col-span-1 py-1.5 text-xs" />
                  <Input type="number" min={0} step="0.01" value={it.unitPrice} onChange={(e) => { const n = [...lines]; n[idx] = { ...it, unitPrice: Number(e.target.value) }; setLines(n); }} className="col-span-2 py-1.5 text-xs" />
                  <div className="col-span-1 text-right text-xs font-mono font-medium">{fmtCurrency(it.quantity * it.unitPrice)}</div>
                  <button type="button" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="col-span-1 text-rose-500 disabled:opacity-30">
                    <Trash2 className="h-3.5 w-3.5 mx-auto" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Discount Type &amp; Value</label>
                <div className="flex gap-1.5">
                  <Select value={discountType} onChange={(e) => setDiscountType(e.target.value as 'FIXED' | 'PERCENT')} className="w-24">
                    <option value="FIXED">৳</option>
                    <option value="PERCENT">%</option>
                  </Select>
                  <Input type="number" min={0} step="0.01" max={discountType === 'PERCENT' ? 100 : undefined} value={discountValue} onChange={(e) => setDiscountValue(Number(e.target.value))} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tax Rate (%)</label>
                <Input type="number" min={0} max={50} step="0.5" disabled={taxExempt} value={taxExempt ? 0 : taxRate} onChange={(e) => setTaxRate(Number(e.target.value))} />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium pb-2.5 cursor-pointer">
                <input type="checkbox" checked={taxExempt} onChange={(e) => setTaxExempt(e.target.checked)} className="accent-[#232A3F]" />
                Tax-Exempt Invoice
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Notes / Payment Terms</label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional invoice notes..." />
            </div>

            <div className="bg-slate-50 dark:bg-slate-900 rounded-xl p-3.5 text-xs space-y-1 border border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono tabular-nums">{fmtCurrency(subtotal)}</span></div>
              <div className="flex justify-between text-rose-600">
                <span>Discount ({discountType === 'PERCENT' ? `${discountValue}%` : 'Fixed'})</span>
                <span className="font-mono tabular-nums">-{fmtCurrency(discountAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tax ({taxExempt ? 'Exempt' : `${taxRate}%`})</span>
                <span className="font-mono tabular-nums">{fmtCurrency(tax)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-[#232A3F]/12 dark:border-[#EEF0F6]/12">
                <span>Total Invoice Amount</span>
                <span className="font-mono tabular-nums">{fmtCurrency(total)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Create Invoice'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {payInv && (
        <QuickModal title={`Record Payment — ${payInv.invoiceCode}`} onClose={() => setPayInv(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); payMut.mutate(); }}>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-2.5 text-xs flex justify-between">
              <span>Remaining Balance Due</span>
              <strong className="text-rose-600 font-mono tabular-nums">
                {fmtCurrency(Math.max(0, Number(payInv.totalAmount) - Number(payInv.paidAmount)))}
              </strong>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label><Input required type="number" step="0.01" min={0.01} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Method</label>
              <Select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                <option value="CARD">Card</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="MOBILE_WALLET">Mobile Wallet</option>
                <option value="INSURANCE">Insurance</option>
              </Select>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Reference</label><Input value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPayInv(null)}>Cancel</Button>
              <Button type="submit" disabled={payMut.isPending}>Save Payment</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {voidInv && (
        <QuickModal title={`Void Invoice — ${voidInv.invoiceCode}`} onClose={() => setVoidInv(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); voidMut.mutate(); }}>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Voiding <strong>{voidInv.invoiceCode}</strong> removes it from open receivables. This cannot be undone.
            </p>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Reason for Void *</label><Input required value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="Duplicate invoice, billing error..." /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setVoidInv(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={voidMut.isPending}>Void Invoice</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
