import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Download,
  Edit2,
  List,
  Plus,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  appointmentStatusTone,
  fmtCurrency,
  fmtDateOnly,
  fmtDateTime,
  fmtDoctorName,
  fmtEnum,
  fmtPlural,
  getDoctorVisitFee,
  sortByNameAsc,
} from '../../lib/utils';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { Avatar } from '../../components/ui/Avatar';

const STATUS_OPTIONS = [
  'SCHEDULED',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
];

const NEXT_STATUS: Record<string, string[]> = {
  SCHEDULED: ['CONFIRMED', 'CHECKED_IN', 'NO_SHOW', 'CANCELLED'],
  CONFIRMED: ['CHECKED_IN', 'NO_SHOW', 'CANCELLED'],
  CHECKED_IN: ['IN_PROGRESS', 'NO_SHOW', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
};

const CLINICAL_DOCTOR_RE =
  /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i;

function toLocalDateTimeInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AppointmentsPage() {
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const preDoctorId = searchParams.get('doctorId') || '';
  const preNew = searchParams.get('new') === '1';

  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [calSearch, setCalSearch] = useState('');
  const [calStatus, setCalStatus] = useState('');
  const [calDoctor, setCalDoctor] = useState(preDoctorId);
  const [calDate, setCalDate] = useState('');

  const [open, setOpen] = useState(Boolean(preDoctorId || preNew));
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditing(null);
      setOpen(true);
    }
  }, [searchParams]);

  const [editing, setEditing] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({
    patientId: '',
    doctorId: preDoctorId,
    scheduledAt: '',
    durationMin: '30',
    reason: '',
    visitType: 'OPD',
  });
  const [conflict, setConflict] = useState<{
    doctorOverlap: {
      id: string;
      patientName: string;
      patientCode: string;
      doctorName: string;
      scheduledAt: string;
      durationMin: number;
    } | null;
    samePatientSameDay: {
      id: string;
      patientName: string;
      patientCode: string;
      doctorName: string;
      scheduledAt: string;
    } | null;
  }>({ doctorOverlap: null, samePatientSameDay: null });

  const { data: items = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['appointments'],
    queryFn: () => apiFetch('/appointments'),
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

  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`),
    [patients],
  );

  const doctors = useMemo(() => {
    const matched = employees.filter((e: any) => {
      const deptName = String(e.department?.name ?? '');
      if (/administration|hr|human resource|finance|billing|it\b/i.test(deptName)) return false;
      return (
        CLINICAL_DOCTOR_RE.test(String(e.designation ?? '')) ||
        CLINICAL_DOCTOR_RE.test(String(e.specialization ?? '')) ||
        /^dr\.?\s/i.test(String(e.firstName ?? ''))
      );
    });
    const list = matched.length > 0 ? matched : employees;
    return sortByNameAsc(list, (d: any) => fmtDoctorName(d));
  }, [employees]);

  const selectedDoctor = useMemo(
    () => doctors.find((d: any) => d.id === form.doctorId) ?? null,
    [doctors, form.doctorId],
  );
  const activeVisitFee = useMemo(
    () => getDoctorVisitFee(selectedDoctor, form.visitType),
    [selectedDoctor, form.visitType],
  );

  const sortedStatusOptions = useMemo(
    () => sortByNameAsc([...STATUS_OPTIONS], (s) => fmtEnum(s)),
    [],
  );

  const calendarItems = useMemo(() => {
    const q = calSearch.trim().toLowerCase();
    return items.filter((a: any) => {
      if (calStatus && a.status !== calStatus) return false;
      if (calDoctor && a.doctorId !== calDoctor) return false;
      if (calDate && String(a.scheduledAt).slice(0, 10) !== calDate) return false;
      if (!q) return true;
      const pName = a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : '';
      const dName = a.doctor ? fmtDoctorName(a.doctor) : '';
      return `${pName} ${dName} ${a.patient?.patientCode ?? ''} ${a.reason ?? ''} ${a.queueNumber ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, calSearch, calStatus, calDoctor, calDate]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    const sorted = [...calendarItems].sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
    );
    for (const a of sorted) {
      const key = String(a.scheduledAt).slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    }
    return Array.from(map.entries());
  }, [calendarItems]);

  const kpis = useMemo(() => {
    const active = items.filter((a) => ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(a.status)).length;
    const completed = items.filter((a) => a.status === 'COMPLETED').length;
    const cancelled = items.filter((a) => ['CANCELLED', 'NO_SHOW'].includes(a.status)).length;
    return { total: items.length, active, completed, cancelled };
  }, [items]);

  useEffect(() => {
    if (!open || !form.doctorId || !form.scheduledAt) {
      setConflict({ doctorOverlap: null, samePatientSameDay: null });
      return;
    }
    const parsed = new Date(form.scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      setConflict({ doctorOverlap: null, samePatientSameDay: null });
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          doctorId: form.doctorId,
          scheduledAt: parsed.toISOString(),
          durationMin: String(Number(form.durationMin || 30)),
        });
        if (form.patientId) qs.set('patientId', form.patientId);
        if (editing?.id) qs.set('excludeId', editing.id);
        const res = await apiFetch<any>(`/appointments/check-conflict?${qs.toString()}`);
        setConflict({
          doctorOverlap: res?.doctorOverlap ?? null,
          samePatientSameDay: res?.samePatientSameDay ?? null,
        });
      } catch {
        setConflict({ doctorOverlap: null, samePatientSameDay: null });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [open, form.doctorId, form.patientId, form.scheduledAt, form.durationMin, editing?.id]);

  const openBook = () => {
    setEditing(null);
    setErr('');
    setConflict({ doctorOverlap: null, samePatientSameDay: null });
    setForm({
      patientId: '',
      doctorId: preDoctorId || '',
      scheduledAt: '',
      durationMin: '30',
      reason: '',
      visitType: 'OPD',
    });
    setOpen(true);
  };

  const openEdit = (a: any) => {
    setEditing(a);
    setErr('');
    setConflict({ doctorOverlap: null, samePatientSameDay: null });
    setForm({
      patientId: a.patientId,
      doctorId: a.doctorId,
      scheduledAt: toLocalDateTimeInput(a.scheduledAt),
      durationMin: String(a.durationMin ?? 30),
      reason: a.reason ?? '',
      visitType: a.visitType ?? 'OPD',
    });
    setOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      if (editing) {
        return apiFetch<any>(`/appointments/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            doctorId: form.doctorId,
            scheduledAt: new Date(form.scheduledAt).toISOString(),
            durationMin: Number(form.durationMin || 30),
            visitType: form.visitType,
            reason: form.reason.trim() || null,
          }),
        });
      }
      return apiFetch<any>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patientId: form.patientId,
          doctorId: form.doctorId,
          scheduledAt: new Date(form.scheduledAt).toISOString(),
          durationMin: Number(form.durationMin || 30),
          visitType: form.visitType,
          ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
        }),
      });
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setOpen(false);
      setEditing(null);
      setErr('');
      setConflict({ doctorOverlap: null, samePatientSameDay: null });
      toast.success(editing ? 'Appointment rescheduled' : 'Appointment booked');
      if (data?.warning) {
        toast.warning(data.warning);
      }
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save appointment'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      toast.success(`Status updated to ${fmtEnum(vars.status)}`);
    },
    onError: (e: any) => toast.error(e?.message || 'Status transition failed'),
  });

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'queueNumber',
        label: 'Token',
        accessor: (a) => a.queueNumber ?? '—',
        sortValue: (a) => Number(a.queueNumber ?? 0),
        sortable: true,
        width: 90,
        render: (a) => <span className="font-mono text-xs font-semibold">#{a.queueNumber ?? '—'}</span>,
      },
      {
        id: 'patient',
        label: 'Patient',
        mobilePrimary: true,
        accessor: (a) => (a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'),
        sortable: true,
        filterType: 'text',
        minWidth: 200,
        render: (a) => {
          const name = a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient';
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar src={a.patient?.photoUrl} name={name} size="xs" />
              <div className="min-w-0">
                <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate">{name}</p>
                {a.patient?.patientCode && (
                  <p className="text-[11px] font-mono text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                    {a.patient.patientCode}
                  </p>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: 'doctor',
        label: 'Doctor',
        mobileSecondary: true,
        accessor: (a) => (a.doctor ? fmtDoctorName(a.doctor) : 'Doctor'),
        sortable: true,
        filterType: 'select',
        filterOptions: doctors.map((d: any) => ({ value: fmtDoctorName(d), label: fmtDoctorName(d) })),
        minWidth: 210,
        render: (a) => {
          const name = a.doctor ? fmtDoctorName(a.doctor) : 'Doctor';
          return (
            <div className="flex items-center gap-2">
              <Avatar src={a.doctor?.avatarUrl} name={name} size="xs" />
              <div className="min-w-0">
                <p className="font-medium text-[#232A3F] dark:text-[#EEF0F6] truncate">{name}</p>
                <p className="text-[11px] text-[#232A3F]/55 dark:text-[#EEF0F6]/55 truncate">
                  {a.doctor?.specialization || a.doctor?.department?.name || 'Consultation'}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        id: 'visitType',
        label: 'Visit Type',
        accessor: (a) => fmtEnum(a.visitType ?? 'OPD'),
        sortable: true,
        filterType: 'select',
        filterOptions: ['OPD', 'FOLLOW_UP', 'EMERGENCY', 'PROCEDURE', 'TELEHEALTH'].map((v) => ({
          value: fmtEnum(v),
          label: fmtEnum(v),
        })),
        width: 120,
      },
      {
        id: 'visitFee',
        label: 'Visit Fee',
        accessor: (a) => getDoctorVisitFee(a.doctor, a.visitType),
        sortValue: (a) => getDoctorVisitFee(a.doctor, a.visitType),
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 120,
        render: (a) => {
          const fee = getDoctorVisitFee(a.doctor, a.visitType);
          return fee > 0 ? (
            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
              {fmtCurrency(fee, 0)}
            </span>
          ) : (
            <span className="text-[#232A3F]/40 dark:text-[#EEF0F6]/40">—</span>
          );
        },
      },
      {
        id: 'scheduledAt',
        label: 'Scheduled',
        accessor: (a) => a.scheduledAt,
        sortValue: (a) => new Date(a.scheduledAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        minWidth: 165,
        render: (a) => (
          <div>
            <p className="text-xs font-medium whitespace-nowrap">{fmtDateTime(a.scheduledAt)}</p>
            <p className="text-[11px] text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
              {fmtPlural(a.durationMin ?? 30, 'min', 'mins')}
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
        filterOptions: sortedStatusOptions.map((st) => ({ value: fmtEnum(st), label: fmtEnum(st) })),
        width: 135,
        render: (a) => <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>,
      },
      {
        id: 'reason',
        label: 'Reason',
        accessor: (a) => a.reason ?? '—',
        defaultHidden: true,
        filterType: 'text',
        minWidth: 180,
      },
    ],
    [doctors, sortedStatusOptions],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'reschedule',
        label: 'Reschedule',
        icon: <Edit2 className="h-3.5 w-3.5" />,
        hidden: (a) => ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status),
        onClick: (a) => openEdit(a),
      },
      {
        id: 'confirm',
        label: 'Confirm',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        hidden: (a) => !(NEXT_STATUS[a.status] ?? []).includes('CONFIRMED'),
        onClick: (a) => statusMut.mutate({ id: a.id, status: 'CONFIRMED' }),
      },
      {
        id: 'checkin',
        label: 'Check In',
        icon: <Clock className="h-3.5 w-3.5" />,
        hidden: (a) => !(NEXT_STATUS[a.status] ?? []).includes('CHECKED_IN'),
        onClick: (a) => statusMut.mutate({ id: a.id, status: 'CHECKED_IN' }),
      },
      {
        id: 'start',
        label: 'Start Visit',
        icon: <Stethoscope className="h-3.5 w-3.5" />,
        hidden: (a) => !(NEXT_STATUS[a.status] ?? []).includes('IN_PROGRESS'),
        onClick: (a) => statusMut.mutate({ id: a.id, status: 'IN_PROGRESS' }),
      },
      {
        id: 'complete',
        label: 'Complete',
        variant: 'primary',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        hidden: (a) => !(NEXT_STATUS[a.status] ?? []).includes('COMPLETED'),
        onClick: (a) => statusMut.mutate({ id: a.id, status: 'COMPLETED' }),
      },
      {
        id: 'noshow',
        label: 'No Show',
        variant: 'danger',
        hidden: (a) => !(NEXT_STATUS[a.status] ?? []).includes('NO_SHOW'),
        onClick: (a) => statusMut.mutate({ id: a.id, status: 'NO_SHOW' }),
      },
      {
        id: 'cancel',
        label: 'Cancel',
        variant: 'danger',
        icon: <XCircle className="h-3.5 w-3.5" />,
        hidden: (a) => !(NEXT_STATUS[a.status] ?? []).includes('CANCELLED'),
        confirmTitle: 'Cancel Appointment',
        confirmMessage: (a) =>
          `Cancel appointment #${a.queueNumber ?? '—'} for ${a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'this patient'}?`,
        confirmLabel: 'Cancel Visit',
        onClick: (a) => statusMut.mutate({ id: a.id, status: 'CANCELLED' }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const viewSwitcher = (
    <div className="inline-flex rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 overflow-hidden bg-white dark:bg-[#1D2334] p-0.5">
      <button
        type="button"
        onClick={() => setView('list')}
        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
          view === 'list'
            ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]'
            : 'text-[#232A3F]/70 dark:text-[#EEF0F6]/70 hover:bg-[#F6F3EC] dark:hover:bg-[#141824]'
        }`}
      >
        <List className="h-3.5 w-3.5" />
        List
      </button>
      <button
        type="button"
        onClick={() => setView('calendar')}
        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
          view === 'calendar'
            ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]'
            : 'text-[#232A3F]/70 dark:text-[#EEF0F6]/70 hover:bg-[#F6F3EC] dark:hover:bg-[#141824]'
        }`}
      >
        <CalendarIcon className="h-3.5 w-3.5" />
        Calendar
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Appointments</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Schedule OPD visits, switch list and calendar views, reschedule slots, and manage queue transitions.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {viewSwitcher}
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadAuthFile('/api/appointments/export/csv', 'appointments-export.csv')}
          >
            <Download className="h-4 w-4" />
            Server CSV
          </Button>
          <Button type="button" onClick={openBook}>
            <Plus className="h-4 w-4" />
            Book Appointment
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Appointments"
          value={kpis.total}
          icon={CalendarIcon}
          tone="sky"
          loading={isLoading}
          sparkData={buildSeriesFromDates(items, (a: any) => a.scheduledAt, 7)}
          subtitle={`${fmtPlural(items.filter((a: any) => a.visitType === 'FOLLOW_UP').length, 'follow-up')} · ${items.filter((a: any) => a.visitType !== 'FOLLOW_UP').length} OPD`}
        />
        <KpiCard
          title="Active Queue"
          value={kpis.active}
          icon={Clock}
          tone="butter"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.active / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.active / kpis.total) * 100) : 0}% of total`}
          subtitle={`${items.filter((a: any) => a.status === 'CHECKED_IN' || a.status === 'IN_PROGRESS').length} checked-in or in consult`}
          badge={kpis.active > 0 ? { tone: 'warning', label: 'In Progress' } : { tone: 'ok', label: 'All Clear' }}
          trendIcon="activity"
        />
        <KpiCard
          title="Completed Visits"
          value={kpis.completed}
          icon={CheckCircle2}
          tone="aqua"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.completed / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.completed / kpis.total) * 100) : 0}% completion rate`}
          subtitle={`${kpis.completed} of ${kpis.total} visits closed`}
          badge={{ tone: 'ok', label: 'Finished' }}
        />
        <KpiCard
          title="Cancelled / No-Show"
          value={kpis.cancelled}
          icon={XCircle}
          tone="lime"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.cancelled / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.cancelled / kpis.total) * 100) : 0}% attrition`}
          subtitle={`${items.filter((a: any) => a.status === 'NO_SHOW').length} no-show · ${items.filter((a: any) => a.status === 'CANCELLED').length} cancelled`}
          badge={kpis.cancelled > 0 && kpis.total > 0 && kpis.cancelled / kpis.total >= 0.2 ? { tone: 'warning', label: 'High Rate' } : null}
          trendIcon="down"
        />
      </div>

      {view === 'list' ? (
        <MasterTable
          tableId="appointments"
          data={items}
          columns={columns}
          loading={isLoading}
          error={isError ? (error as any)?.message || 'Failed to load appointments' : null}
          onRetry={() => refetch()}
          searchPlaceholder="Search patient, doctor, token, code, or reason..."
          searchFields={(a) =>
            `${a.queueNumber ?? ''} ${a.patient?.firstName ?? ''} ${a.patient?.lastName ?? ''} ${a.patient?.patientCode ?? ''} ${a.doctor ? fmtDoctorName(a.doctor) : ''} ${a.reason ?? ''} ${a.visitType ?? ''} ${a.status ?? ''}`
          }
          rowActions={rowActions}
          pageSizeOptions={[15, 25, 50, 100]}
          defaultPageSize={15}
          initialSort={[{ id: 'scheduledAt', dir: 'desc' }]}
          itemLabel={['appointment', 'appointments']}
          exportFilename="evercare-appointments"
          emptyTitle="No appointments found"
          emptyDescription="Book a new appointment or adjust your active filters."
          drawerTitle={(a) => `Appointment #${a.queueNumber ?? '—'}`}
          renderDrawer={(a, close) => {
            const fee = getDoctorVisitFee(a.doctor, a.visitType);
            const transitions = NEXT_STATUS[a.status] ?? [];
            return (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>
                  <span className="font-mono text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                    Token #{a.queueNumber ?? '—'}
                  </span>
                </div>

                <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-3 text-sm">
                  <div className="flex items-center gap-3">
                    <Avatar
                      src={a.patient?.photoUrl}
                      name={a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
                      size="md"
                    />
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-[#232A3F]/55 dark:text-[#EEF0F6]/55">Patient</p>
                      <p className="font-semibold">
                        {a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
                      </p>
                      <p className="text-xs font-mono opacity-65">{a.patient?.patientCode || a.patient?.phone || '—'}</p>
                    </div>
                  </div>
                  <div className="h-px bg-[#232A3F]/10 dark:bg-[#EEF0F6]/10" />
                  <div className="flex items-center gap-3">
                    <Avatar
                      src={a.doctor?.avatarUrl}
                      name={a.doctor ? fmtDoctorName(a.doctor) : 'Doctor'}
                      size="md"
                    />
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-[#232A3F]/55 dark:text-[#EEF0F6]/55">Doctor</p>
                      <p className="font-semibold">{a.doctor ? fmtDoctorName(a.doctor) : 'Doctor'}</p>
                      <p className="text-xs opacity-65">{a.doctor?.specialization || a.doctor?.designation || '—'}</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                    <p className="text-[11px] uppercase text-[#232A3F]/55 dark:text-[#EEF0F6]/55">Scheduled</p>
                    <p className="font-medium mt-0.5 text-xs">{fmtDateTime(a.scheduledAt)}</p>
                  </div>
                  <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                    <p className="text-[11px] uppercase text-[#232A3F]/55 dark:text-[#EEF0F6]/55">Duration</p>
                    <p className="font-medium mt-0.5 text-xs">{fmtPlural(a.durationMin ?? 30, 'minute', 'minutes')}</p>
                  </div>
                  <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                    <p className="text-[11px] uppercase text-[#232A3F]/55 dark:text-[#EEF0F6]/55">Visit Type</p>
                    <p className="font-medium mt-0.5 text-xs">{fmtEnum(a.visitType ?? 'OPD')}</p>
                  </div>
                  <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                    <p className="text-[11px] uppercase text-[#232A3F]/55 dark:text-[#EEF0F6]/55">Visit Fee</p>
                    <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 text-xs">
                      {fee > 0 ? fmtCurrency(fee, 0) : '—'}
                    </p>
                  </div>
                </div>

                {a.reason && (
                  <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 text-sm">
                    <p className="text-[11px] uppercase text-[#232A3F]/55 dark:text-[#EEF0F6]/55 mb-1">Reason for Visit</p>
                    <p className="text-xs leading-relaxed">{a.reason}</p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                  {!['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status) && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        close();
                        openEdit(a);
                      }}
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Reschedule
                    </Button>
                  )}
                  {transitions.map((st) => (
                    <Button
                      key={st}
                      type="button"
                      variant={st === 'CANCELLED' || st === 'NO_SHOW' ? 'danger' : st === 'COMPLETED' ? 'primary' : 'secondary'}
                      onClick={() => {
                        statusMut.mutate({ id: a.id, status: st });
                        close();
                      }}
                    >
                      {fmtEnum(st)}
                    </Button>
                  ))}
                </div>
              </div>
            );
          }}
        />
      ) : (
        <Card className="p-5 space-y-4 rounded-[20px]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-center">
            <Input
              value={calSearch}
              onChange={(e) => setCalSearch(e.target.value)}
              placeholder="Filter calendar by patient or doctor..."
            />
            <Input
              type="date"
              value={calDate}
              onChange={(e) => setCalDate(e.target.value)}
              aria-label="Filter by date"
            />
            <Select value={calStatus} onChange={(e) => setCalStatus(e.target.value)}>
              <option value="">All Statuses</option>
              {sortedStatusOptions.map((st) => (
                <option key={st} value={st}>
                  {fmtEnum(st)}
                </option>
              ))}
            </Select>
            <div className="flex items-center gap-2">
              <Select value={calDoctor} onChange={(e) => setCalDoctor(e.target.value)}>
                <option value="">All Doctors</option>
                {doctors.map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {fmtDoctorName(d)}
                  </option>
                ))}
              </Select>
              {(calSearch || calStatus || calDoctor || calDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setCalSearch('');
                    setCalStatus('');
                    setCalDoctor('');
                    setCalDate('');
                  }}
                  className="text-xs font-semibold text-teal-700 dark:text-[#7FD1C3] hover:underline whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {isLoading ? (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-48 rounded-[16px]" />
              ))}
            </div>
          ) : groupedByDate.length === 0 ? (
            <p className="text-sm text-[#232A3F]/50 dark:text-[#EEF0F6]/50 py-10 text-center">
              No appointments match your current calendar filters.
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {groupedByDate.map(([dateKey, dayItems]) => (
                <div
                  key={dateKey}
                  className="rounded-[18px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 overflow-hidden bg-[#F6F3EC]/55 dark:bg-[#141824]/55"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-white dark:bg-[#1D2334]">
                    <span className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                      {fmtDateOnly(`${dateKey}T12:00:00`)}
                    </span>
                    <Badge tone="neutral">{fmtPlural(dayItems.length, 'visit', 'visits')}</Badge>
                  </div>
                  <div className="p-3 space-y-2 max-h-80 overflow-y-auto">
                    {dayItems.map((a: any) => (
                      <div
                        key={a.id}
                        className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-white dark:bg-[#1D2334] p-3 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold opacity-65">
                            {new Date(a.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Token #{a.queueNumber ?? '—'}
                          </span>
                          <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <Avatar
                            src={a.patient?.photoUrl}
                            name={a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
                            size="xs"
                          />
                          <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate">
                            {a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : a.patientId}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 opacity-75">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <Avatar
                              src={a.doctor?.avatarUrl}
                              name={a.doctor ? fmtDoctorName(a.doctor) : 'Doctor'}
                              size="xs"
                            />
                            <span className="truncate">{a.doctor ? fmtDoctorName(a.doctor) : a.doctorId}</span>
                          </span>
                          {!['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status) && (
                            <button
                              type="button"
                              onClick={() => openEdit(a)}
                              className="text-teal-700 dark:text-[#7FD1C3] hover:underline font-semibold"
                            >
                              Reschedule
                            </button>
                          )}
                        </div>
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
        <QuickModal
          title={editing ? 'Edit / Reschedule Appointment' : 'Book Appointment'}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            {err && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            )}
            {!err && conflict.doctorOverlap && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Double-booking conflict:</strong> {conflict.doctorOverlap.doctorName} already has an
                  appointment with <strong>{conflict.doctorOverlap.patientName}</strong> (
                  {conflict.doctorOverlap.patientCode}) at {fmtDateTime(conflict.doctorOverlap.scheduledAt)} (
                  {conflict.doctorOverlap.durationMin} min). Choose a different time slot.
                </span>
              </div>
            )}
            {conflict.samePatientSameDay && !conflict.doctorOverlap && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Same-day visit notice:</strong> {conflict.samePatientSameDay.patientName} already has an
                  appointment with {conflict.samePatientSameDay.doctorName} at{' '}
                  {fmtDateTime(conflict.samePatientSameDay.scheduledAt)}.
                </span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                Patient *
              </label>
              <SearchableSelect
                required
                disabled={Boolean(editing)}
                value={form.patientId}
                onChange={(val) => setForm({ ...form, patientId: val })}
                placeholder="Select patient..."
                searchPlaceholder="Search patient by name or phone..."
                options={sortedPatients.map((p: any) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`,
                  sublabel: p.phone || undefined,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                Doctor *
              </label>
              <SearchableSelect
                required
                value={form.doctorId}
                onChange={(val) => setForm({ ...form, doctorId: val })}
                placeholder="Select doctor..."
                searchPlaceholder="Search doctor or specialty..."
                options={doctors.map((d: any) => ({
                  value: d.id,
                  label: fmtDoctorName(d),
                  sublabel: `${d.specialization ?? d.designation ?? ''}${Number(d.consultationFee ?? 0) > 0 ? ` · ${fmtCurrency(getDoctorVisitFee(d, form.visitType), 0)}` : ''}`,
                }))}
              />
            </div>
            {selectedDoctor && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 dark:border-teal-800/60 bg-[#CDEFE8]/60 dark:bg-teal-950/30 px-3 py-2 text-xs">
                <div>
                  <span className="opacity-75">Visit Fee ({fmtEnum(form.visitType)}): </span>
                  <strong className="text-[#232A3F] dark:text-[#7FD1C3] tabular-nums">
                    {fmtCurrency(activeVisitFee, 0)}
                  </strong>
                </div>
                {Number(selectedDoctor.followUpFee ?? 0) > 0 && (
                  <span className="text-[11px] opacity-70 tabular-nums">
                    Initial: {fmtCurrency(Number(selectedDoctor.consultationFee ?? 0), 0)} · Follow-Up:{' '}
                    {fmtCurrency(Number(selectedDoctor.followUpFee ?? 0), 0)}
                  </span>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                  Date &amp; Time
                </label>
                <Input
                  required
                  type="datetime-local"
                  value={form.scheduledAt}
                  onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                  Duration
                </label>
                <Select value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })}>
                  <option value="15">15 min</option>
                  <option value="20">20 min</option>
                  <option value="30">30 min</option>
                  <option value="45">45 min</option>
                  <option value="60">60 min</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                  Visit Type
                </label>
                <Select value={form.visitType} onChange={(e) => setForm({ ...form, visitType: e.target.value })}>
                  <option value="EMERGENCY">Emergency</option>
                  <option value="FOLLOW_UP">Follow Up</option>
                  <option value="OPD">OPD</option>
                  <option value="PROCEDURE">Procedure</option>
                  <option value="TELEHEALTH">Telehealth</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                Reason (optional)
              </label>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Follow-up, chest pain, routine check..."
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
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Book'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
