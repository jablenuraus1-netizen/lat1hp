import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileDown, Plus, RotateCcw, ShieldCheck, SlidersHorizontal, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';

const statusTone = (s: string) =>
  s === 'APPROVED' || s === 'PAID'
    ? 'emerald'
    : s === 'REJECTED' || s === 'DENIED'
      ? 'rose'
      : s === 'PARTIAL'
        ? 'teal'
        : s === 'SUBMITTED'
          ? 'blue'
          : 'amber';

export function InsurancePage() {
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    invoiceId: '',
    providerId: '',
    claimedAmount: '',
    policyNumber: '',
    preAuthNumber: '',
    icd10Code: '',
    cptCode: '',
    notes: '',
  });
  const [decisionClaim, setDecisionClaim] = useState<any | null>(null);
  const [decisionMode, setDecisionMode] = useState<'PARTIAL' | 'REJECTED'>('PARTIAL');
  const [decisionForm, setDecisionForm] = useState({ approvedAmount: '', denialReason: '' });

  const { data: claims = [], isLoading, error, refetch } = useQuery<any[]>({
    queryKey: ['insurance-claims'],
    queryFn: () => apiFetch('/insurance/claims'),
  });
  const { data: providers = [] } = useQuery<any[]>({
    queryKey: ['insurance-providers'],
    queryFn: () => apiFetch('/insurance/providers'),
  });
  const { data: invoices = [] } = useQuery<any[]>({
    queryKey: ['invoices'],
    queryFn: () => apiFetch('/billing/invoices'),
  });

  const sortedProviders = useMemo(() => sortByNameAsc(providers, (p: any) => p.name ?? ''), [providers]);

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/insurance/claims', {
        method: 'POST',
        body: JSON.stringify({ ...form, claimedAmount: Number(form.claimedAmount) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['insurance-claims'] });
      toast.success('Insurance claim submitted');
      setOpen(false);
      setForm({ invoiceId: '', providerId: '', claimedAmount: '', policyNumber: '', preAuthNumber: '', icd10Code: '', cptCode: '', notes: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMut = useMutation({
    mutationFn: (payload: { id: string; status: string; approvedAmount?: number; denialReason?: string }) =>
      apiFetch(`/insurance/claims/${payload.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['insurance-claims'] });
      toast.success('Claim status updated');
      setDecisionClaim(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const claimed = claims.reduce((s, c) => s + Number(c.claimedAmount ?? 0), 0);
    const approved = claims.reduce((s, c) => s + Number(c.approvedAmount ?? 0), 0);
    const pendingClaims = claims.filter((c) => ['SUBMITTED', 'UNDER_REVIEW'].includes(c.status));
    const pendingCount = pendingClaims.length;
    const pendingValue = pendingClaims.reduce((s, c) => s + Number(c.claimedAmount ?? 0), 0);
    const approvedCount = claims.filter((c) => ['APPROVED', 'PAID'].includes(c.status)).length;
    const partialCount = claims.filter((c) => c.status === 'PARTIAL').length;
    const rejectedClaims = claims.filter((c) => ['REJECTED', 'DENIED'].includes(c.status));
    const rejectedCount = rejectedClaims.length;
    const rejectedValue = rejectedClaims.reduce((s, c) => s + Number(c.claimedAmount ?? 0), 0);
    const approvalRatePct = claimed > 0 ? Math.round((approved / claimed) * 100) : 0;
    const providerCount = new Set(claims.map((c) => c.providerId).filter(Boolean)).size;
    const claimSpark = buildSeriesFromDates(claims, (c) => c.submittedAt, 7, (c) => Number(c.claimedAmount ?? 0));
    return {
      total: claims.length,
      claimed,
      approved,
      pendingCount,
      pendingValue,
      approvedCount,
      partialCount,
      rejectedCount,
      rejectedValue,
      approvalRatePct,
      providerCount,
      claimSpark,
    };
  }, [claims]);

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'claimNumber',
      label: 'Claim #',
      accessor: (r) => r.claimNumber,
      sortable: true,
      minWidth: 125,
      mobileSecondary: true,
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
          {r.claimNumber}
        </span>
      ),
    },
    {
      id: 'patient',
      label: 'Patient / Provider',
      accessor: (r) => `${r.invoice?.patient?.firstName ?? ''} ${r.invoice?.patient?.lastName ?? ''}`.trim(),
      sortable: true,
      minWidth: 185,
      mobilePrimary: true,
      render: (r) => (
        <div className="leading-tight">
          <div className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">
            {r.invoice?.patient ? `${r.invoice.patient.firstName} ${r.invoice.patient.lastName}` : '—'}
          </div>
          <div className="text-xs text-slate-500">{r.provider?.name ?? '—'}</div>
        </div>
      ),
    },
    {
      id: 'provider',
      label: 'Provider',
      accessor: (r) => r.provider?.name ?? '',
      defaultHidden: true,
      filterType: 'select',
      filterOptions: sortedProviders.map((p: any) => ({ value: p.name, label: p.name })),
    },
    {
      id: 'policy',
      label: 'Policy / Pre-Auth',
      accessor: (r) => `${r.policyNumber ?? ''} ${r.preAuthNumber ?? ''}`.trim(),
      minWidth: 145,
      render: (r) => (
        <div className="text-xs whitespace-nowrap leading-tight">
          <div>Pol: <span className="font-mono">{r.policyNumber ?? '—'}</span></div>
          <div className="text-slate-500">PA: <span className="font-mono">{r.preAuthNumber ?? '—'}</span></div>
        </div>
      ),
    },
    {
      id: 'coding',
      label: 'ICD-10 / CPT',
      accessor: (r) => `${r.icd10Code ?? ''} ${r.cptCode ?? ''}`.trim(),
      minWidth: 120,
      render: (r) => (
        <div className="text-xs whitespace-nowrap leading-tight">
          <div>ICD: <span className="font-mono">{r.icd10Code ?? '—'}</span></div>
          <div className="text-slate-500">CPT: <span className="font-mono">{r.cptCode ?? '—'}</span></div>
        </div>
      ),
    },
    {
      id: 'claimedAmount',
      label: 'Claimed / Approved',
      align: 'right',
      accessor: (r) => Number(r.claimedAmount ?? 0),
      sortable: true,
      filterType: 'numberRange',
      minWidth: 140,
      render: (r) => (
        <div className="text-right font-mono tabular-nums whitespace-nowrap">
          <div className="font-medium">{fmtCurrency(Number(r.claimedAmount ?? 0))}</div>
          <div className="text-xs text-emerald-700 dark:text-emerald-400">
            {r.approvedAmount != null ? fmtCurrency(Number(r.approvedAmount)) : 'Pending'}
          </div>
        </div>
      ),
      exportValue: (r) => Number(r.claimedAmount ?? 0).toFixed(2),
    },
    {
      id: 'submittedAt',
      label: 'Submitted',
      accessor: (r) => String(r.submittedAt ?? '').slice(0, 10),
      sortable: true,
      filterType: 'dateRange',
      minWidth: 125,
      render: (r) => (
        <div className="text-xs whitespace-nowrap leading-tight">
          <div>Sub: {fmtDateOnly(r.submittedAt)}</div>
          <div className="text-slate-500">Dec: {r.decisionDate ? fmtDateOnly(r.decisionDate) : '—'}</div>
        </div>
      ),
    },
    {
      id: 'status',
      label: 'Status',
      accessor: (r) => r.status,
      sortable: true,
      filterType: 'select',
      filterOptions: [
        { value: 'APPROVED', label: 'Approved' },
        { value: 'PARTIAL', label: 'Partial' },
        { value: 'REJECTED', label: 'Rejected' },
        { value: 'SUBMITTED', label: 'Submitted' },
        { value: 'UNDER_REVIEW', label: 'Under Review' },
      ],
      render: (r) => (
        <div>
          <Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge>
          {r.denialReason && (
            <div className="text-[11px] text-rose-600 mt-1 max-w-[160px] truncate" title={r.denialReason}>
              {r.denialReason}
            </div>
          )}
        </div>
      ),
    },
  ], [sortedProviders]);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'approve',
      label: 'Approve Full',
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      variant: 'primary',
      hidden: (c) => c.status === 'APPROVED' || c.status === 'PAID' || c.status === 'REJECTED',
      onClick: (c) => statusMut.mutate({ id: c.id, status: 'APPROVED', approvedAmount: Number(c.claimedAmount) }),
    },
    {
      id: 'partial',
      label: 'Partial Approval',
      icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
      hidden: (c) => c.status === 'APPROVED' || c.status === 'PAID' || c.status === 'REJECTED',
      onClick: (c) => {
        setDecisionClaim(c);
        setDecisionMode('PARTIAL');
        setDecisionForm({ approvedAmount: String(Math.round(Number(c.claimedAmount) * 0.8)), denialReason: '' });
      },
    },
    {
      id: 'reject',
      label: 'Reject Claim',
      icon: <XCircle className="h-3.5 w-3.5" />,
      variant: 'danger',
      hidden: (c) => c.status === 'APPROVED' || c.status === 'PAID' || c.status === 'REJECTED',
      onClick: (c) => {
        setDecisionClaim(c);
        setDecisionMode('REJECTED');
        setDecisionForm({ approvedAmount: '0', denialReason: '' });
      },
    },
    {
      id: 'reopen',
      label: 'Reopen Claim',
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      hidden: (c) => c.status !== 'REJECTED',
      onClick: (c) => statusMut.mutate({ id: c.id, status: 'UNDER_REVIEW' }),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Insurance Claims</h1>
          <p className="text-sm text-slate-500">
            Submit payer claims with ICD-10/CPT coding, pre-auth numbers, partial approvals, and denial tracking.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadAuthFile('/api/insurance/export/csv', 'insurance-claims-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Submit Claim
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="sky"
          title="Total Claimed"
          value={fmtCurrency(kpis.claimed)}
          icon={ShieldCheck}
          sparkData={kpis.claimSpark}
          meta={`${fmtPlural(kpis.providerCount, 'payer', 'payers')} active`}
          subtitle={fmtPlural(kpis.total, 'total claim')}
          loading={isLoading}
        />

        <KpiCard
          tone="aqua"
          title="Approved"
          value={fmtCurrency(kpis.approved)}
          icon={CheckCircle2}
          progress={kpis.approvalRatePct}
          progressLabel={`${kpis.approvalRatePct}% of claimed value`}
          subtitle={`${fmtPlural(kpis.approvedCount, 'full', 'full')} · ${kpis.partialCount} partial`}
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="Pending / Review"
          value={kpis.pendingCount}
          icon={Clock}
          meta={`Exposure ${fmtCurrency(kpis.pendingValue)}`}
          subtitle="Awaiting payer decision"
          badge={
            kpis.pendingCount > 0
              ? { tone: 'warning', label: 'In Review' }
              : { tone: 'ok', label: 'Cleared' }
          }
          trendIcon="activity"
          loading={isLoading}
        />

        <KpiCard
          tone="lime"
          title="Rejected / Denied"
          value={kpis.rejectedCount}
          icon={XCircle}
          meta={kpis.rejectedValue > 0 ? `Denied ${fmtCurrency(kpis.rejectedValue)}` : 'No denied value'}
          subtitle="Eligible to reopen & appeal"
          badge={
            kpis.rejectedCount > 0
              ? { tone: 'critical', label: 'Needs Appeal' }
              : { tone: 'ok', label: 'None Denied' }
          }
          trendIcon="none"
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="insurance-claims"
        data={claims}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search claim #, invoice #, policy, ICD-10, provider..."
        searchFields={(c) =>
          `${c.claimNumber} ${c.invoice?.invoiceCode ?? ''} ${c.provider?.name ?? ''} ${c.invoice?.patient?.firstName ?? ''} ${c.invoice?.patient?.lastName ?? ''} ${c.policyNumber ?? ''} ${c.preAuthNumber ?? ''} ${c.icd10Code ?? ''} ${c.cptCode ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'submittedAt', dir: 'desc' }]}
        itemLabel={['claim', 'claims']}
        exportFilename="evercare-insurance-claims"
        emptyTitle="No insurance claims found"
        emptyDescription="No payer claims match your active filters."
        drawerTitle={(c) => `Claim ${c.claimNumber}`}
        renderDrawer={(c, close) => {
          const isApproved = c.status === 'APPROVED' || c.status === 'PAID';
          return (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                    {c.invoice?.patient ? `${c.invoice.patient.firstName} ${c.invoice.patient.lastName}` : '—'}
                  </p>
                  <p className="text-xs text-slate-500">{c.provider?.name ?? '—'}</p>
                </div>
                <Badge tone={statusTone(c.status)}>{fmtEnum(c.status)}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Invoice #</p>
                  <p className="font-mono font-semibold mt-0.5">{c.invoice?.invoiceCode ?? '—'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Policy / Pre-Auth</p>
                  <p className="font-mono font-semibold mt-0.5">{c.policyNumber ?? '—'} · {c.preAuthNumber ?? '—'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">ICD-10 / CPT</p>
                  <p className="font-mono font-semibold mt-0.5">{c.icd10Code ?? '—'} / {c.cptCode ?? '—'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Submitted / Decided</p>
                  <p className="font-semibold mt-0.5">{fmtDateOnly(c.submittedAt)} → {c.decisionDate ? fmtDateOnly(c.decisionDate) : 'Pending'}</p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between"><span>Claimed Amount</span><span className="font-mono font-semibold tabular-nums">{fmtCurrency(Number(c.claimedAmount ?? 0))}</span></div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Approved Amount</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {c.approvedAmount != null ? fmtCurrency(Number(c.approvedAmount)) : 'Pending'}
                  </span>
                </div>
              </div>

              {c.denialReason && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
                  <strong>Denial / Adjustment Note:</strong> {c.denialReason}
                </div>
              )}

              {c.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>Notes:</strong> {c.notes}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                {!isApproved && c.status !== 'REJECTED' && (
                  <>
                    <Button onClick={() => { statusMut.mutate({ id: c.id, status: 'APPROVED', approvedAmount: Number(c.claimedAmount) }); close(); }}>
                      <CheckCircle2 className="h-4 w-4" /> Approve
                    </Button>
                    <Button variant="secondary" onClick={() => { close(); setDecisionClaim(c); setDecisionMode('PARTIAL'); setDecisionForm({ approvedAmount: String(Math.round(Number(c.claimedAmount) * 0.8)), denialReason: '' }); }}>
                      Partial
                    </Button>
                    <Button variant="danger" onClick={() => { close(); setDecisionClaim(c); setDecisionMode('REJECTED'); setDecisionForm({ approvedAmount: '0', denialReason: '' }); }}>
                      Reject
                    </Button>
                  </>
                )}
                {c.status === 'REJECTED' && (
                  <Button variant="secondary" onClick={() => { statusMut.mutate({ id: c.id, status: 'UNDER_REVIEW' }); close(); }}>
                    <RotateCcw className="h-4 w-4" /> Reopen
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      />

      {open && (
        <QuickModal title="Submit Insurance Claim" size="lg" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Invoice *</label>
                <SearchableSelect
                  required
                  value={form.invoiceId}
                  onChange={(val) => {
                    const inv = invoices.find((i: any) => i.id === val);
                    setForm({ ...form, invoiceId: val, claimedAmount: inv ? String(inv.totalAmount) : form.claimedAmount, providerId: inv?.payerId || form.providerId });
                  }}
                  options={invoices
                    .filter((i: any) => i.status !== 'VOID')
                    .map((i: any) => ({
                      value: i.id,
                      label: i.patient ? `${i.patient.firstName} ${i.patient.lastName}` : i.invoiceCode,
                      sublabel: `${fmtCurrency(Number(i.totalAmount))} · ${fmtDateOnly(i.createdAt)}`,
                    }))}
                  placeholder="Select invoice..."
                  searchPlaceholder="Search patient..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Insurance Provider *</label>
                <SearchableSelect
                  required
                  value={form.providerId}
                  onChange={(v) => setForm({ ...form, providerId: v })}
                  options={sortedProviders.map((p: any) => ({ value: p.id, label: p.name }))}
                  placeholder="Select provider..."
                  searchPlaceholder="Search insurance provider..."
                />
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Claimed Amount (৳) *</label><Input required type="number" step="0.01" min={1} value={form.claimedAmount} onChange={(e) => setForm({ ...form, claimedAmount: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Policy #</label><Input value={form.policyNumber} onChange={(e) => setForm({ ...form, policyNumber: e.target.value })} placeholder="POL-2026-..." /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Pre-Auth #</label><Input value={form.preAuthNumber} onChange={(e) => setForm({ ...form, preAuthNumber: e.target.value })} placeholder="PA-..." /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-xs font-medium text-slate-600 mb-1">ICD-10</label><Input value={form.icd10Code} onChange={(e) => setForm({ ...form, icd10Code: e.target.value })} placeholder="I10" /></div>
                <div><label className="block text-xs font-medium text-slate-600 mb-1">CPT</label><Input value={form.cptCode} onChange={(e) => setForm({ ...form, cptCode: e.target.value })} placeholder="99213" /></div>
              </div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Clinical / Billing Notes</label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>Submit Claim</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {decisionClaim && (
        <QuickModal
          title={decisionMode === 'PARTIAL' ? `Partial Approval — ${decisionClaim.claimNumber}` : `Reject Claim — ${decisionClaim.claimNumber}`}
          onClose={() => setDecisionClaim(null)}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              statusMut.mutate({
                id: decisionClaim.id,
                status: decisionMode,
                approvedAmount: decisionMode === 'PARTIAL' ? Number(decisionForm.approvedAmount) : 0,
                denialReason: decisionForm.denialReason || undefined,
              });
            }}
          >
            {decisionMode === 'PARTIAL' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Approved Amount (৳) *</label>
                <Input required type="number" step="0.01" min={0} max={Number(decisionClaim.claimedAmount)} value={decisionForm.approvedAmount} onChange={(e) => setDecisionForm({ ...decisionForm, approvedAmount: e.target.value })} />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{decisionMode === 'REJECTED' ? 'Denial Reason *' : 'Adjustment Note'}</label>
              <Input required={decisionMode === 'REJECTED'} value={decisionForm.denialReason} onChange={(e) => setDecisionForm({ ...decisionForm, denialReason: e.target.value })} placeholder="Non-covered service, missing pre-auth..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDecisionClaim(null)}>Cancel</Button>
              <Button type="submit" variant={decisionMode === 'REJECTED' ? 'danger' : 'primary'} disabled={statusMut.isPending}>
                {decisionMode === 'REJECTED' ? 'Confirm Rejection' : 'Save Partial Approval'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
