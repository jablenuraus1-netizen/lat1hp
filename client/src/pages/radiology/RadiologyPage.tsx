import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileDown,
  FileEdit,
  Plus,
  Scan,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input, Select } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateTime, fmtDoctorName, fmtEnum, fmtPlural } from '../../lib/utils';

export function RadiologyPage() {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [viewerOrder, setViewerOrder] = useState<any | null>(null);
  const [reportOrder, setReportOrder] = useState<any | null>(null);
  const [reportText, setReportText] = useState('');
  const [radiologist, setRadiologist] = useState('');
  const [form, setForm] = useState({
    patientId: '',
    modality: 'XRAY',
    studyName: '',
    price: '650',
    priority: 'ROUTINE',
    orderingDoctor: '',
  });

  const { data: orders = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['radiology'],
    queryFn: () => apiFetch('/radiology'),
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
        /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|gynec|radiolog|intern|md/i.test(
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
        sublabel: [fmtEnum(p.gender), p.phone].filter(Boolean).join(' · '),
      })),
    [patients],
  );
  const doctorNameOptions = useMemo(
    () =>
      (doctors.length > 0 ? doctors : employees).map((d: any) => {
        const name = fmtDoctorName(d);
        return { value: name, label: name, sublabel: d.specialization ?? d.designation ?? undefined };
      }),
    [doctors, employees],
  );

  const selectedPatient = useMemo(() => patients.find((p: any) => p.id === form.patientId), [patients, form.patientId]);
  const isMaleMammo = Boolean(
    selectedPatient &&
      String(selectedPatient.gender).toUpperCase() === 'MALE' &&
      form.modality.toUpperCase().includes('MAMMO'),
  );

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/radiology', {
        method: 'POST',
        body: JSON.stringify({ ...form, price: Number(form.price || 1500) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['radiology'] });
      toast.success('Radiology order created');
      setCreateOpen(false);
      setForm({ patientId: '', modality: 'XRAY', studyName: '', price: '650', priority: 'ROUTINE', orderingDoctor: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reportMut = useMutation({
    mutationFn: () =>
      apiFetch(`/radiology/${reportOrder.id}/report`, {
        method: 'PATCH',
        body: JSON.stringify({ reportText, radiologist: radiologist || undefined }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['radiology'] });
      toast.success('Radiology report saved');
      setReportOrder(null);
      setReportText('');
      setRadiologist('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const total = orders.length;
    const pendingOrders = orders.filter((o) => o.status !== 'REPORTED');
    const ordered = pendingOrders.length;
    const inProgress = pendingOrders.filter((o) => o.status === 'IN_PROGRESS').length;
    const queued = ordered - inProgress;
    const reported = orders.filter((o) => o.status === 'REPORTED').length;
    const statCount = orders.filter((o) => o.priority === 'STAT').length;
    const urgentCount = orders.filter((o) => o.priority === 'URGENT').length;
    const urgent = statCount + urgentCount;
    const urgentPending = pendingOrders.filter((o) => o.priority === 'STAT' || o.priority === 'URGENT').length;
    const totalFees = orders.reduce((s, o) => s + Number(o.price ?? 0), 0);
    const modalities = new Set(orders.map((o) => o.modality).filter(Boolean)).size;
    const reportedPct = total > 0 ? Math.round((reported / total) * 100) : 0;
    const orderSpark = buildSeriesFromDates(orders, (o) => o.createdAt);
    const pendingSpark = buildSeriesFromDates(pendingOrders, (o) => o.createdAt);
    return {
      total,
      ordered,
      inProgress,
      queued,
      reported,
      statCount,
      urgentCount,
      urgent,
      urgentPending,
      totalFees,
      modalities,
      reportedPct,
      orderSpark,
      pendingSpark,
    };
  }, [orders]);

  const statusTone = (s: string) => (s === 'REPORTED' ? 'emerald' : s === 'IN_PROGRESS' ? 'indigo' : 'blue');
  const priorityTone = (p: string) => (p === 'STAT' ? 'rose' : p === 'URGENT' ? 'orange' : 'neutral');

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'createdAt',
        label: 'Requested',
        accessor: (r) => r.createdAt,
        sortValue: (r) => new Date(r.createdAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        width: 155,
        render: (r) => <span className="text-xs whitespace-nowrap">{fmtDateTime(r.createdAt)}</span>,
      },
      {
        id: 'patient',
        label: 'Patient',
        mobilePrimary: true,
        accessor: (r) => (r.patient ? `${r.patient.firstName} ${r.patient.lastName}` : '—'),
        sortable: true,
        filterType: 'text',
        minWidth: 160,
        render: (r) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
              {r.patient ? `${r.patient.firstName} ${r.patient.lastName}` : '—'}
            </p>
            <p className="text-[11px] opacity-60">{fmtEnum(r.patient?.gender)}</p>
          </div>
        ),
      },
      {
        id: 'modality',
        label: 'Modality',
        accessor: (r) => fmtEnum(r.modality),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'CT', label: 'CT' },
          { value: 'Mammography', label: 'Mammography' },
          { value: 'MRI', label: 'MRI' },
          { value: 'Ultrasound', label: 'Ultrasound' },
          { value: 'X-Ray', label: 'X-Ray' },
        ],
        width: 125,
        render: (r) => <Badge tone="indigo">{fmtEnum(r.modality)}</Badge>,
      },
      {
        id: 'studyName',
        label: 'Study & Fee',
        mobileSecondary: true,
        accessor: (r) => r.studyName,
        sortable: true,
        filterType: 'text',
        minWidth: 205,
        render: (r) => (
          <div>
            <p className="font-medium leading-snug">{r.studyName}</p>
            <p className="text-[11px] font-mono opacity-60">{fmtCurrency(Number(r.price ?? 0))}</p>
          </div>
        ),
      },
      {
        id: 'doctors',
        label: 'Ordering / Radiologist',
        accessor: (r) => `${r.orderingDoctor ?? '—'} / ${r.radiologist ?? 'Pending'}`,
        minWidth: 185,
        render: (r) => (
          <div className="text-xs">
            <div><span className="opacity-55">Order:</span> {r.orderingDoctor ?? '—'}</div>
            <div><span className="opacity-55">Rad:</span> {r.radiologist ?? 'Pending'}</div>
          </div>
        ),
      },
      {
        id: 'priority',
        label: 'Priority',
        accessor: (r) => fmtEnum(r.priority),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Routine', label: 'Routine' },
          { value: 'Urgent', label: 'Urgent' },
          { value: 'Stat', label: 'STAT' },
        ],
        width: 100,
        render: (r) => <Badge tone={priorityTone(r.priority)}>{fmtEnum(r.priority)}</Badge>,
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (r) => fmtEnum(r.status),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Ordered', label: 'Ordered' },
          { value: 'Reported', label: 'Reported' },
        ],
        width: 115,
        render: (r) => <Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge>,
      },
    ],
    [],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'view',
        label: 'View',
        icon: <Eye className="h-3.5 w-3.5" />,
        onClick: (r) => setViewerOrder(r),
      },
      {
        id: 'report',
        label: 'Report',
        variant: 'primary',
        icon: <FileEdit className="h-3.5 w-3.5" />,
        onClick: (r) => {
          setReportOrder(r);
          setReportText(r.reportText ?? '');
          setRadiologist(r.radiologist ?? '');
        },
      },
      {
        id: 'pdf',
        label: 'PDF',
        icon: <FileDown className="h-3.5 w-3.5" />,
        onClick: (r) => downloadAuthFile(`/api/radiology/${r.id}/pdf`, `rad-${r.orderCode}.pdf`),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Radiology (RIS)</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Imaging orders, clinical gender validation, report viewer, and PDF export.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New Imaging Order
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="sky"
          title="Total Studies"
          value={kpis.total}
          icon={Scan}
          meta={`Billed ${fmtCurrency(kpis.totalFees)}`}
          sparkData={kpis.orderSpark}
          subtitle={fmtPlural(kpis.modalities, 'active modality', 'active modalities')}
          loading={isLoading}
        />
        <KpiCard
          tone="butter"
          title="Ordered / Pending"
          value={kpis.ordered}
          icon={Clock}
          sparkData={kpis.pendingSpark}
          subtitle={`${kpis.inProgress} in progress · ${kpis.queued} ordered`}
          badge={
            kpis.urgentPending > 0
              ? { tone: 'critical', label: `${kpis.urgentPending} Urgent` }
              : kpis.ordered > 0
                ? { tone: 'warning', label: 'Awaiting Report' }
                : { tone: 'ok', label: 'All Reported' }
          }
          trendIcon="activity"
          loading={isLoading}
        />
        <KpiCard
          tone="aqua"
          title="Reported"
          value={kpis.reported}
          icon={CheckCircle2}
          progress={kpis.reportedPct}
          progressLabel={`${kpis.reportedPct}% reported`}
          subtitle={fmtPlural(kpis.reported, 'finalized report', 'finalized reports')}
          loading={isLoading}
        />
        <KpiCard
          tone="lime"
          title="STAT / Urgent"
          value={kpis.urgent}
          icon={Zap}
          subtitle={`${kpis.statCount} STAT · ${kpis.urgentCount} Urgent`}
          badge={
            kpis.urgentPending > 0
              ? { tone: 'critical', label: 'Priority Queue' }
              : { tone: 'ok', label: 'On Track' }
          }
          trendIcon="activity"
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="radiology"
        data={orders}
        columns={columns}
        loading={isLoading}
        error={isError ? (error as any)?.message || 'Failed to load radiology orders' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search order ID, patient, modality, study, doctor..."
        searchFields={(r) =>
          [r.orderCode, r.modality, fmtEnum(r.modality), r.studyName, r.radiologist, r.orderingDoctor, r.patient?.firstName, r.patient?.lastName, r.patient?.patientCode]
            .filter(Boolean)
            .join(' ')
        }
        rowActions={rowActions}
        initialSort={[{ id: 'createdAt', dir: 'desc' }]}
        itemLabel={['imaging order', 'imaging orders']}
        exportFilename="evercare-radiology"
        drawerTitle={(r) => `${fmtEnum(r.modality)} — ${r.orderCode}`}
        renderDrawer={(r, close) => (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <Badge tone="indigo">{fmtEnum(r.modality)}</Badge>
              <Badge tone={priorityTone(r.priority)}>{fmtEnum(r.priority)}</Badge>
              <Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge>
            </div>
            <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
              <div className="flex justify-between"><span className="opacity-60">Patient</span><span className="font-semibold">{r.patient ? `${r.patient.firstName} ${r.patient.lastName}` : '—'}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Study</span><span className="font-semibold text-right">{r.studyName}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Fee</span><span className="font-mono">{fmtCurrency(Number(r.price ?? 0))}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Ordering</span><span>{r.orderingDoctor ?? '—'}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Radiologist</span><span>{r.radiologist ?? 'Pending'}</span></div>
            </div>
            <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
              <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Findings &amp; Impression</p>
              <p className="whitespace-pre-wrap">{r.reportText || 'Report has not been finalized yet.'}</p>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
              <Button type="button" onClick={() => { close(); setReportOrder(r); setReportText(r.reportText ?? ''); setRadiologist(r.radiologist ?? ''); }}>
                <FileEdit className="h-3.5 w-3.5" /> {r.status === 'REPORTED' ? 'Edit Report' : 'Write Report'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => { close(); setViewerOrder(r); }}>
                <Eye className="h-3.5 w-3.5" /> Viewer
              </Button>
              <Button type="button" variant="secondary" onClick={() => downloadAuthFile(`/api/radiology/${r.id}/pdf`, `rad-${r.orderCode}.pdf`)}>
                <FileDown className="h-3.5 w-3.5" /> PDF
              </Button>
            </div>
          </div>
        )}
      />

      {createOpen && (
        <QuickModal title="New Radiology / Imaging Order" onClose={() => setCreateOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (isMaleMammo) {
                toast.error('Mammography cannot be ordered for a male patient.');
                return;
              }
              createMut.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-medium opacity-75 mb-1">Patient *</label>
              <SearchableSelect
                required
                value={form.patientId}
                onChange={(v) => setForm({ ...form, patientId: v })}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient by name..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Modality *</label>
                <Select value={form.modality} onChange={(e) => setForm({ ...form, modality: e.target.value })}>
                  <option value="CT">CT Scan</option>
                  <option value="MAMMOGRAPHY">Mammography</option>
                  <option value="MRI">MRI</option>
                  <option value="ULTRASOUND">Ultrasound</option>
                  <option value="XRAY">X-Ray</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Priority</label>
                <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  <option value="ROUTINE">Routine</option>
                  <option value="STAT">STAT</option>
                  <option value="URGENT">Urgent</option>
                </Select>
              </div>
            </div>
            {isMaleMammo && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Clinical mismatch: Mammography screening cannot be ordered for a male patient.</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium opacity-75 mb-1">Study Description *</label>
              <Input
                required
                placeholder="e.g. Chest X-Ray PA View"
                value={form.studyName}
                onChange={(e) => setForm({ ...form, studyName: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Ordering Physician</label>
                <SearchableSelect
                  value={form.orderingDoctor}
                  onChange={(v) => setForm({ ...form, orderingDoctor: v })}
                  options={doctorNameOptions}
                  placeholder="Select physician..."
                  searchPlaceholder="Search doctor..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Fee (৳)</label>
                <Input type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending || isMaleMammo}>{createMut.isPending ? 'Creating...' : 'Create Order'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {viewerOrder && (
        <QuickModal title={`Imaging Viewer — ${viewerOrder.orderCode}`} size="lg" onClose={() => setViewerOrder(null)}>
          <div className="space-y-4">
            <div className="rounded-[18px] bg-[#232A3F] text-[#EEF0F6] p-6 flex flex-col items-center justify-center min-h-[180px]">
              <Scan className="h-12 w-12 text-[#7FD1C3] mb-2" />
              <p className="font-semibold text-sm">{fmtEnum(viewerOrder.modality)} — {viewerOrder.studyName}</p>
              <p className="text-xs opacity-65 mt-1">
                {viewerOrder.studies?.length ? `${viewerOrder.studies.length} DICOM series archived` : 'Diagnostic study preview placeholder'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3">
                <p className="opacity-60">Patient</p>
                <p className="font-semibold">{viewerOrder.patient?.firstName} {viewerOrder.patient?.lastName} ({viewerOrder.patient?.patientCode})</p>
              </div>
              <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3">
                <p className="opacity-60">Order / Priority</p>
                <p className="font-semibold">{viewerOrder.orderCode} • {fmtEnum(viewerOrder.priority)}</p>
              </div>
              <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3">
                <p className="opacity-60">Ordering Physician</p>
                <p className="font-semibold">{viewerOrder.orderingDoctor ?? '—'}</p>
              </div>
              <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3">
                <p className="opacity-60">Reporting Radiologist</p>
                <p className="font-semibold">{viewerOrder.radiologist ?? 'Pending'}</p>
              </div>
            </div>
            <div className="rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
              <p className="text-xs font-semibold uppercase opacity-55 mb-1">Findings &amp; Impression</p>
              <p className="text-sm whitespace-pre-wrap">{viewerOrder.reportText || 'Report has not been finalized yet.'}</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => downloadAuthFile(`/api/radiology/${viewerOrder.id}/pdf`, `rad-${viewerOrder.orderCode}.pdf`)}>
                <FileDown className="h-4 w-4" /> Export PDF
              </Button>
              <Button onClick={() => setViewerOrder(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {reportOrder && (
        <QuickModal title={`Radiology Report — ${reportOrder.orderCode}`} onClose={() => setReportOrder(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); reportMut.mutate(); }}>
            <div className="text-xs opacity-70">
              {reportOrder.patient?.firstName} {reportOrder.patient?.lastName} • {fmtEnum(reportOrder.modality)} — {reportOrder.studyName}
            </div>
            <div>
              <label className="block text-xs font-medium opacity-75 mb-1">Reporting Radiologist</label>
              <Input value={radiologist} onChange={(e) => setRadiologist(e.target.value)} placeholder="Dr. ..." />
            </div>
            <div>
              <label className="block text-xs font-medium opacity-75 mb-1">Findings &amp; Impression *</label>
              <textarea
                required
                rows={5}
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#141824] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#7FD1C3]"
                placeholder="Enter structured findings and clinical impression..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setReportOrder(null)}>Cancel</Button>
              <Button type="submit" disabled={reportMut.isPending}>{reportMut.isPending ? 'Saving...' : 'Save Report'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
