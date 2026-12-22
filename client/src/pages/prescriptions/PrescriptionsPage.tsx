import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit2,
  FileText,
  Pill,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtDateOnly, fmtDoctorName, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { DOSAGE_ROUTES } from '../../lib/options';
import { Badge, Button, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

interface RxItemDraft {
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  route: string;
}

const ROUTES = sortByNameAsc([...DOSAGE_ROUTES]);
const DEFAULT_ITEM: RxItemDraft = {
  medicineName: '',
  dosage: '500mg',
  frequency: 'BID',
  duration: '7 days',
  quantity: 14,
  route: 'ORAL',
};

const CLINICAL_DOCTOR_RE =
  /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i;

export function PrescriptionsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [err, setErr] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<RxItemDraft[]>([{ ...DEFAULT_ITEM }]);

  const { data: rxList = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['prescriptions'],
    queryFn: () => apiFetch('/prescriptions'),
  });

  const { data: medicines = [] } = useQuery<any[]>({
    queryKey: ['rx-medicines'],
    queryFn: () => apiFetch('/prescriptions/medicines'),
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
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const doctors = useMemo(() => {
    const matched = employees.filter(
      (e: any) =>
        !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
        (CLINICAL_DOCTOR_RE.test(String(e.designation ?? '')) ||
          CLINICAL_DOCTOR_RE.test(String(e.specialization ?? '')) ||
          /^dr\.?\s/i.test(String(e.firstName ?? ''))),
    );
    return matched.length > 0 ? matched : employees;
  }, [employees]);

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
      doctors.map((d: any) => ({
        value: d.id,
        label: fmtDoctorName(d),
        sublabel: d.specialization ?? d.designation ?? undefined,
      })),
    [doctors],
  );

  const medicineOptions = useMemo(
    () =>
      medicines.map((m: any) => ({
        value: m.name,
        label: m.name,
        sublabel: [m.strength, m.genericName].filter(Boolean).join(' · ') || undefined,
      })),
    [medicines],
  );

  const checkInteractions = async (medList = items) => {
    const names = medList.map((i) => i.medicineName.trim()).filter(Boolean);
    if (names.length < 2) {
      setWarnings([]);
      return;
    }
    try {
      const res = await apiFetch<{ warnings: string[] }>('/prescriptions/check-interactions', {
        method: 'POST',
        body: JSON.stringify({ medicines: names }),
      });
      setWarnings(res?.warnings ?? []);
    } catch {
      setWarnings([]);
    }
  };

  useEffect(() => {
    if (!open) return;
    const names = items.map((i) => i.medicineName.trim()).filter(Boolean);
    if (names.length < 2) {
      setWarnings([]);
      return;
    }
    const timer = setTimeout(() => {
      void checkInteractions(items);
    }, 280);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, open]);

  const openCreate = () => {
    setEditing(null);
    setErr('');
    setWarnings([]);
    setPatientId('');
    setDoctorId('');
    setNotes('');
    setItems([{ ...DEFAULT_ITEM }]);
    setOpen(true);
  };

  const openEdit = (rx: any) => {
    setEditing(rx);
    setErr('');
    setWarnings(rx.interactionWarnings ?? []);
    setPatientId(rx.patientId);
    setDoctorId(rx.doctorId);
    setNotes(rx.notes ?? '');
    setItems(
      (rx.items ?? []).length > 0
        ? rx.items.map((it: any) => ({
            medicineName: it.medicineName ?? '',
            dosage: it.dosage ?? '500mg',
            frequency: it.frequency ?? 'BID',
            duration: it.duration ?? '7 days',
            quantity: Number(it.quantity ?? 10),
            route: it.route ?? 'ORAL',
          }))
        : [{ ...DEFAULT_ITEM }],
    );
    setOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payloadItems = items.map((it) => ({ ...it, quantity: Number(it.quantity) || 1 }));
      if (editing) {
        return apiFetch(`/prescriptions/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            notes: notes.trim() || null,
            items: payloadItems,
          }),
        });
      }
      return apiFetch('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          doctorId,
          notes: notes.trim() || undefined,
          items: payloadItems,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      setOpen(false);
      setEditing(null);
      setErr('');
      setWarnings([]);
      toast.success(editing ? 'Prescription updated' : 'Prescription created');
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save prescription'),
  });

  const dispenseMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/dispense`, { method: 'PATCH' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      toast.success('Prescription marked as dispensed');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to dispense'),
  });

  const refillMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/refill`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      toast.success('Refill prescription created');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to create refill'),
  });

  const cancelMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch(`/prescriptions/${id}/cancel`, { method: 'PATCH', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      setCancelTarget(null);
      setCancelReason('');
      toast.success('Prescription cancelled');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to cancel prescription'),
  });

  const statusTone = (s: string): 'emerald' | 'amber' | 'rose' | 'neutral' =>
    s === 'DISPENSED' ? 'emerald' : s === 'ACTIVE' ? 'amber' : s === 'CANCELLED' ? 'rose' : 'neutral';

  const kpis = useMemo(
    () => ({
      total: rxList.length,
      active: rxList.filter((r) => r.status === 'ACTIVE').length,
      dispensed: rxList.filter((r) => r.status === 'DISPENSED').length,
      interactions: rxList.filter((r) => (r.interactionWarnings ?? []).length > 0).length,
    }),
    [rxList],
  );

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'createdAt',
        label: 'Date',
        accessor: (rx) => rx.createdAt,
        sortValue: (rx) => new Date(rx.createdAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        width: 120,
        render: (rx) => <span className="text-xs whitespace-nowrap">{fmtDateOnly(rx.createdAt)}</span>,
      },
      {
        id: 'patient',
        label: 'Patient',
        mobilePrimary: true,
        accessor: (rx) => (rx.patient ? `${rx.patient.firstName} ${rx.patient.lastName}` : 'Patient'),
        sortable: true,
        filterType: 'text',
        minWidth: 175,
        render: (rx) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
              {rx.patient ? `${rx.patient.firstName} ${rx.patient.lastName}` : 'Patient'}
            </p>
            {rx.patient?.patientCode && (
              <p className="text-[11px] font-mono opacity-60">{rx.patient.patientCode}</p>
            )}
          </div>
        ),
      },
      {
        id: 'doctor',
        label: 'Doctor',
        mobileSecondary: true,
        accessor: (rx) => fmtDoctorName(rx.doctor),
        sortable: true,
        filterType: 'text',
        minWidth: 165,
      },
      {
        id: 'medications',
        label: 'Medications',
        accessor: (rx) => (rx.items ?? []).map((it: any) => it.medicineName).join(', '),
        minWidth: 280,
        render: (rx) => {
          const rxWarnings: string[] = rx.interactionWarnings ?? [];
          return (
            <div className="space-y-1.5">
              {(rx.items ?? []).slice(0, 3).map((it: any) => (
                <div
                  key={it.id ?? `${it.medicineName}-${it.dosage}`}
                  className="text-xs rounded-lg bg-[#F6F3EC] dark:bg-[#141824] px-2.5 py-1"
                >
                  <span className="font-semibold">{it.medicineName}</span>
                  <span className="opacity-70">
                    {' '}
                    · {it.dosage} · {fmtEnum(it.frequency)} · {it.duration} · {fmtEnum(it.route)}
                  </span>
                </div>
              ))}
              {(rx.items ?? []).length > 3 && (
                <p className="text-[11px] opacity-60">+{rx.items.length - 3} more {rx.items.length - 3 === 1 ? 'medication' : 'medications'}</p>
              )}
              {rxWarnings.length > 0 && (
                <div className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  {fmtPlural(rxWarnings.length, 'interaction warning', 'interaction warnings')}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'itemCount',
        label: 'Items',
        accessor: (rx) => (rx.items ?? []).length,
        sortValue: (rx) => (rx.items ?? []).length,
        sortable: true,
        align: 'right',
        width: 80,
        defaultHidden: true,
        render: (rx) => <span className="font-mono text-xs">{(rx.items ?? []).length}</span>,
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (rx) => fmtEnum(rx.status),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Active', label: 'Active' },
          { value: 'Dispensed', label: 'Dispensed' },
          { value: 'Cancelled', label: 'Cancelled' },
        ],
        width: 120,
        render: (rx) => <Badge tone={statusTone(rx.status)}>{fmtEnum(rx.status)}</Badge>,
      },
    ],
    [],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'dispense',
        label: 'Dispense',
        variant: 'primary',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        hidden: (rx) => rx.status !== 'ACTIVE',
        onClick: (rx) => dispenseMut.mutate(rx.id),
      },
      {
        id: 'edit',
        label: 'Edit',
        icon: <Edit2 className="h-3.5 w-3.5" />,
        hidden: (rx) => rx.status !== 'ACTIVE',
        onClick: (rx) => openEdit(rx),
      },
      {
        id: 'refill',
        label: 'Refill',
        icon: <RefreshCw className="h-3.5 w-3.5" />,
        onClick: (rx) => refillMut.mutate(rx.id),
      },
      {
        id: 'pdf',
        label: 'PDF',
        icon: <FileText className="h-3.5 w-3.5" />,
        onClick: (rx) =>
          downloadAuthFile(`/api/prescriptions/${rx.id}/pdf`, `rx-${rx.patient?.patientCode ?? rx.id}.pdf`),
      },
      {
        id: 'cancel',
        label: 'Cancel',
        variant: 'danger',
        icon: <XCircle className="h-3.5 w-3.5" />,
        hidden: (rx) => rx.status === 'CANCELLED' || rx.status === 'DISPENSED',
        onClick: (rx) => {
          setCancelTarget(rx);
          setCancelReason('');
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Prescriptions (Rx)</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Write e-prescriptions, inspect drug-interaction alerts, edit, refill, cancel, dispense, and export PDF.
          </p>
        </div>
        <Button type="button" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Prescription
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Prescriptions"
          value={kpis.total}
          icon={Pill}
          tone="sky"
          loading={isLoading}
          sparkData={buildSeriesFromDates(rxList, (r: any) => r.createdAt, 7)}
          subtitle={`${rxList.reduce((s: number, r: any) => s + (r.items?.length ?? 0), 0)} total medication lines`}
        />
        <KpiCard
          title="Active Orders"
          value={kpis.active}
          icon={Clock}
          tone="butter"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.active / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.active / kpis.total) * 100) : 0}% awaiting dispense`}
          subtitle="Open for pharmacy fulfillment"
          trendIcon="activity"
        />
        <KpiCard
          title="Dispensed"
          value={kpis.dispensed}
          icon={CheckCircle2}
          tone="aqua"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.dispensed / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.dispensed / kpis.total) * 100) : 0}% fulfilled`}
          subtitle={`${kpis.dispensed} of ${kpis.total} completed`}
          badge={{ tone: 'ok', label: 'Fulfilled' }}
        />
        <KpiCard
          title="Interaction Alerts"
          value={kpis.interactions}
          icon={AlertTriangle}
          tone="lime"
          loading={isLoading}
          subtitle={kpis.interactions > 0 ? 'Review drug-pair warnings' : 'No conflicts detected'}
          badge={kpis.interactions > 0 ? { tone: 'critical', label: 'Action Req.' } : { tone: 'ok', label: 'Safe' }}
          trendIcon="activity"
        />
      </div>

      <MasterTable
        tableId="prescriptions"
        data={rxList}
        columns={columns}
        loading={isLoading}
        error={isError ? (error as any)?.message || 'Failed to load prescriptions' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search patient, doctor, medication..."
        searchFields={(rx) =>
          `${rx.patient?.firstName ?? ''} ${rx.patient?.lastName ?? ''} ${rx.patient?.patientCode ?? ''} ${fmtDoctorName(rx.doctor)} ${(rx.items ?? []).map((it: any) => it.medicineName).join(' ')} ${rx.notes ?? ''} ${rx.status ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={25}
        initialSort={[{ id: 'createdAt', dir: 'desc' }]}
        itemLabel={['prescription', 'prescriptions']}
        exportFilename="evercare-prescriptions"
        drawerTitle={(rx) => `Rx — ${rx.patient ? `${rx.patient.firstName} ${rx.patient.lastName}` : 'Patient'}`}
        renderDrawer={(rx, close) => {
          const rxWarnings: string[] = rx.interactionWarnings ?? [];
          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Badge tone={statusTone(rx.status)}>{fmtEnum(rx.status)}</Badge>
                <span className="text-xs opacity-65">{fmtDateOnly(rx.createdAt)}</span>
              </div>

              <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="opacity-60">Patient</span>
                  <span className="font-semibold">
                    {rx.patient ? `${rx.patient.firstName} ${rx.patient.lastName}` : 'Patient'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-60">Prescribed By</span>
                  <span className="font-semibold">{fmtDoctorName(rx.doctor)}</span>
                </div>
              </div>

              {rxWarnings.length > 0 && (
                <div className="rounded-[14px] border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 p-3 space-y-1 text-xs text-rose-800 dark:text-rose-200">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    Drug Interaction Warnings
                  </p>
                  {rxWarnings.map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase opacity-60">
                  Medications ({fmtPlural((rx.items ?? []).length, 'item', 'items')})
                </p>
                {(rx.items ?? []).map((it: any) => (
                  <div
                    key={it.id ?? `${it.medicineName}-${it.dosage}`}
                    className="rounded-[12px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 text-xs"
                  >
                    <p className="font-semibold">{it.medicineName}</p>
                    <p className="opacity-70 mt-0.5">
                      {it.dosage} · {fmtEnum(it.frequency)} · {it.duration} · {fmtEnum(it.route)} · Qty {it.quantity}
                    </p>
                  </div>
                ))}
              </div>

              {rx.notes && (
                <div className="rounded-[12px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 text-xs">
                  <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Clinical Notes</p>
                  <p>{rx.notes}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                {rx.status === 'ACTIVE' && (
                  <Button
                    type="button"
                    onClick={() => {
                      dispenseMut.mutate(rx.id);
                      close();
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Dispense
                  </Button>
                )}
                {rx.status === 'ACTIVE' && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      close();
                      openEdit(rx);
                    }}
                  >
                    <Edit2 className="h-4 w-4" />
                    Edit
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    downloadAuthFile(`/api/prescriptions/${rx.id}/pdf`, `rx-${rx.patient?.patientCode ?? rx.id}.pdf`)
                  }
                >
                  <FileText className="h-4 w-4" />
                  Export PDF
                </Button>
              </div>
            </div>
          );
        }}
      />

      {open && (
        <QuickModal
          title={editing ? 'Edit Prescription' : 'New Prescription'}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
          size="xl"
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            {err && <p className="text-xs text-rose-600 bg-rose-50 p-2 rounded">{err}</p>}
            {warnings.length > 0 && (
              <div className="text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 p-3 rounded-lg space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  Drug Interaction {fmtPlural(warnings.length, 'Warning', 'Warnings')} Detected
                </p>
                {warnings.map((w, i) => (
                  <p key={i} className="pl-5">
                    • {w}
                  </p>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Patient</label>
                <SearchableSelect
                  required
                  disabled={Boolean(editing)}
                  value={patientId}
                  onChange={setPatientId}
                  options={patientOptions}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient by name or phone..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Doctor</label>
                <SearchableSelect
                  required
                  disabled={Boolean(editing)}
                  value={doctorId}
                  onChange={setDoctorId}
                  options={doctorOptions}
                  placeholder="Select doctor..."
                  searchPlaceholder="Search doctor by name or specialty..."
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold uppercase opacity-60">Medications</label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1 text-xs border-amber-300 text-amber-800 hover:bg-amber-50"
                    onClick={() => void checkInteractions(items)}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Check Interactions
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1 text-xs"
                    onClick={() => setItems([...items, { ...DEFAULT_ITEM }])}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Med
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {items.map((it, idx) => {
                  const rowMedOpts =
                    it.medicineName && !medicineOptions.some((o) => o.value === it.medicineName)
                      ? [{ value: it.medicineName, label: it.medicineName }, ...medicineOptions]
                      : medicineOptions;
                  return (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <div className="col-span-4">
                        <SearchableSelect
                          required
                          value={it.medicineName}
                          onChange={(val) => {
                            const med = medicines.find((m: any) => m.name === val);
                            const n = [...items];
                            n[idx] = {
                              ...it,
                              medicineName: val,
                              dosage: med?.strength || it.dosage,
                            };
                            setItems(n);
                          }}
                          options={rowMedOpts}
                          placeholder="Select medication..."
                          searchPlaceholder="Search medicine..."
                        />
                      </div>
                      <Input
                        required
                        placeholder="Dose"
                        value={it.dosage}
                        onChange={(e) => {
                          const n = [...items];
                          n[idx] = { ...it, dosage: e.target.value };
                          setItems(n);
                        }}
                        className="col-span-2 text-xs py-1.5"
                      />
                      <Input
                        required
                        placeholder="Freq (BID)"
                        value={it.frequency}
                        onChange={(e) => {
                          const n = [...items];
                          n[idx] = { ...it, frequency: e.target.value };
                          setItems(n);
                        }}
                        className="col-span-1 text-xs py-1.5"
                      />
                      <Input
                        required
                        placeholder="Duration"
                        value={it.duration}
                        onChange={(e) => {
                          const n = [...items];
                          n[idx] = { ...it, duration: e.target.value };
                          setItems(n);
                        }}
                        className="col-span-2 text-xs py-1.5"
                      />
                      <Select
                        value={it.route}
                        onChange={(e) => {
                          const n = [...items];
                          n[idx] = { ...it, route: e.target.value };
                          setItems(n);
                        }}
                        className="col-span-2 text-xs py-1.5 px-2"
                      >
                        {ROUTES.map((r) => (
                          <option key={r} value={r}>
                            {fmtEnum(r)}
                          </option>
                        ))}
                      </Select>
                      <div className="col-span-1 flex items-center gap-1">
                        <Input
                          type="number"
                          min={1}
                          value={it.quantity}
                          onChange={(e) => {
                            const n = [...items];
                            n[idx] = { ...it, quantity: Number(e.target.value) };
                            setItems(n);
                          }}
                          className="text-xs py-1.5 px-1.5 text-center"
                          title="Quantity"
                        />
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setItems(items.filter((_, i) => i !== idx))}
                            className="text-rose-500 hover:text-rose-700 p-0.5"
                            title="Remove medication"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium opacity-75 mb-1">Clinical Notes (optional)</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#141824] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#7FD1C3]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Save Prescription'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {cancelTarget && (
        <QuickModal title="Cancel Prescription" onClose={() => setCancelTarget(null)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              cancelMut.mutate({ id: cancelTarget.id, reason: cancelReason.trim() });
            }}
          >
            <p className="text-sm opacity-80">
              Cancel this prescription for{' '}
              <strong>
                {cancelTarget.patient?.firstName} {cancelTarget.patient?.lastName}
              </strong>
              ?
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Reason (optional)</label>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Therapy changed, adverse reaction..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setCancelTarget(null)}>
                Keep Active
              </Button>
              <Button type="submit" variant="danger" disabled={cancelMut.isPending}>
                Confirm Cancel
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
