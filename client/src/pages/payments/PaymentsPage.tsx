import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, CreditCard, FileDown, Landmark, Plus, Printer, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtPlural } from '../../lib/utils';

const statusTone = (s: string) => (s === 'REFUNDED' ? 'rose' : s === 'PARTIAL' ? 'amber' : 'emerald');

export function PaymentsPage() {
  const qc = useQueryClient();

  const [payOpen, setPayOpen] = useState(false);
  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [form, setForm] = useState({
    invoiceId: '',
    amount: '',
    method: 'CASH',
    paidAt: new Date().toISOString().slice(0, 10),
    reference: '',
    notes: '',
  });
  const [refForm, setRefForm] = useState({ amount: '', reason: '' });

  const { data: payments = [], isLoading, error, refetch } = useQuery<any[]>({
    queryKey: ['payments'],
    queryFn: () => apiFetch('/payments'),
  });
  const { data: invoices = [] } = useQuery<any[]>({
    queryKey: ['invoices'],
    queryFn: () => apiFetch('/billing/invoices'),
  });

  const selectedInvoice = useMemo(() => invoices.find((i: any) => i.id === form.invoiceId), [invoices, form.invoiceId]);
  const selectedRemaining = selectedInvoice
    ? Math.max(0, Number(selectedInvoice.totalAmount) - Number(selectedInvoice.paidAmount))
    : 0;

  const payMut = useMutation({
    mutationFn: () =>
      apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success('Payment recorded');
      setPayOpen(false);
      setForm({ invoiceId: '', amount: '', method: 'CASH', paidAt: new Date().toISOString().slice(0, 10), reference: '', notes: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const refMut = useMutation({
    mutationFn: () =>
      apiFetch(`/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(refForm.amount), reason: refForm.reason }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success('Refund issued');
      setRefundTarget(null);
      setRefForm({ amount: '', reason: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const gross = payments.reduce((s, p) => s + Number(p.amount ?? 0), 0);
    const refunded = payments.reduce((s, p) => s + Number(p.refundedAmount ?? 0), 0);
    const net = Math.max(0, gross - refunded);
    const cashRows = payments.filter((p) => p.method === 'CASH');
    const cardRows = payments.filter((p) => p.method === 'CARD');
    const bankRows = payments.filter((p) =>
      ['BANK_TRANSFER', 'MOBILE_WALLET', 'MOBILE_MONEY', 'INSURANCE'].includes(p.method),
    );
    const cash = cashRows.reduce((s, p) => s + Number(p.netAmount ?? p.amount), 0);
    const card = cardRows.reduce((s, p) => s + Number(p.netAmount ?? p.amount), 0);
    const bank = bankRows.reduce((s, p) => s + Number(p.netAmount ?? p.amount), 0);
    const pct = (v: number) => (net > 0 ? Math.round((v / net) * 100) : 0);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayRows = payments.filter((p) => String(p.paidAt).slice(0, 10) === todayStr);
    const todayGross = todayRows.reduce((s, p) => s + Number(p.amount ?? 0), 0);
    const todayRefunded = todayRows.reduce((s, p) => s + Number(p.refundedAmount ?? 0), 0);
    const todayNet = Math.max(0, todayGross - todayRefunded);
    const netSpark = buildSeriesFromDates(payments, (p) => p.paidAt, 7, (p) => Number(p.netAmount ?? p.amount ?? 0));
    return {
      gross,
      refunded,
      net,
      cash,
      cashCount: cashRows.length,
      cashPct: pct(cash),
      card,
      cardCount: cardRows.length,
      cardPct: pct(card),
      bank,
      bankCount: bankRows.length,
      bankPct: pct(bank),
      totalCount: payments.length,
      todayCount: todayRows.length,
      todayGross,
      todayRefunded,
      todayNet,
      netSpark,
    };
  }, [payments]);

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'paymentCode',
      label: 'Receipt #',
      accessor: (r) => r.paymentCode,
      sortable: true,
      minWidth: 130,
      mobileSecondary: true,
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
          {r.paymentCode}
        </span>
      ),
    },
    {
      id: 'patient',
      label: 'Patient',
      accessor: (r) => `${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`.trim(),
      sortable: true,
      minWidth: 170,
      mobilePrimary: true,
      render: (r) => (
        <div className="leading-tight">
          <div className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">
            {r.patient ? `${r.patient.firstName} ${r.patient.lastName}` : '—'}
          </div>
          {r.invoice?.invoiceCode && (
            <div className="text-[11px] font-mono text-slate-500">{r.invoice.invoiceCode}</div>
          )}
        </div>
      ),
    },
    {
      id: 'reference',
      label: 'Reference',
      accessor: (r) => r.reference || r.notes || 'Counter Payment',
      minWidth: 160,
      render: (r) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {r.reference || r.notes || 'Counter Payment'}
        </span>
      ),
    },
    {
      id: 'amount',
      label: 'Amount',
      align: 'right',
      accessor: (r) => Number(r.amount ?? 0),
      sortable: true,
      filterType: 'numberRange',
      minWidth: 125,
      render: (r) => {
        const refAmt = Number(r.refundedAmount ?? 0);
        return (
          <div className="text-right font-mono tabular-nums">
            <div className="font-medium">{fmtCurrency(Number(r.amount ?? 0))}</div>
            {refAmt > 0 && <div className="text-[11px] text-rose-600">-{fmtCurrency(refAmt)} ref.</div>}
          </div>
        );
      },
      exportValue: (r) => Number(r.amount ?? 0).toFixed(2),
    },
    {
      id: 'method',
      label: 'Method',
      accessor: (r) => r.method,
      sortable: true,
      filterType: 'select',
      filterOptions: [
        { value: 'CASH', label: 'Cash' },
        { value: 'CARD', label: 'Card' },
        { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
        { value: 'MOBILE_WALLET', label: 'Mobile Wallet' },
        { value: 'INSURANCE', label: 'Insurance' },
      ],
      render: (r) => <Badge tone="blue">{fmtEnum(r.method)}</Badge>,
    },
    {
      id: 'status',
      label: 'Status',
      accessor: (r) => r.status ?? 'PAID',
      sortable: true,
      filterType: 'select',
      filterOptions: [
        { value: 'PAID', label: 'Paid' },
        { value: 'PARTIAL', label: 'Partial' },
        { value: 'REFUNDED', label: 'Refunded' },
      ],
      render: (r) => {
        const st = r.status ?? 'PAID';
        return <Badge tone={statusTone(st)}>{fmtEnum(st)}</Badge>;
      },
    },
    {
      id: 'paidAt',
      label: 'Payment Date',
      accessor: (r) => String(r.paidAt ?? '').slice(0, 10),
      sortable: true,
      filterType: 'dateRange',
      minWidth: 125,
      render: (r) => <span className="text-xs whitespace-nowrap">{fmtDateOnly(r.paidAt)}</span>,
    },
  ], []);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'receipt',
      label: 'Receipt PDF',
      icon: <Printer className="h-3.5 w-3.5" />,
      onClick: (p) => downloadAuthFile(`/api/payments/${p.id}/receipt`, `receipt-${p.paymentCode}.pdf`),
    },
    {
      id: 'refund',
      label: 'Issue Refund',
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      variant: 'danger',
      hidden: (p) => Math.max(0, Number(p.amount) - Number(p.refundedAmount ?? 0)) <= 0,
      onClick: (p) => {
        const refundable = Math.max(0, Number(p.amount) - Number(p.refundedAmount ?? 0));
        setRefundTarget(p);
        setRefForm({ amount: refundable.toFixed(2), reason: '' });
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Payments &amp; Cash</h1>
          <p className="text-sm text-slate-500">
            Record collections, issue refunds, print receipts, and reconcile daily cash drawers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadAuthFile('/api/payments/export/csv', 'payments-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setPayOpen(true)}>
            <Plus className="h-4 w-4" /> Record Payment
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="aqua"
          title="Net Collected"
          value={fmtCurrency(kpis.net)}
          icon={CheckCircle2}
          sparkData={kpis.netSpark}
          meta={
            kpis.refunded > 0
              ? `Gross ${fmtCurrency(kpis.gross)} · -${fmtCurrency(kpis.refunded)} ref.`
              : 'After refunds'
          }
          subtitle={fmtPlural(kpis.totalCount, 'receipt')}
          loading={isLoading}
        />

        <KpiCard
          tone="lime"
          title="Cash Total (Net)"
          value={fmtCurrency(kpis.cash)}
          icon={Banknote}
          progress={kpis.cashPct}
          progressLabel={`${kpis.cashPct}% of net collections`}
          subtitle={fmtPlural(kpis.cashCount, 'cash receipt')}
          loading={isLoading}
        />

        <KpiCard
          tone="sky"
          title="Card Total (Net)"
          value={fmtCurrency(kpis.card)}
          icon={CreditCard}
          progress={kpis.cardPct}
          progressLabel={`${kpis.cardPct}% of net collections`}
          subtitle={fmtPlural(kpis.cardCount, 'card payment')}
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="Bank / Transfer / Other"
          value={fmtCurrency(kpis.bank)}
          icon={Landmark}
          progress={kpis.bankPct}
          progressLabel={`${kpis.bankPct}% of net collections`}
          subtitle={fmtPlural(kpis.bankCount, 'digital/other payment')}
          loading={isLoading}
        />
      </div>

      {/* End-of-Day Reconciliation Summary */}
      <Card className="p-4 rounded-[20px] space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold uppercase tracking-wide text-slate-500">End-of-Day Reconciliation Summary</p>
            <p className="text-slate-600 dark:text-slate-400 mt-0.5">
              Today&apos;s Drawer ({fmtDateOnly(new Date())}): <strong>{fmtPlural(kpis.todayCount, 'transaction')}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-5 font-mono tabular-nums">
            <div><span className="text-slate-500 font-sans">Today Gross:</span> <strong className="ml-1">{fmtCurrency(kpis.todayGross)}</strong></div>
            <div><span className="text-slate-500 font-sans">Today Refunds:</span> <strong className="ml-1 text-rose-600">-{fmtCurrency(kpis.todayRefunded)}</strong></div>
            <div><span className="text-slate-500 font-sans">Today Net Drawer:</span> <strong className="ml-1 text-emerald-600">{fmtCurrency(kpis.todayNet)}</strong></div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">All-Time Cumulative Totals</span>
          <div className="flex flex-wrap gap-5 font-mono tabular-nums">
            <div><span className="text-slate-500 font-sans">All-Time Gross:</span> <strong className="ml-1">{fmtCurrency(kpis.gross)}</strong></div>
            <div><span className="text-slate-500 font-sans">All-Time Refunds:</span> <strong className="ml-1 text-rose-600">-{fmtCurrency(kpis.refunded)}</strong></div>
            <div><span className="text-slate-500 font-sans">All-Time Net Collected:</span> <strong className="ml-1 text-emerald-600">{fmtCurrency(kpis.net)}</strong></div>
          </div>
        </div>
      </Card>

      <MasterTable
        tableId="payments-ledger"
        data={payments}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search receipt #, invoice #, patient, reference..."
        searchFields={(p) =>
          `${p.paymentCode} ${p.invoice?.invoiceCode ?? ''} ${p.patient?.firstName ?? ''} ${p.patient?.lastName ?? ''} ${p.reference ?? ''} ${p.notes ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'paidAt', dir: 'desc' }]}
        itemLabel={['payment', 'payments']}
        exportFilename="evercare-payments"
        emptyTitle="No payments found"
        emptyDescription="No payment transactions match your active filters."
        drawerTitle={(p) => `Receipt ${p.paymentCode}`}
        renderDrawer={(p, close) => {
          const st = p.status ?? 'PAID';
          const refunded = Number(p.refundedAmount ?? 0);
          const refundable = Math.max(0, Number(p.amount ?? 0) - refunded);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                    {p.patient ? `${p.patient.firstName} ${p.patient.lastName}` : '—'}
                  </p>
                  <p className="text-xs font-mono text-slate-500">{p.invoice?.invoiceCode ?? 'No linked invoice'}</p>
                </div>
                <Badge tone={statusTone(st)}>{fmtEnum(st)}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Payment Method</p>
                  <p className="font-semibold mt-0.5">{fmtEnum(p.method)}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Payment Date</p>
                  <p className="font-semibold mt-0.5">{fmtDateOnly(p.paidAt)}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 col-span-2">
                  <p className="text-slate-500">Reference</p>
                  <p className="font-mono font-semibold mt-0.5">{p.reference || 'Counter Payment'}</p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between"><span>Gross Amount</span><span className="font-mono tabular-nums">{fmtCurrency(Number(p.amount ?? 0))}</span></div>
                <div className="flex justify-between text-rose-600"><span>Refunded</span><span className="font-mono tabular-nums">-{fmtCurrency(refunded)}</span></div>
                <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-[#232A3F]/12 dark:border-[#EEF0F6]/12">
                  <span>Net Retained</span><span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{fmtCurrency(refundable)}</span>
                </div>
              </div>

              {p.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>Notes:</strong> {p.notes}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <Button variant="secondary" onClick={() => downloadAuthFile(`/api/payments/${p.id}/receipt`, `receipt-${p.paymentCode}.pdf`)}>
                  <Printer className="h-4 w-4" /> Receipt PDF
                </Button>
                {refundable > 0 && (
                  <Button
                    variant="danger"
                    onClick={() => {
                      close();
                      setRefundTarget(p);
                      setRefForm({ amount: refundable.toFixed(2), reason: '' });
                    }}
                  >
                    <RotateCcw className="h-4 w-4" /> Issue Refund
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      />

      {payOpen && (
        <QuickModal title="Record Payment" onClose={() => setPayOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); payMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Invoice *</label>
              <SearchableSelect
                required
                value={form.invoiceId}
                onChange={(val) => {
                  const inv = invoices.find((i: any) => i.id === val);
                  const bal = inv ? Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)) : 0;
                  setForm({ ...form, invoiceId: val, amount: bal > 0 ? bal.toFixed(2) : '' });
                }}
                options={invoices
                  .filter((i: any) => i.status !== 'VOID')
                  .map((i: any) => ({
                    value: i.id,
                    label: i.patient ? `${i.patient.firstName} ${i.patient.lastName}` : i.invoiceCode,
                    sublabel: `Due ${fmtCurrency(Math.max(0, Number(i.totalAmount) - Number(i.paidAmount)))} · ${fmtDateOnly(i.createdAt)}`,
                  }))}
                placeholder="Select invoice..."
                searchPlaceholder="Search patient or balance..."
              />
            </div>
            {selectedInvoice && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-2.5 text-xs flex justify-between">
                <span>Remaining Balance</span>
                <strong className={`font-mono tabular-nums ${selectedRemaining > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {fmtCurrency(selectedRemaining)}
                </strong>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label><Input required type="number" step="0.01" min={0.01} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Payment Date *</label><Input required type="date" value={form.paidAt} onChange={(e) => setForm({ ...form, paidAt: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Method</label>
                <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                  <option value="CASH">Cash</option>
                  <option value="INSURANCE">Insurance</option>
                  <option value="MOBILE_WALLET">Mobile Wallet</option>
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Reference</label><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Txn / Auth #" /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional receipt note..." /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={payMut.isPending}>{payMut.isPending ? 'Saving...' : 'Save Payment'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {refundTarget && (
        <QuickModal title={`Refund — ${refundTarget.paymentCode}`} onClose={() => setRefundTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); refMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Refund Amount (৳) *</label>
              <Input
                required
                type="number"
                step="0.01"
                min={0.01}
                max={Math.max(0.01, Number(refundTarget.amount) - Number(refundTarget.refundedAmount ?? 0))}
                value={refForm.amount}
                onChange={(e) => setRefForm({ ...refForm, amount: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason *</label>
              <Input required value={refForm.reason} onChange={(e) => setRefForm({ ...refForm, reason: e.target.value })} placeholder="Cancelled service, overpayment..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setRefundTarget(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={refMut.isPending}>Issue Refund</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
