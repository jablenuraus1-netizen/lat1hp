import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardEdit,
  Clock,
  FileDown,
  FlaskConical,
  Plus,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input, Select } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateTime, fmtDoctorName, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';

type ResultDraft = {
  itemId: string;
  testName: string;
  unit?: string | null;
  normalRange?: string | null;
  result: string;
  isAbnormal: boolean;
  notes: string;
};

export function LabPage() {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [resultOrder, setResultOrder] = useState<any | null>(null);
  const [drafts, setDrafts] = useState<ResultDraft[]>([]);
  const [orderForm, setOrderForm] = useState({
    patientId: '',
    priority: 'ROUTINE',
    orderedBy: '',
    sampleType: 'BLOOD',
    testIds: [] as string[],
  });

  const { data: orders = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['lab-orders'],
    queryFn: () => apiFetch('/lab/orders'),
  });
  const { data: tests = [] } = useQuery<any[]>({
    queryKey: ['lab-tests'],
    queryFn: () => apiFetch('/lab/tests'),
  });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=500');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-docs'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const doctors = useMemo(
    () =>
      employees.filter((e: any) =>
        /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|gynec|intern|md/i.test(
          `${e.designation ?? ''} ${e.department?.name ?? ''}`,
        ),
      ),
    [employees],
  );

  const patientOptions = useMemo(
    () =>
      patients.map((p: any) => ({
        value: p.id,
        label: `${p.firstName} ${p.lastName}`,
        sublabel: [p.phone, p.bloodGroup].filter(Boolean).join(' · ') || undefined,
      })),
    [patients],
  );

  const doctorOptions = useMemo(
    () =>
      (doctors.length > 0 ? doctors : employees).map((d: any) => ({
        value: d.id,
        label: fmtDoctorName(d),
        sublabel: d.specialization ?? d.designation ?? undefined,
      })),
    [doctors, employees],
  );

  const createMut = useMutation({
    mutationFn: () => apiFetch('/lab/orders', { method: 'POST', body: JSON.stringify(orderForm) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lab-orders'] });
      toast.success('Lab order created with specimen barcode');
      setCreateOpen(false);
      setOrderForm({ patientId: '', priority: 'ROUTINE', orderedBy: '', sampleType: 'BLOOD', testIds: [] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveResultMut = useMutation({
    mutationFn: () =>
      apiFetch(`/lab/orders/${resultOrder.id}/result`, {
        method: 'PATCH',
        body: JSON.stringify({
          results: drafts.map((d) => ({
            itemId: d.itemId,
            result: d.result,
            isAbnormal: d.isAbnormal,
            notes: d.notes || undefined,
          })),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lab-orders'] });
      toast.success('Laboratory results saved');
      setResultOrder(null);
      setDrafts([]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openResults = (order: any) => {
    setResultOrder(order);
    setDrafts(
      (order.items ?? []).map((it: any) => ({
        itemId: it.id,
        testName: it.labTest?.name ?? 'Lab Test',
        unit: it.labTest?.unit,
        normalRange: it.labTest?.normalRange,
        result: it.result ?? '',
        isAbnormal: Boolean(it.isAbnormal),
        notes: it.notes ?? '',
      })),
    );
  };

  const kpis = useMemo(() => {
    const total = orders.length;
    const pendingOrders = orders.filter((o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED');
    const pending = pendingOrders.length;
    const processing = pendingOrders.filter((o) => o.status === 'PROCESSING').length;
    const ordered = pendingOrders.filter((o) => o.status === 'ORDERED').length;
    const completed = orders.filter((o) => o.status === 'COMPLETED').length;
    const abnormalOrders = orders.filter((o) => (o.items ?? []).some((it: any) => it.isAbnormal));
    const abnormal = abnormalOrders.length;
    const abnormalItems = orders.reduce(
      (s, o) => s + (o.items ?? []).filter((it: any) => it.isAbnormal).length,
      0,
    );
    const totalTests = orders.reduce((s, o) => s + (o.items ?? []).length, 0);
    const statOrders = orders.filter((o) => o.priority === 'STAT');
    const stat = statOrders.length;
    const statPending = statOrders.filter((o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED').length;
    const statCompleted = statOrders.filter((o) => o.status === 'COMPLETED').length;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const abnormalPct = completed > 0 ? Math.round((abnormal / completed) * 100) : 0;
    const orderSpark = buildSeriesFromDates(orders, (o) => o.orderedAt);
    const pendingSpark = buildSeriesFromDates(pendingOrders, (o) => o.orderedAt);
    return {
      total,
      pending,
      processing,
      ordered,
      completed,
      abnormal,
      abnormalItems,
      totalTests,
      stat,
      statPending,
      statCompleted,
      completionPct,
      abnormalPct,
      orderSpark,
      pendingSpark,
    };
  }, [orders]);

  const statusTone = (s: string) =>
    s === 'COMPLETED' ? 'emerald' : s === 'PROCESSING' ? 'indigo' : s === 'CANCELLED' ? 'rose' : 'blue';

  const priorityTone = (p: string) => (p === 'STAT' ? 'rose' : p === 'URGENT' ? 'orange' : 'neutral');

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'orderCode',
        label: 'Order',
        accessor: (o) => o.orderCode ?? '—',
        sortable: true,
        width: 115,
        defaultHidden: true,
        render: (o) => <span className="font-mono text-xs font-semibold">{o.orderCode}</span>,
      },
      {
        id: 'patient',
        label: 'Patient',
        mobilePrimary: true,
        accessor: (o) => (o.patient ? `${o.patient.firstName} ${o.patient.lastName}` : '—'),
        sortable: true,
        filterType: 'text',
        minWidth: 165,
        render: (o) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
              {o.patient ? `${o.patient.firstName} ${o.patient.lastName}` : '—'}
            </p>
            <p className="text-[11px] opacity-60">{fmtEnum(o.sampleType ?? 'BLOOD')}</p>
          </div>
        ),
      },
      {
        id: 'doctor',
        label: 'Ordering Doctor',
        accessor: (o) => (o.orderingDoctor ? fmtDoctorName(o.orderingDoctor) : o.orderingDoctorName || '—'),
        sortable: true,
        filterType: 'text',
        minWidth: 155,
      },
      {
        id: 'panel',
        label: 'Panel Results & Ref Ranges',
        mobileSecondary: true,
        accessor: (o) => (o.items ?? []).map((it: any) => it.labTest?.name ?? '').join(', '),
        minWidth: 260,
        render: (o) => (
          <div className="space-y-1">
            {(o.items ?? []).slice(0, 3).map((it: any) => (
              <div key={it.id} className="flex flex-wrap items-center gap-1 text-xs leading-snug">
                <span className="font-medium">{it.labTest?.name}:</span>
                {it.result ? (
                  <>
                    <span className={it.isAbnormal ? 'font-bold text-rose-600' : ''}>
                      {it.result} {it.labTest?.unit ?? ''}
                    </span>
                    <Badge tone={it.isAbnormal ? 'rose' : 'emerald'} className="px-1.5 py-0 text-[10px]">
                      {it.isAbnormal ? 'Abnormal' : 'Normal'}
                    </Badge>
                  </>
                ) : (
                  <span className="opacity-50 italic">Pending</span>
                )}
              </div>
            ))}
            {(o.items ?? []).length > 3 && (
              <p className="text-[11px] opacity-55">+{fmtPlural(o.items.length - 3, 'more test', 'more tests')}</p>
            )}
          </div>
        ),
      },
      {
        id: 'orderedAt',
        label: 'Ordered / Verified',
        accessor: (o) => o.orderedAt,
        sortValue: (o) => new Date(o.orderedAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        width: 175,
        render: (o) => (
          <div className="text-[11px] whitespace-nowrap leading-snug">
            <div>Ord: {fmtDateTime(o.orderedAt)}</div>
            <div className="opacity-60">Ver: {o.verifiedAt ? fmtDateTime(o.verifiedAt) : 'Pending'}</div>
          </div>
        ),
      },
      {
        id: 'priority',
        label: 'Priority',
        accessor: (o) => fmtEnum(o.priority),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Routine', label: 'Routine' },
          { value: 'Urgent', label: 'Urgent' },
          { value: 'Stat', label: 'STAT' },
        ],
        width: 100,
        render: (o) => <Badge tone={priorityTone(o.priority)}>{fmtEnum(o.priority)}</Badge>,
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (o) => fmtEnum(o.status),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Ordered', label: 'Ordered' },
          { value: 'Processing', label: 'Processing' },
          { value: 'Completed', label: 'Completed' },
        ],
        width: 120,
        render: (o) => <Badge tone={statusTone(o.status)}>{fmtEnum(o.status)}</Badge>,
      },
    ],
    [],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'results',
        label: 'Results',
        variant: 'primary',
        icon: <ClipboardEdit className="h-3.5 w-3.5" />,
        onClick: (o) => openResults(o),
      },
      {
        id: 'pdf',
        label: 'PDF',
        icon: <FileDown className="h-3.5 w-3.5" />,
        hidden: (o) => !Boolean(o.hasResults || (o.items ?? []).some((it: any) => it.result && String(it.result).trim())),
        onClick: (o) => downloadAuthFile(`/api/lab/orders/${o.id}/pdf`, `lab-${o.orderCode}.pdf`),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Laboratory (LIS)</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Order diagnostic panels, track specimens, enter results, and flag abnormal findings.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New Lab Order
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <KpiCard
          tone="sky"
          title="Total Lab Orders"
          value={kpis.total}
          icon={FlaskConical}
          meta={fmtPlural(kpis.totalTests, 'panel test', 'panel tests')}
          sparkData={kpis.orderSpark}
          subtitle={`${kpis.stat} STAT · ${kpis.total - kpis.stat} routine/urgent`}
          loading={isLoading}
        />
        <KpiCard
          tone="butter"
          title="Pending Results"
          value={kpis.pending}
          icon={Clock}
          sparkData={kpis.pendingSpark}
          subtitle={`${kpis.processing} processing · ${kpis.ordered} queued`}
          badge={
            kpis.statPending > 0
              ? { tone: 'critical', label: `${kpis.statPending} STAT` }
              : kpis.pending > 0
                ? { tone: 'warning', label: 'In Queue' }
                : { tone: 'ok', label: 'Cleared' }
          }
          trendIcon="activity"
          loading={isLoading}
        />
        <KpiCard
          tone="aqua"
          title="Completed"
          value={kpis.completed}
          icon={CheckCircle2}
          progress={kpis.completionPct}
          progressLabel={`${kpis.completionPct}% completed`}
          subtitle={`${Math.max(0, kpis.completed - kpis.abnormal)} normal · ${kpis.abnormal} abnormal`}
          loading={isLoading}
        />
        <KpiCard
          tone="butter"
          title="Abnormal Orders"
          value={kpis.abnormal}
          icon={AlertTriangle}
          progress={kpis.abnormalPct}
          progressLabel={`${kpis.abnormalPct}% of completed`}
          subtitle={fmtPlural(kpis.abnormalItems, 'flagged value', 'flagged values')}
          badge={
            kpis.abnormal > 0
              ? { tone: 'critical', label: 'Review Flagged' }
              : { tone: 'ok', label: 'All Normal' }
          }
          trendIcon="none"
          loading={isLoading}
        />
        <KpiCard
          tone="lime"
          title="STAT Priority"
          value={kpis.stat}
          icon={Zap}
          subtitle={`${kpis.statPending} open · ${kpis.statCompleted} completed`}
          badge={
            kpis.statPending > 0
              ? { tone: 'warning', label: 'Urgent' }
              : { tone: 'ok', label: 'None Open' }
          }
          trendIcon="activity"
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="lab-orders"
        data={orders}
        columns={columns}
        loading={isLoading}
        error={isError ? (error as any)?.message || 'Failed to load laboratory orders' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search order, specimen, patient, doctor, test..."
        searchFields={(o) =>
          [
            o.orderCode,
            o.specimenBarcode,
            o.orderingDoctorName,
            o.patient?.firstName,
            o.patient?.lastName,
            o.patient?.patientCode,
            ...(o.items ?? []).map((it: any) => it.labTest?.name ?? ''),
          ]
            .filter(Boolean)
            .join(' ')
        }
        rowActions={rowActions}
        initialSort={[{ id: 'orderedAt', dir: 'desc' }]}
        itemLabel={['lab order', 'lab orders']}
        exportFilename="evercare-lab-orders"
        drawerTitle={(o) => `Lab Order ${o.orderCode}`}
        renderDrawer={(o, close) => {
          const hasResults = Boolean(o.hasResults || (o.items ?? []).some((it: any) => it.result && String(it.result).trim()));
          return (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-2">
                <Badge tone={priorityTone(o.priority)}>{fmtEnum(o.priority)}</Badge>
                <Badge tone={statusTone(o.status)}>{fmtEnum(o.status)}</Badge>
              </div>
              <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
                <div className="flex justify-between"><span className="opacity-60">Patient</span><span className="font-semibold">{o.patient ? `${o.patient.firstName} ${o.patient.lastName}` : '—'}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Specimen</span><span className="font-mono">{o.specimenBarcode || 'N/A'} ({fmtEnum(o.sampleType ?? 'BLOOD')})</span></div>
                <div className="flex justify-between"><span className="opacity-60">Ordered By</span><span>{o.orderingDoctor ? fmtDoctorName(o.orderingDoctor) : o.orderingDoctorName || '—'}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Ordered At</span><span>{fmtDateTime(o.orderedAt)}</span></div>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase opacity-60">
                  Panel ({fmtPlural((o.items ?? []).length, 'test', 'tests')})
                </p>
                {(o.items ?? []).map((it: any) => (
                  <div key={it.id} className="rounded-[12px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{it.labTest?.name}</p>
                      <p className="opacity-60">Ref: {it.labTest?.normalRange ?? '—'} {it.labTest?.unit ?? ''}</p>
                    </div>
                    <div className="text-right">
                      {it.result ? (
                        <>
                          <p className={it.isAbnormal ? 'font-bold text-rose-600' : 'font-semibold'}>
                            {it.result} {it.labTest?.unit ?? ''}
                          </p>
                          <Badge tone={it.isAbnormal ? 'rose' : 'emerald'} className="px-1.5 py-0 text-[10px]">
                            {it.isAbnormal ? 'Abnormal' : 'Normal'}
                          </Badge>
                        </>
                      ) : (
                        <span className="opacity-50 italic">Pending</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                <Button type="button" onClick={() => { close(); openResults(o); }}>
                  <ClipboardEdit className="h-3.5 w-3.5" /> {hasResults ? 'Edit Results' : 'Enter Results'}
                </Button>
                {hasResults && (
                  <Button type="button" variant="secondary" onClick={() => downloadAuthFile(`/api/lab/orders/${o.id}/pdf`, `lab-${o.orderCode}.pdf`)}>
                    <FileDown className="h-3.5 w-3.5" /> Download PDF
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      />

      {createOpen && (
        <QuickModal title="New Laboratory Order" size="lg" onClose={() => setCreateOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (orderForm.testIds.length === 0) {
                toast.error('Select at least one lab test');
                return;
              }
              createMut.mutate();
            }}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Patient *</label>
                <SearchableSelect
                  required
                  value={orderForm.patientId}
                  onChange={(v) => setOrderForm({ ...orderForm, patientId: v })}
                  options={patientOptions}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient by name or phone..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Ordering Doctor</label>
                <SearchableSelect
                  value={orderForm.orderedBy}
                  onChange={(v) => setOrderForm({ ...orderForm, orderedBy: v })}
                  options={doctorOptions}
                  placeholder="Select doctor..."
                  searchPlaceholder="Search doctor by name..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Priority</label>
                <Select value={orderForm.priority} onChange={(e) => setOrderForm({ ...orderForm, priority: e.target.value })}>
                  <option value="ROUTINE">Routine</option>
                  <option value="STAT">STAT</option>
                  <option value="URGENT">Urgent</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Sample / Specimen Type</label>
                <Select value={orderForm.sampleType} onChange={(e) => setOrderForm({ ...orderForm, sampleType: e.target.value })}>
                  <option value="BLOOD">Blood (Venous)</option>
                  <option value="SERUM">Serum</option>
                  <option value="SPUTUM">Sputum</option>
                  <option value="SWAB">Swab</option>
                  <option value="URINE">Urine</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium opacity-75 mb-1.5">Select Panel Tests *</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 rounded-xl p-2.5">
                {sortByNameAsc(tests, (t: any) => t.name ?? '').map((t: any) => {
                  const checked = orderForm.testIds.includes(t.id);
                  return (
                    <label key={t.id} className="flex items-start gap-2 text-xs p-1.5 rounded-lg hover:bg-[#F6F3EC] dark:hover:bg-[#141824] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setOrderForm((prev) => ({
                            ...prev,
                            testIds: e.target.checked ? [...prev.testIds, t.id] : prev.testIds.filter((id) => id !== t.id),
                          }));
                        }}
                        className="mt-0.5 accent-[#232A3F] dark:accent-[#7FD1C3]"
                      />
                      <div>
                        <div className="font-medium">{t.name}</div>
                        <div className="text-[11px] opacity-60">{t.category} • Ref: {t.normalRange ?? '—'} {t.unit ?? ''}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Creating...' : 'Create Order'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {resultOrder && (
        <QuickModal title={`Laboratory Results — ${resultOrder.orderCode}`} size="lg" onClose={() => setResultOrder(null)}>
          <div className="mb-3 rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3 text-xs flex flex-wrap gap-4">
            <span><strong>Patient:</strong> {resultOrder.patient?.firstName} {resultOrder.patient?.lastName} ({resultOrder.patient?.patientCode})</span>
            <span><strong>Specimen:</strong> <span className="font-mono">{resultOrder.specimenBarcode ?? 'N/A'}</span></span>
            <span><strong>Ordered:</strong> {fmtDateTime(resultOrder.orderedAt)}</span>
          </div>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveResultMut.mutate(); }}>
            {drafts.map((d, idx) => (
              <div key={d.itemId} className="rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sm">{d.testName}</span>
                  <span className="text-xs opacity-65">Ref Range: <strong>{d.normalRange ?? 'N/A'}</strong> {d.unit ?? ''}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-5">
                    <Input
                      placeholder={`Value (${d.unit ?? 'result'})`}
                      value={d.result}
                      onChange={(e) => {
                        const next = [...drafts];
                        next[idx] = { ...d, result: e.target.value };
                        setDrafts(next);
                      }}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <Input
                      placeholder="Optional note..."
                      value={d.notes}
                      onChange={(e) => {
                        const next = [...drafts];
                        next[idx] = { ...d, notes: e.target.value };
                        setDrafts(next);
                      }}
                    />
                  </div>
                  <label className="sm:col-span-3 flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={d.isAbnormal}
                      onChange={(e) => {
                        const next = [...drafts];
                        next[idx] = { ...d, isAbnormal: e.target.checked };
                        setDrafts(next);
                      }}
                      className="accent-rose-600"
                    />
                    Flag Abnormal
                  </label>
                </div>
              </div>
            ))}
            <div className="flex justify-between items-center pt-2">
              {resultOrder.hasResults ? (
                <Button type="button" variant="secondary" onClick={() => downloadAuthFile(`/api/lab/orders/${resultOrder.id}/pdf`, `lab-${resultOrder.orderCode}.pdf`)}>
                  <FileDown className="h-4 w-4" /> Download PDF
                </Button>
              ) : <span />}
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setResultOrder(null)}>Cancel</Button>
                <Button type="submit" disabled={saveResultMut.isPending}>{saveResultMut.isPending ? 'Saving...' : 'Save Results'}</Button>
              </div>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
