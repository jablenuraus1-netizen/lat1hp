import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  Clock,
  LogOut,
  Plus,
  Scissors,
  Siren,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtDateTime, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

const STATUS_OPTIONS = ['WAITING', 'TRIAGED', 'IN_TREATMENT', 'ADMITTED', 'DISCHARGED', 'DECEASED'];
const ACUITY_RANK: Record<string, number> = { RED: 0, ORANGE: 1, YELLOW: 2, GREEN: 3, BLACK: 4 };

const triageTone = (t: string): 'rose' | 'orange' | 'amber' | 'emerald' | 'neutral' =>
  t === 'RED' ? 'rose' : t === 'ORANGE' ? 'orange' : t === 'YELLOW' ? 'amber' : t === 'GREEN' ? 'emerald' : 'neutral';

const statusTone = (s: string): 'emerald' | 'amber' | 'blue' | 'indigo' | 'rose' | 'neutral' =>
  s === 'DISCHARGED'
    ? 'emerald'
    : s === 'ADMITTED'
    ? 'indigo'
    : s === 'IN_TREATMENT'
    ? 'blue'
    : s === 'TRIAGED'
    ? 'amber'
    : s === 'DECEASED'
    ? 'rose'
    : 'neutral';

function formatWaitTime(arrivedAt: string, nowMs: number): string {
  const diffMin = Math.max(0, Math.floor((nowMs - new Date(arrivedAt).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return `${h}h ${m}m`;
}

export function EmergencyPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [nowMs, setNowMs] = useState(Date.now());

  const [open, setOpen] = useState(false);
  const [erErr, setErErr] = useState('');
  const [form, setForm] = useState({
    patientId: '',
    patientName: '',
    triageLevel: 'ORANGE',
    chiefComplaint: '',
    bedRef: '',
    assignedDocId: '',
  });

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const { data: items = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['emergency'],
    queryFn: () => apiFetch('/emergency'),
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=500');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const doctors = useMemo(
    () =>
      sortByNameAsc(
        employees.filter(
          (e: any) =>
            !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
            (/doctor|surgeon|cardiolog|neurolog|pediatr|orthop|physician|consultant/i.test(String(e.designation ?? '')) ||
              String(e.licenseNumber ?? '').startsWith('BMDC-')),
        ),
        fmtDoctorName,
      ),
    [employees],
  );
  const sortedDoctorsOrEmployees = useMemo(
    () => sortByNameAsc(doctors.length > 0 ? doctors : employees, fmtDoctorName),
    [doctors, employees],
  );
  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()),
    [patients],
  );

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/emergency', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          patientId: form.patientId || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['emergency'] });
      setOpen(false);
      setErErr('');
      setForm({ patientId: '', patientName: '', triageLevel: 'ORANGE', chiefComplaint: '', bedRef: '', assignedDocId: '' });
      toast.success('ER case registered');
    },
    onError: (e: any) => setErErr(e?.message || 'Failed to register ER case'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status, disposition }: { id: string; status: string; disposition?: string }) =>
      apiFetch(`/emergency/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, disposition }) }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['emergency'] });
      toast.success(`Case updated to ${fmtEnum(vars.status)}`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update case'),
  });

  const updateFieldMut = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      apiFetch(`/emergency/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['emergency'] });
      toast.success('Assigned doctor updated');
    },
  });

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'triageLevel',
        label: 'Triage',
        accessor: (c) => c.triageLevel,
        sortValue: (c) => ACUITY_RANK[c.triageLevel] ?? 9,
        sortable: true,
        filterType: 'select',
        filterOptions: ['RED', 'ORANGE', 'YELLOW', 'GREEN', 'BLACK'].map((t) => ({ value: t, label: t })),
        width: 110,
        render: (c) => <Badge tone={triageTone(c.triageLevel)}>{c.triageLevel}</Badge>,
      },
      {
        id: 'patientName',
        label: 'Patient',
        mobilePrimary: true,
        accessor: (c) => c.patientName,
        sortable: true,
        filterType: 'text',
        minWidth: 185,
        render: (c) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{c.patientName}</p>
            {c.patient?.guardianName && (
              <p className="text-[11px] opacity-60">
                Guardian: {c.patient.guardianName}
                {c.patient.guardianRelation ? ` (${c.patient.guardianRelation})` : ''}
              </p>
            )}
          </div>
        ),
      },
      {
        id: 'chiefComplaint',
        label: 'Chief Complaint',
        mobileSecondary: true,
        accessor: (c) => c.chiefComplaint,
        filterType: 'text',
        minWidth: 220,
      },
      {
        id: 'bedRef',
        label: 'ER Bay / Staff',
        accessor: (c) => `${c.bedRef || 'Unassigned'} ${c.assignedDoctor ? fmtDoctorName(c.assignedDoctor) : ''}`.trim(),
        minWidth: 185,
        render: (c) => (
          <div className="text-xs space-y-1">
            <p className="font-mono font-semibold">{c.bedRef || 'Unassigned'}</p>
            <select
              value={c.assignedDocId ?? ''}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => updateFieldMut.mutate({ id: c.id, body: { assignedDocId: e.target.value || null } })}
              className="text-[11px] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 rounded-lg px-2 py-1 bg-white dark:bg-[#141824] max-w-[175px]"
            >
              <option value="">Assign doctor...</option>
              {sortedDoctorsOrEmployees.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {fmtDoctorName(d)}
                </option>
              ))}
            </select>
          </div>
        ),
      },
      {
        id: 'arrivedAt',
        label: 'Arrived / Wait',
        accessor: (c) => c.arrivedAt,
        sortValue: (c) => new Date(c.arrivedAt).getTime(),
        sortable: true,
        width: 160,
        render: (c) => {
          const waitDone = ['DISCHARGED', 'ADMITTED', 'DECEASED'].includes(c.status);
          return (
            <div className="text-xs space-y-1 whitespace-nowrap">
              <p>{fmtDateTime(c.arrivedAt)}</p>
              {!waitDone && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FBEBB5] text-[#232A3F] px-2 py-0.5 font-mono text-[11px] font-semibold">
                  <Clock className="h-3 w-3 text-amber-700" />
                  {formatWaitTime(c.arrivedAt, nowMs)}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (c) => fmtEnum(c.status),
        sortable: true,
        filterType: 'select',
        filterOptions: sortByNameAsc(STATUS_OPTIONS, fmtEnum).map((s) => ({ value: fmtEnum(s), label: fmtEnum(s) })),
        width: 135,
        render: (c) => <Badge tone={statusTone(c.status)}>{fmtEnum(c.status)}</Badge>,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sortedDoctorsOrEmployees, nowMs],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'admit',
        label: 'Admit',
        icon: <BedDouble className="h-3.5 w-3.5" />,
        hidden: (c) => ['ADMITTED', 'DISCHARGED', 'DECEASED'].includes(c.status),
        onClick: (c) => {
          statusMut.mutate({ id: c.id, status: 'ADMITTED', disposition: 'Admitted to inpatient ward' });
          navigate('/admissions');
        },
      },
      {
        id: 'ot',
        label: 'OT',
        icon: <Scissors className="h-3.5 w-3.5" />,
        onClick: () => navigate('/surgery'),
      },
      {
        id: 'discharge',
        label: 'Discharge',
        variant: 'primary',
        icon: <LogOut className="h-3.5 w-3.5" />,
        hidden: (c) => ['DISCHARGED', 'DECEASED'].includes(c.status),
        onClick: (c) => statusMut.mutate({ id: c.id, status: 'DISCHARGED', disposition: 'Discharged home stable' }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Emergency Board (ER)</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Live triage board sorted by acuity (RED first) with wait timers, bays, and rapid disposition.
          </p>
        </div>
        <Button type="button" variant="danger" onClick={() => { setErErr(''); setOpen(true); }}>
          <Plus className="h-4 w-4" />
          New ER Case
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          title="Total ER Cases"
          value={items.length}
          icon={Siren}
          tone="sky"
          loading={isLoading}
          sparkData={buildSeriesFromDates(items, (c: any) => c.arrivedAt, 7)}
          subtitle={`${items.filter((i: any) => !['DISCHARGED', 'ADMITTED', 'DECEASED'].includes(i.status)).length} active in bays`}
        />
        <KpiCard
          title="Resus (RED)"
          value={items.filter((i: any) => i.triageLevel === 'RED').length}
          icon={AlertTriangle}
          tone="butter"
          loading={isLoading}
          subtitle="Immediate life-saving"
          badge={items.some((i: any) => i.triageLevel === 'RED') ? { tone: 'critical', label: 'Critical' } : { tone: 'ok', label: 'None' }}
          trendIcon="activity"
        />
        <KpiCard
          title="Emergent (ORANGE)"
          value={items.filter((i: any) => i.triageLevel === 'ORANGE').length}
          icon={AlertTriangle}
          tone="butter"
          loading={isLoading}
          subtitle="Target < 10 min seen"
          badge={items.some((i: any) => i.triageLevel === 'ORANGE') ? { tone: 'warning', label: 'High' } : null}
          trendIcon="activity"
        />
        <KpiCard
          title="Urgent (YELLOW)"
          value={items.filter((i: any) => i.triageLevel === 'YELLOW').length}
          icon={Clock}
          tone="lime"
          loading={isLoading}
          subtitle="Standard acute care"
          trendIcon="activity"
        />
        <KpiCard
          title="Stable (GREEN)"
          value={items.filter((i: any) => i.triageLevel === 'GREEN').length}
          icon={CheckCircle2}
          tone="aqua"
          loading={isLoading}
          subtitle="Fast-track outpatient"
          badge={{ tone: 'ok', label: 'Low Acuity' }}
          className="col-span-2 lg:col-span-1"
        />
      </div>

      <MasterTable
        tableId="emergency"
        data={items}
        columns={columns}
        loading={isLoading}
        error={isError ? (error as any)?.message || 'Failed to load ER cases' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search patient, complaint, bay, doctor..."
        searchFields={(c) =>
          `${c.patientName} ${c.chiefComplaint} ${c.bedRef ?? ''} ${c.assignedDoctor?.firstName ?? ''} ${c.assignedDoctor?.lastName ?? ''} ${c.triageLevel} ${c.status}`
        }
        rowActions={rowActions}
        initialSort={[
          { id: 'triageLevel', dir: 'asc' },
          { id: 'arrivedAt', dir: 'asc' },
        ]}
        itemLabel={['ER case', 'ER cases']}
        exportFilename="evercare-emergency-board"
        drawerTitle={(c) => `ER Case — ${c.patientName}`}
        renderDrawer={(c, close) => (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <Badge tone={triageTone(c.triageLevel)}>{c.triageLevel}</Badge>
              <Badge tone={statusTone(c.status)}>{fmtEnum(c.status)}</Badge>
            </div>
            <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
              <div className="flex justify-between"><span className="opacity-60">ER Bay</span><span className="font-mono font-semibold">{c.bedRef || 'Unassigned'}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Arrived</span><span>{fmtDateTime(c.arrivedAt)}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Wait Time</span><span className="font-mono font-semibold">{formatWaitTime(c.arrivedAt, nowMs)}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Assigned</span><span>{c.assignedDoctor ? fmtDoctorName(c.assignedDoctor) : 'Unassigned'}</span></div>
            </div>
            <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
              <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Chief Complaint</p>
              <p>{c.chiefComplaint}</p>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase opacity-60 mb-1">Update Status</label>
              <Select value={c.status} onChange={(e) => statusMut.mutate({ id: c.id, status: e.target.value })}>
                {sortByNameAsc(STATUS_OPTIONS, fmtEnum).map((st) => (
                  <option key={st} value={st}>{fmtEnum(st)}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  statusMut.mutate({ id: c.id, status: 'ADMITTED', disposition: 'Admitted to inpatient ward' });
                  close();
                  navigate('/admissions');
                }}
              >
                <BedDouble className="h-3.5 w-3.5" /> Admit
              </Button>
              <Button type="button" variant="secondary" onClick={() => navigate('/surgery')}>
                <Scissors className="h-3.5 w-3.5" /> Send to OT
              </Button>
              {c.status !== 'DISCHARGED' && (
                <Button
                  type="button"
                  onClick={() => {
                    statusMut.mutate({ id: c.id, status: 'DISCHARGED', disposition: 'Discharged home stable' });
                    close();
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" /> Discharge
                </Button>
              )}
            </div>
          </div>
        )}
      />

      {open && (
        <QuickModal title="New Emergency Case" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            {erErr && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{erErr}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">Link Registered Patient (optional)</label>
              <SearchableSelect
                value={form.patientId}
                onChange={(id) => {
                  const p = patients.find((x: any) => x.id === id);
                  setForm({ ...form, patientId: id, patientName: p ? `${p.firstName} ${p.lastName}` : form.patientName });
                }}
                placeholder="Walk-in / Unregistered patient"
                searchPlaceholder="Search patient by name or phone..."
                allowClear
                options={sortedPatients.map((p: any) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`,
                  sublabel: p.phone || p.gender || undefined,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Patient Name *</label>
              <Input required value={form.patientName} onChange={(e) => setForm({ ...form, patientName: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Triage Level</label>
                <Select value={form.triageLevel} onChange={(e) => setForm({ ...form, triageLevel: e.target.value })}>
                  <option value="BLACK">BLACK (Expectant)</option>
                  <option value="GREEN">GREEN (Non-Urgent)</option>
                  <option value="ORANGE">ORANGE (Emergent)</option>
                  <option value="RED">RED (Resuscitation / Critical)</option>
                  <option value="YELLOW">YELLOW (Urgent)</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ER Bay / Bed</label>
                <Input value={form.bedRef} onChange={(e) => setForm({ ...form, bedRef: e.target.value })} placeholder="Resus-1, Bay-3..." />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Assigned Doctor</label>
              <SearchableSelect
                value={form.assignedDocId}
                onChange={(v) => setForm({ ...form, assignedDocId: v })}
                placeholder="Unassigned"
                searchPlaceholder="Search doctor..."
                allowClear
                options={sortedDoctorsOrEmployees.map((d: any) => ({
                  value: d.id,
                  label: fmtDoctorName(d),
                  sublabel: d.specialization || d.department?.name || undefined,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Chief Complaint</label>
              <textarea
                required
                rows={3}
                value={form.chiefComplaint}
                onChange={(e) => setForm({ ...form, chiefComplaint: e.target.value })}
                className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#141824] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#7FD1C3]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={createMut.isPending}>Register Case</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
