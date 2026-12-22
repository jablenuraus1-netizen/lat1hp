import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit2,
  List,
  Plus,
  Scissors,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtDateOnly, fmtDateTime, fmtDoctorName, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

function toLocalDateTimeInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SurgeryPage() {
  const qc = useQueryClient();
  const [view, setView] = useState<'list' | 'timeline'>('list');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [checklistTarget, setChecklistTarget] = useState<any | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    theaterId: '',
    procedureName: '',
    scheduledAt: '',
    durationMin: 90,
    surgeonId: '',
    anesthetistId: '',
    preOpNotes: '',
    postOpNotes: '',
  });
  const [notesForm, setNotesForm] = useState({ preOpNotes: '', postOpNotes: '', complications: '' });

  const { data: items = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['surgeries'],
    queryFn: () => apiFetch('/surgery'),
  });
  const { data: theaters = [] } = useQuery<any[]>({
    queryKey: ['theaters'],
    queryFn: () => apiFetch('/surgery/theaters'),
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
      sortByNameAsc(
        employees.filter(
          (e: any) =>
            !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
            (/doctor|surgeon|cardiolog|neurolog|pediatr|orthop|anesthes|physician|consultant/i.test(String(e.designation ?? '')) ||
              String(e.licenseNumber ?? '').startsWith('BMDC-')),
        ),
        fmtDoctorName,
      ),
    [employees],
  );
  const sortedTheaters = useMemo(() => sortByNameAsc(theaters, (t: any) => t.name ?? ''), [theaters]);
  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()),
    [patients],
  );
  const sortedDoctorsOrEmployees = useMemo(
    () => sortByNameAsc(doctors.length > 0 ? doctors : employees, fmtDoctorName),
    [doctors, employees],
  );

  const timelineGroups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const s of [...items].sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())) {
      const key = String(s.scheduledAt).slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return Array.from(map.entries());
  }, [items]);

  const kpis = useMemo(
    () => ({
      total: items.length,
      scheduled: items.filter((s) => s.status === 'SCHEDULED').length,
      inProgress: items.filter((s) => s.status === 'IN_PROGRESS').length,
      completed: items.filter((s) => s.status === 'COMPLETED').length,
    }),
    [items],
  );

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        durationMin: Number(form.durationMin),
      };
      return editing
        ? apiFetch(`/surgery/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/surgery', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['surgeries'] });
      setOpen(false);
      setEditing(null);
      toast.success(editing ? 'Surgery updated' : 'Surgery scheduled');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save surgery'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/surgery/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['surgeries'] });
      toast.success(`OT status set to ${fmtEnum(vars.status)}`);
    },
  });

  const notesMut = useMutation({
    mutationFn: () =>
      apiFetch(`/surgery/${checklistTarget.id}`, { method: 'PATCH', body: JSON.stringify(notesForm) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['surgeries'] });
      setChecklistTarget(null);
      toast.success('Checklist notes saved');
    },
  });

  const openSchedule = () => {
    setEditing(null);
    setForm({ patientId: '', theaterId: '', procedureName: '', scheduledAt: '', durationMin: 90, surgeonId: '', anesthetistId: '', preOpNotes: '', postOpNotes: '' });
    setOpen(true);
  };

  const openEdit = (s: any) => {
    setEditing(s);
    setForm({
      patientId: s.patientId,
      theaterId: s.theaterId,
      procedureName: s.procedureName,
      scheduledAt: toLocalDateTimeInput(s.scheduledAt),
      durationMin: s.durationMin,
      surgeonId: s.surgeonId ?? '',
      anesthetistId: s.anesthetistId ?? '',
      preOpNotes: s.preOpNotes ?? '',
      postOpNotes: s.postOpNotes ?? '',
    });
    setOpen(true);
  };

  const tone = (s: string): 'emerald' | 'amber' | 'rose' | 'blue' =>
    s === 'COMPLETED' ? 'emerald' : s === 'CANCELLED' ? 'rose' : s === 'IN_PROGRESS' ? 'amber' : 'blue';

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'procedureName',
        label: 'Procedure & Theater',
        mobilePrimary: true,
        accessor: (s) => s.procedureName,
        sortable: true,
        filterType: 'text',
        minWidth: 220,
        render: (s) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{s.procedureName}</p>
            <p className="text-[11px] opacity-60">{s.theater?.name ?? s.theaterId}{s.theater?.specialty ? ` · ${s.theater.specialty}` : ''}</p>
          </div>
        ),
      },
      {
        id: 'theater',
        label: 'Theater',
        accessor: (s) => s.theater?.name ?? s.theaterId,
        filterType: 'select',
        filterOptions: sortedTheaters.map((t: any) => ({ value: t.name, label: t.name })),
        defaultHidden: true,
      },
      {
        id: 'patient',
        label: 'Patient',
        mobileSecondary: true,
        accessor: (s) => (s.patient ? `${s.patient.firstName} ${s.patient.lastName}` : 'Patient'),
        sortable: true,
        filterType: 'text',
        minWidth: 165,
        render: (s) => (
          <div>
            <p className="font-medium">{s.patient ? `${s.patient.firstName} ${s.patient.lastName}` : 'Patient'}</p>
            {s.patient?.phone && <p className="text-[11px] font-mono opacity-60">{s.patient.phone}</p>}
          </div>
        ),
      },
      {
        id: 'team',
        label: 'Surgical Team',
        accessor: (s) => `${fmtDoctorName(s.surgeon)} / ${fmtDoctorName(s.anesthetist)}`,
        minWidth: 205,
        render: (s) => (
          <div className="text-xs space-y-0.5">
            <p><span className="opacity-55">Surgeon:</span> <span className="font-medium">{fmtDoctorName(s.surgeon)}</span></p>
            <p><span className="opacity-55">Anesth:</span> {fmtDoctorName(s.anesthetist)}</p>
          </div>
        ),
      },
      {
        id: 'scheduledAt',
        label: 'Scheduled / Duration',
        accessor: (s) => s.scheduledAt,
        sortValue: (s) => new Date(s.scheduledAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        width: 165,
        render: (s) => (
          <div className="text-xs whitespace-nowrap">
            <p className="font-medium">{fmtDateTime(s.scheduledAt)}</p>
            <p className="opacity-60">{fmtPlural(s.durationMin ?? 0, 'min')}</p>
          </div>
        ),
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (s) => fmtEnum(s.status),
        sortable: true,
        filterType: 'select',
        filterOptions: ['Scheduled', 'In Progress', 'Completed', 'Cancelled'].map((v) => ({ value: v, label: v })),
        width: 125,
        render: (s) => <Badge tone={tone(s.status)}>{fmtEnum(s.status)}</Badge>,
      },
    ],
    [sortedTheaters],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'checklist',
        label: 'Checklist',
        icon: <ClipboardCheck className="h-3.5 w-3.5" />,
        onClick: (s) => {
          setChecklistTarget(s);
          setNotesForm({ preOpNotes: s.preOpNotes ?? '', postOpNotes: s.postOpNotes ?? '', complications: s.complications ?? '' });
        },
      },
      {
        id: 'edit',
        label: 'Edit',
        icon: <Edit2 className="h-3.5 w-3.5" />,
        hidden: (s) => s.status === 'COMPLETED' || s.status === 'CANCELLED',
        onClick: (s) => openEdit(s),
      },
      {
        id: 'cancel',
        label: 'Cancel',
        variant: 'danger',
        icon: <XCircle className="h-3.5 w-3.5" />,
        hidden: (s) => s.status === 'COMPLETED' || s.status === 'CANCELLED',
        confirmTitle: 'Cancel Surgery',
        confirmMessage: (s) => `Cancel scheduled procedure "${s.procedureName}"?`,
        confirmLabel: 'Cancel OT',
        onClick: (s) => statusMut.mutate({ id: s.id, status: 'CANCELLED' }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">
            Surgery &amp; Operating Theater
          </h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Specialty-matched OT scheduling, surgical teams, pre-op/post-op checklists, and timeline view.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 overflow-hidden bg-white dark:bg-[#1D2334] p-0.5">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                view === 'list' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setView('timeline')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                view === 'timeline' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Timeline
            </button>
          </div>
          <Button type="button" onClick={openSchedule}>
            <Plus className="h-4 w-4" />
            Schedule Surgery
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total OT Cases"
          value={kpis.total}
          icon={Scissors}
          tone="sky"
          loading={isLoading}
          sparkData={buildSeriesFromDates(items, (s: any) => s.scheduledAt, 7)}
          subtitle={`${new Set(items.map((s: any) => s.theater?.name).filter(Boolean)).size} theaters assigned`}
        />
        <KpiCard
          title="Scheduled"
          value={kpis.scheduled}
          icon={Clock}
          tone="lime"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.scheduled / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.scheduled / kpis.total) * 100) : 0}% upcoming`}
          subtitle="Pre-op checklist pending/done"
          trendIcon="activity"
        />
        <KpiCard
          title="In Theater Now"
          value={kpis.inProgress}
          icon={ClipboardCheck}
          tone="butter"
          loading={isLoading}
          subtitle={kpis.inProgress > 0 ? 'Active surgical procedure' : 'No active case right now'}
          badge={kpis.inProgress > 0 ? { tone: 'warning', label: 'Live OT' } : null}
          trendIcon="activity"
        />
        <KpiCard
          title="Completed Cases"
          value={kpis.completed}
          icon={CheckCircle2}
          tone="aqua"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.completed / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.completed / kpis.total) * 100) : 0}% finished`}
          subtitle="Post-op recovery logged"
          badge={{ tone: 'ok', label: 'Cleared' }}
        />
      </div>

      {view === 'list' ? (
        <MasterTable
          tableId="surgery"
          data={items}
          columns={columns}
          loading={isLoading}
          error={isError ? (error as any)?.message || 'Failed to load surgeries' : null}
          onRetry={() => refetch()}
          searchPlaceholder="Search procedure, patient, theater, surgeon..."
          searchFields={(s) =>
            `${s.procedureName} ${s.patient?.firstName ?? ''} ${s.patient?.lastName ?? ''} ${s.theater?.name ?? ''} ${fmtDoctorName(s.surgeon)} ${fmtDoctorName(s.anesthetist)} ${s.status}`
          }
          rowActions={rowActions}
          initialSort={[{ id: 'scheduledAt', dir: 'asc' }]}
          itemLabel={['case', 'cases']}
          exportFilename="evercare-surgeries"
          drawerTitle={(s) => s.procedureName}
          renderDrawer={(s, close) => (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <Badge tone={tone(s.status)}>{fmtEnum(s.status)}</Badge>
                <span className="font-mono opacity-65">{s.theater?.name}</span>
              </div>
              <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
                <div className="flex justify-between"><span className="opacity-60">Patient</span><span className="font-semibold">{s.patient ? `${s.patient.firstName} ${s.patient.lastName}` : '—'}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Lead Surgeon</span><span className="font-medium">{fmtDoctorName(s.surgeon)}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Anesthesiologist</span><span className="font-medium">{fmtDoctorName(s.anesthetist)}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Scheduled</span><span>{fmtDateTime(s.scheduledAt)} ({s.durationMin} min)</span></div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase opacity-60 mb-1">Update OT Status</label>
                <Select value={s.status} onChange={(e) => statusMut.mutate({ id: s.id, status: e.target.value })}>
                  {sortByNameAsc(['CANCELLED', 'COMPLETED', 'IN_PROGRESS', 'SCHEDULED'], fmtEnum).map((st) => (
                    <option key={st} value={st}>{fmtEnum(st)}</option>
                  ))}
                </Select>
              </div>
              {s.preOpNotes && (
                <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                  <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Pre-Op Notes</p>
                  <p>{s.preOpNotes}</p>
                </div>
              )}
              {s.postOpNotes && (
                <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                  <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Post-Op Notes</p>
                  <p>{s.postOpNotes}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                <Button
                  type="button"
                  onClick={() => {
                    close();
                    setChecklistTarget(s);
                    setNotesForm({ preOpNotes: s.preOpNotes ?? '', postOpNotes: s.postOpNotes ?? '', complications: s.complications ?? '' });
                  }}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" /> Checklist
                </Button>
                {s.status !== 'COMPLETED' && s.status !== 'CANCELLED' && (
                  <Button type="button" variant="secondary" onClick={() => { close(); openEdit(s); }}>
                    <Edit2 className="h-3.5 w-3.5" /> Edit
                  </Button>
                )}
              </div>
            </div>
          )}
        />
      ) : (
        <Card className="p-5 rounded-[20px]">
          {isLoading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-44 rounded-[16px]" />)}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {timelineGroups.map(([dateKey, rows]) => (
                <div key={dateKey} className="rounded-[18px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 overflow-hidden bg-[#F6F3EC]/55 dark:bg-[#141824]/55">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-white dark:bg-[#1D2334]">
                    <span className="text-sm font-semibold">{fmtDateOnly(`${dateKey}T12:00:00`)}</span>
                    <Badge tone="neutral">{fmtPlural(rows.length, 'case', 'cases')}</Badge>
                  </div>
                  <div className="p-3 space-y-2">
                    {rows.map((s: any) => (
                      <div key={s.id} className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-white dark:bg-[#1D2334] p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold opacity-65">
                            {new Date(s.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({s.durationMin}m)
                          </span>
                          <Badge tone={tone(s.status)}>{fmtEnum(s.status)}</Badge>
                        </div>
                        <p className="font-semibold">{s.procedureName}</p>
                        <p className="opacity-70">{s.theater?.name} · {s.patient ? `${s.patient.firstName} ${s.patient.lastName}` : ''}</p>
                        <p className="opacity-60">Surgeon: {fmtDoctorName(s.surgeon)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {open && (
        <QuickModal title={editing ? 'Edit / Reschedule Surgery' : 'Schedule Surgery'} onClose={() => setOpen(false)} size="lg">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Patient</label>
                <SearchableSelect
                  required
                  disabled={Boolean(editing)}
                  value={form.patientId}
                  onChange={(v) => setForm({ ...form, patientId: v })}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient..."
                  options={sortedPatients.map((p: any) => ({
                    value: p.id,
                    label: `${p.firstName} ${p.lastName}`,
                    sublabel: p.phone || p.gender || undefined,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Operating Theater</label>
                <Select required value={form.theaterId} onChange={(e) => setForm({ ...form, theaterId: e.target.value })}>
                  <option value="">Select theater...</option>
                  {sortedTheaters.map((t: any) => <option key={t.id} value={t.id}>{t.name} ({t.specialty})</option>)}
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Procedure Name</label>
              <Input required value={form.procedureName} onChange={(e) => setForm({ ...form, procedureName: e.target.value })} placeholder="e.g. Laparoscopic Cholecystectomy" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Lead Surgeon</label>
                <SearchableSelect
                  value={form.surgeonId}
                  onChange={(v) => setForm({ ...form, surgeonId: v })}
                  placeholder="Select surgeon..."
                  searchPlaceholder="Search surgeon..."
                  allowClear
                  options={sortedDoctorsOrEmployees.map((d: any) => ({
                    value: d.id,
                    label: fmtDoctorName(d),
                    sublabel: d.specialization || d.department?.name || undefined,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Anesthesiologist</label>
                <SearchableSelect
                  value={form.anesthetistId}
                  onChange={(v) => setForm({ ...form, anesthetistId: v })}
                  placeholder="Select anesthetist..."
                  searchPlaceholder="Search doctor..."
                  allowClear
                  options={sortedDoctorsOrEmployees.map((d: any) => ({
                    value: d.id,
                    label: fmtDoctorName(d),
                    sublabel: d.specialization || d.department?.name || undefined,
                  }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Date &amp; Time</label>
                <Input required type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Duration (min)</label>
                <Input required type="number" min={15} step={15} value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pre-Op Checklist Notes</label>
              <Input value={form.preOpNotes} onChange={(e) => setForm({ ...form, preOpNotes: e.target.value })} placeholder="NPO status, consent signed, blood crossmatch..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>{editing ? 'Save Changes' : 'Schedule'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {checklistTarget && (
        <QuickModal title={`Pre-Op / Post-Op Checklist — ${checklistTarget.procedureName}`} onClose={() => setChecklistTarget(null)} size="lg">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); notesMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium mb-1">Pre-Op Checklist &amp; Clearance</label>
              <textarea
                rows={3}
                value={notesForm.preOpNotes}
                onChange={(e) => setNotesForm({ ...notesForm, preOpNotes: e.target.value })}
                className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#141824] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#7FD1C3]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Post-Op Summary &amp; Recovery Notes</label>
              <textarea
                rows={3}
                value={notesForm.postOpNotes}
                onChange={(e) => setNotesForm({ ...notesForm, postOpNotes: e.target.value })}
                className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#141824] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#7FD1C3]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Complications (if any)</label>
              <Input value={notesForm.complications} onChange={(e) => setNotesForm({ ...notesForm, complications: e.target.value })} placeholder="None" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setChecklistTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={notesMut.isPending}>Save Checklist</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
