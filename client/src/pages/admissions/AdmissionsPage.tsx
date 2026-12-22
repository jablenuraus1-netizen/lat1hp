import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRightLeft,
  Banknote,
  BedDouble,
  CheckCircle2,
  Clock,
  FileText,
  Plus,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDateOnly, fmtDoctorName, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

export function AdmissionsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [admitOpen, setAdmitOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [dischargeTarget, setDischargeTarget] = useState<any | null>(null);
  const [err, setErr] = useState('');

  const [form, setForm] = useState({ patientId: '', bedId: '', admittingDocId: '', diagnosis: '' });
  const [editForm, setEditForm] = useState({ diagnosis: '', admittingDocId: '', bedId: '', transferReason: '' });
  const [summary, setSummary] = useState('Discharged in stable condition.');

  const { data: items = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['admissions'],
    queryFn: () => apiFetch('/admissions'),
  });
  const { data: wards = [] } = useQuery<any[]>({
    queryKey: ['wards'],
    queryFn: () => apiFetch('/wards'),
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

  const doctors = useMemo(
    () =>
      employees.filter(
        (e: any) =>
          !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
          (/doctor|surgeon|cardiolog|neurolog|pediatr|orthop|physician|consultant/i.test(String(e.designation ?? '')) ||
            String(e.licenseNumber ?? '').startsWith('BMDC-')),
      ),
    [employees],
  );

  const availBeds = useMemo(
    () =>
      sortByNameAsc(
        wards.flatMap((w: any) =>
          (w.beds ?? []).filter((b: any) => b.status === 'AVAILABLE').map((b: any) => ({ ...b, wardName: w.name })),
        ),
        (b: any) => `${b.wardName} ${b.bedNumber}`,
      ),
    [wards],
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

  const wardOptions = useMemo(
    () => sortByNameAsc(wards, (w: any) => w.name ?? '').map((w: any) => ({ value: w.name, label: w.name })),
    [wards],
  );

  const kpis = useMemo(() => {
    const active = items.filter((a) => a.status === 'ADMITTED');
    const discharged = items.filter((a) => a.status === 'DISCHARGED');
    const avgLos =
      items.length > 0
        ? (items.reduce((s, a) => s + Number(a.losDays ?? 1), 0) / items.length).toFixed(1)
        : '0.0';
    const totalAccrued = active.reduce((s, a) => s + Number(a.accruedCharges ?? 0), 0);
    return { active: active.length, discharged: discharged.length, avgLos, totalAccrued };
  }, [items]);

  const admitMut = useMutation({
    mutationFn: () =>
      apiFetch('/admissions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: form.patientId,
          ...(form.bedId ? { bedId: form.bedId } : {}),
          ...(form.admittingDocId ? { admittingDocId: form.admittingDocId } : {}),
          diagnosis: form.diagnosis,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admissions'] });
      qc.invalidateQueries({ queryKey: ['wards'] });
      setAdmitOpen(false);
      setErr('');
      setForm({ patientId: '', bedId: '', admittingDocId: '', diagnosis: '' });
      toast.success('Patient admitted');
    },
    onError: (e: any) => setErr(e?.message || 'Admission failed'),
  });

  const editMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admissions/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          diagnosis: editForm.diagnosis,
          admittingDocId: editForm.admittingDocId || null,
          ...(editForm.bedId && editForm.bedId !== editTarget.bedId
            ? { bedId: editForm.bedId, transferReason: editForm.transferReason }
            : {}),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admissions'] });
      qc.invalidateQueries({ queryKey: ['wards'] });
      setEditTarget(null);
      toast.success('Admission updated');
    },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const dischargeMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admissions/${dischargeTarget.id}/discharge`, {
        method: 'POST',
        body: JSON.stringify({ dischargeSummary: summary }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admissions'] });
      qc.invalidateQueries({ queryKey: ['wards'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      setDischargeTarget(null);
      setSummary('Discharged in stable condition.');
      toast.success('Patient discharged and invoice generated');
    },
    onError: (e: any) => toast.error(e?.message || 'Discharge failed'),
  });

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'admissionCode',
        label: 'Code',
        accessor: (a) => a.admissionCode ?? '—',
        sortable: true,
        width: 120,
        render: (a) => <span className="font-mono text-xs font-semibold">{a.admissionCode ?? '—'}</span>,
      },
      {
        id: 'patient',
        label: 'Patient',
        mobilePrimary: true,
        accessor: (a) => (a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'),
        sortable: true,
        filterType: 'text',
        minWidth: 200,
        render: (a) => (
          <div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (a.patient?.id) navigate(`/emr?patientId=${a.patient.id}`);
              }}
              className="font-semibold text-[#232A3F] dark:text-[#EEF0F6] hover:text-teal-700 dark:hover:text-[#7FD1C3] hover:underline text-left"
            >
              {a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
            </button>
            {a.patient?.guardianName && (
              <p className="text-[11px] opacity-60 mt-0.5 max-w-[220px]">
                Guardian: {a.patient.guardianName}
                {a.patient.guardianRelation ? ` (${a.patient.guardianRelation})` : ''}
              </p>
            )}
          </div>
        ),
      },
      {
        id: 'ward',
        label: 'Ward / Bed',
        mobileSecondary: true,
        accessor: (a) => a.bed?.ward?.name ?? '—',
        sortable: true,
        filterType: 'select',
        filterOptions: wardOptions,
        minWidth: 160,
        render: (a) => (
          <div className="text-xs">
            <p className="font-medium">{a.bed?.ward?.name ?? '—'}</p>
            <p className="font-mono opacity-60">Bed {a.bed?.bedNumber ?? '—'}</p>
          </div>
        ),
      },
      {
        id: 'doctor',
        label: 'Attending Doctor',
        accessor: (a) => fmtDoctorName(a.admittingDoctor),
        sortable: true,
        filterType: 'text',
        minWidth: 160,
      },
      {
        id: 'diagnosis',
        label: 'Diagnosis',
        accessor: (a) => a.diagnosis ?? '—',
        filterType: 'text',
        minWidth: 185,
      },
      {
        id: 'admittedAt',
        label: 'Admitted',
        accessor: (a) => a.admittedAt,
        sortValue: (a) => new Date(a.admittedAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        width: 120,
        render: (a) => <span className="text-xs whitespace-nowrap">{fmtDateOnly(a.admittedAt)}</span>,
      },
      {
        id: 'losCharges',
        label: 'LOS / Charges',
        accessor: (a) => Number(a.accruedCharges ?? 0),
        sortValue: (a) => Number(a.accruedCharges ?? 0),
        sortable: true,
        align: 'right',
        width: 130,
        render: (a) => (
          <div className="text-xs text-right whitespace-nowrap">
            <p className="font-semibold">{fmtPlural(a.losDays ?? 1, 'day')}</p>
            <p className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
              {fmtCurrency(Number(a.accruedCharges ?? 0))}
            </p>
          </div>
        ),
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (a) => fmtEnum(a.status),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Admitted', label: 'Admitted' },
          { value: 'Discharged', label: 'Discharged' },
        ],
        width: 120,
        render: (a) => <Badge tone={a.status === 'DISCHARGED' ? 'emerald' : 'amber'}>{fmtEnum(a.status)}</Badge>,
      },
    ],
    [navigate, wardOptions],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'transfer',
        label: 'Edit / Transfer',
        icon: <ArrowRightLeft className="h-3.5 w-3.5" />,
        hidden: (a) => a.status === 'DISCHARGED',
        onClick: (a) => {
          setEditTarget(a);
          setEditForm({
            diagnosis: a.diagnosis ?? '',
            admittingDocId: a.admittingDocId ?? '',
            bedId: a.bedId,
            transferReason: '',
          });
        },
      },
      {
        id: 'discharge',
        label: 'Discharge',
        variant: 'primary',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        hidden: (a) => a.status === 'DISCHARGED',
        onClick: (a) => setDischargeTarget(a),
      },
      {
        id: 'pdf',
        label: 'PDF',
        icon: <FileText className="h-3.5 w-3.5" />,
        onClick: (a) =>
          downloadAuthFile(`/api/admissions/${a.id}/discharge-pdf`, `discharge-${a.admissionCode}.pdf`),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">
            Admissions &amp; Discharges
          </h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Track inpatient stays, attending physicians, length of stay, accrued bed charges, transfers, and discharges.
          </p>
        </div>
        <Button type="button" onClick={() => { setErr(''); setAdmitOpen(true); }}>
          <Plus className="h-4 w-4" />
          Admit Patient
        </Button>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Active Inpatients"
          value={kpis.active}
          icon={BedDouble}
          tone="butter"
          loading={isLoading}
          sparkData={buildSeriesFromDates(items, (a: any) => a.admittedAt, 7)}
          subtitle={`${items.length} total admissions tracked`}
          badge={kpis.active > 0 ? { tone: 'info', label: 'Occupied' } : null}
          onClick={() => navigate('/wards')}
        />
        <KpiCard
          title="Discharged"
          value={kpis.discharged}
          icon={CheckCircle2}
          tone="aqua"
          loading={isLoading}
          progress={items.length > 0 ? Math.round((kpis.discharged / items.length) * 100) : 0}
          progressLabel={`${items.length > 0 ? Math.round((kpis.discharged / items.length) * 100) : 0}% discharged`}
          subtitle={`${kpis.discharged} completed stays`}
          badge={{ tone: 'ok', label: 'Cleared' }}
        />
        <KpiCard
          title="Avg. Length of Stay"
          value={`${kpis.avgLos} d`}
          icon={Clock}
          tone="sky"
          loading={isLoading}
          subtitle="Across all inpatient episodes"
          trendIcon="activity"
        />
        <KpiCard
          title="Accrued Bed Charges"
          value={fmtCurrency(kpis.totalAccrued)}
          icon={Banknote}
          tone="lime"
          loading={isLoading}
          sparkData={buildSeriesFromDates(items, (a: any) => a.admittedAt, 7, (a: any) => Number(a.accruedCharges ?? 0))}
          subtitle="Pending inpatient bed billing"
          onClick={() => navigate('/billing')}
        />
      </div>

      <MasterTable
        tableId="admissions"
        data={items}
        columns={columns}
        loading={isLoading}
        error={isError ? (error as any)?.message || 'Failed to load admissions' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search code, patient, diagnosis, ward, bed..."
        searchFields={(a) =>
          `${a.admissionCode ?? ''} ${a.patient?.firstName ?? ''} ${a.patient?.lastName ?? ''} ${a.patient?.patientCode ?? ''} ${a.diagnosis ?? ''} ${a.bed?.ward?.name ?? ''} ${a.bed?.bedNumber ?? ''} ${fmtDoctorName(a.admittingDoctor)}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={25}
        initialSort={[{ id: 'admittedAt', dir: 'desc' }]}
        itemLabel={['admission', 'admissions']}
        exportFilename="evercare-admissions"
        drawerTitle={(a) => `Admission ${a.admissionCode ?? ''}`}
        renderDrawer={(a, close) => (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <Badge tone={a.status === 'DISCHARGED' ? 'emerald' : 'amber'}>{fmtEnum(a.status)}</Badge>
              <span className="font-mono opacity-65">{fmtDateOnly(a.admittedAt)}</span>
            </div>
            <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
              <div className="flex justify-between"><span className="opacity-60">Patient</span><span className="font-semibold">{a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : '—'}</span></div>
              {a.patient?.guardianName && (
                <div className="flex justify-between"><span className="opacity-60">Guardian</span><span>{a.patient.guardianName}{a.patient.guardianRelation ? ` (${a.patient.guardianRelation})` : ''}</span></div>
              )}
              <div className="flex justify-between"><span className="opacity-60">Ward / Bed</span><span className="font-semibold">{a.bed?.ward?.name ?? '—'} · Bed {a.bed?.bedNumber ?? '—'}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Attending</span><span className="font-medium">{fmtDoctorName(a.admittingDoctor)}</span></div>
              <div className="flex justify-between"><span className="opacity-60">LOS / Accrued</span><span className="font-mono font-semibold">{fmtPlural(a.losDays ?? 1, 'day')} · {fmtCurrency(Number(a.accruedCharges ?? 0))}</span></div>
            </div>
            <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
              <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Diagnosis</p>
              <p>{a.diagnosis || '—'}</p>
            </div>
            {a.dischargeSummary && (
              <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Discharge Summary</p>
                <p>{a.dischargeSummary}</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
              {a.patient?.id && (
                <Button type="button" variant="secondary" onClick={() => navigate(`/emr?patientId=${a.patient.id}`)}>
                  Open EMR
                </Button>
              )}
              {a.status !== 'DISCHARGED' && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      close();
                      setEditTarget(a);
                      setEditForm({ diagnosis: a.diagnosis ?? '', admittingDocId: a.admittingDocId ?? '', bedId: a.bedId, transferReason: '' });
                    }}
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      close();
                      setDischargeTarget(a);
                    }}
                  >
                    Discharge
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="secondary"
                onClick={() => downloadAuthFile(`/api/admissions/${a.id}/discharge-pdf`, `discharge-${a.admissionCode}.pdf`)}
              >
                <FileText className="h-3.5 w-3.5" /> PDF
              </Button>
            </div>
          </div>
        )}
      />

      {admitOpen && (
        <QuickModal title="Admit Patient" onClose={() => setAdmitOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); admitMut.mutate(); }}>
            {err && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">Patient</label>
              <SearchableSelect
                required
                value={form.patientId}
                onChange={(v) => { setForm({ ...form, patientId: v }); setErr(''); }}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient by name or phone..."
              />
              {(() => {
                const sp = patients.find((p: any) => p.id === form.patientId);
                if (!sp?.guardianName) return null;
                return (
                  <div className="mt-1.5 rounded-lg border border-teal-200 bg-[#CDEFE8]/60 dark:border-teal-900/50 dark:bg-teal-950/30 px-2.5 py-1.5 text-[11px] text-[#232A3F] dark:text-teal-200">
                    <span className="font-semibold">Guardian:</span> {sp.guardianName}
                    {sp.guardianRelation ? ` (${sp.guardianRelation})` : ''}
                    {sp.guardianPhone ? ` · ${sp.guardianPhone}` : ''}
                    {sp.guardianNid ? ` · NID: ${sp.guardianNid}` : ''}
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Attending Doctor</label>
              <SearchableSelect
                value={form.admittingDocId}
                onChange={(v) => setForm({ ...form, admittingDocId: v })}
                options={doctorOptions}
                placeholder="Select attending physician..."
                searchPlaceholder="Search doctor by name or specialty..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Available Bed (optional — auto-assigns)</label>
              <Select value={form.bedId} onChange={(e) => setForm({ ...form, bedId: e.target.value })}>
                <option value="">Auto-assign first available bed</option>
                {availBeds.map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.wardName} — {b.bedNumber} ({fmtCurrency(Number(b.dailyRate))}/day)
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Admitting Diagnosis</label>
              <Input
                required
                value={form.diagnosis}
                onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
                placeholder="e.g. Community-Acquired Pneumonia"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdmitOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={admitMut.isPending}>Admit Patient</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {editTarget && (
        <QuickModal title={`Edit / Transfer — ${editTarget.admissionCode}`} onClose={() => setEditTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); editMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium mb-1">Diagnosis</label>
              <Input required value={editForm.diagnosis} onChange={(e) => setEditForm({ ...editForm, diagnosis: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Attending Doctor</label>
              <SearchableSelect
                value={editForm.admittingDocId}
                onChange={(v) => setEditForm({ ...editForm, admittingDocId: v })}
                options={doctorOptions}
                placeholder="Unassigned"
                searchPlaceholder="Search doctor..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Transfer to Bed (current: {editTarget.bed?.ward?.name} / {editTarget.bed?.bedNumber})
              </label>
              <Select value={editForm.bedId} onChange={(e) => setEditForm({ ...editForm, bedId: e.target.value })}>
                <option value={editTarget.bedId}>Keep current bed ({editTarget.bed?.bedNumber})</option>
                {availBeds.map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.wardName} — {b.bedNumber} ({fmtCurrency(Number(b.dailyRate))}/day)
                  </option>
                ))}
              </Select>
            </div>
            {editForm.bedId !== editTarget.bedId && (
              <div>
                <label className="block text-xs font-medium mb-1">Transfer Reason</label>
                <Input
                  value={editForm.transferReason}
                  onChange={(e) => setEditForm({ ...editForm, transferReason: e.target.value })}
                  placeholder="Step-down care, isolation, etc."
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={editMut.isPending}>Save Changes</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {dischargeTarget && (
        <QuickModal title={`Discharge — ${dischargeTarget.admissionCode}`} onClose={() => setDischargeTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); dischargeMut.mutate(); }}>
            <p className="text-xs opacity-75">
              Length of stay: <strong>{fmtPlural(dischargeTarget.losDays ?? 1, 'day')}</strong> · Estimated bed charge:{' '}
              <strong>{fmtCurrency(Number(dischargeTarget.accruedCharges ?? 0))}</strong> (+5% tax). The bed will be
              marked <strong>Cleaning</strong>.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Discharge Summary &amp; Instructions</label>
              <textarea
                required
                rows={4}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#141824] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#7FD1C3]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDischargeTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={dischargeMut.isPending}>Confirm Discharge</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
