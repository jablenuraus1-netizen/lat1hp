import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  Mail,
  Phone,
  Plus,
  Stethoscope,
  UserX,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { DOCTOR_DESIGNATIONS, DOCTOR_SPECIALTIES } from '../../lib/options';
import { Badge, Button, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';

const DOCTOR_RE =
  /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i;
const NON_CLINICAL_DEPT_RE = /administration|human resource|\bhr\b|finance|billing|accounting|\bit\b/i;

export function DoctorsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [onlyDoctors, setOnlyDoctors] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [removeTarget, setRemoveTarget] = useState<any | null>(null);
  const [err, setErr] = useState('');

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    departmentId: '',
    designation: 'Consultant Doctor',
    specialization: 'Internal Medicine',
    licenseNumber: '',
    baseSalary: 120000,
    consultationFee: 1200,
    followUpFee: 600,
    status: 'ACTIVE',
    avatarUrl: '',
  });

  const { data: empRes, isLoading, isError, error, refetch } = useQuery<any>({
    queryKey: ['doctors-list'],
    queryFn: () => apiFetch('/employees?limit=100'),
  });
  const { data: departments = [] } = useQuery<any[]>({
    queryKey: ['departments-list'],
    queryFn: async () => {
      const r = await apiFetch<any>('/departments');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const sortedDepartments = useMemo(
    () => sortByNameAsc(departments, (d: any) => d.name ?? ''),
    [departments],
  );

  const clinicalDepartments = useMemo(
    () => sortedDepartments.filter((d: any) => !NON_CLINICAL_DEPT_RE.test(String(d.name ?? ''))),
    [sortedDepartments],
  );

  const specialtyOptions = useMemo(() => {
    const base = new Set<string>(DOCTOR_SPECIALTIES);
    if (form.specialization) base.add(form.specialization);
    return sortByNameAsc(Array.from(base));
  }, [form.specialization]);

  const designationOptions = useMemo(() => {
    const base = new Set<string>(DOCTOR_DESIGNATIONS);
    if (form.designation) base.add(form.designation);
    return sortByNameAsc(Array.from(base));
  }, [form.designation]);

  const allStaff: any[] = useMemo(
    () => (Array.isArray(empRes) ? empRes : empRes?.items ?? []),
    [empRes],
  );

  const doctors = useMemo(() => {
    const matched = allStaff.filter((e) => {
      const deptName = String(e.department?.name ?? '');
      if (NON_CLINICAL_DEPT_RE.test(deptName)) return false;
      const spec = String(e.specialization ?? '');
      const desig = String(e.designation ?? '');
      if (/specialist staff/i.test(spec) || /specialist staff/i.test(desig)) {
        return /^dr\.?\s/i.test(String(e.firstName ?? ''));
      }
      return DOCTOR_RE.test(desig) || DOCTOR_RE.test(spec) || /^dr\.?\s/i.test(String(e.firstName ?? ''));
    });
    return onlyDoctors ? matched : allStaff;
  }, [allStaff, onlyDoctors]);

  const activeCount = doctors.filter((d) => d.status === 'ACTIVE').length;
  const specCount = new Set(doctors.map((d) => d.specialization || d.designation).filter(Boolean)).size;

  const openAdd = () => {
    setEditing(null);
    setErr('');
    setForm({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      departmentId: clinicalDepartments[0]?.id ?? departments[0]?.id ?? '',
      designation: 'Consultant Doctor',
      specialization: 'Internal Medicine',
      licenseNumber: '',
      baseSalary: 120000,
      consultationFee: 1200,
      followUpFee: 600,
      status: 'ACTIVE',
      avatarUrl: '',
    });
    setModalOpen(true);
  };

  const openEdit = (d: any) => {
    setEditing(d);
    setErr('');
    setForm({
      firstName: d.firstName ?? '',
      lastName: d.lastName ?? '',
      email: d.email ?? '',
      phone: d.phone ?? '',
      departmentId: d.departmentId ?? '',
      designation: d.designation ?? 'Consultant Doctor',
      specialization: d.specialization ?? 'Internal Medicine',
      licenseNumber: d.licenseNumber ?? '',
      baseSalary: Number(d.baseSalary ?? 0),
      consultationFee: Number(d.consultationFee ?? 0),
      followUpFee: Number(d.followUpFee ?? 0),
      status: d.status ?? 'ACTIVE',
      avatarUrl: d.avatarUrl ?? '',
    });
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        departmentId: form.departmentId || undefined,
        designation: form.designation.trim(),
        specialization: form.specialization.trim() || undefined,
        licenseNumber: form.licenseNumber.trim() || undefined,
        baseSalary: Number(form.baseSalary),
        consultationFee: Number(form.consultationFee || 0),
        followUpFee: Number(form.followUpFee || 0),
        status: form.status,
        avatarUrl: form.avatarUrl.trim() || null,
      };
      if (editing) {
        return apiFetch(`/employees/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/employees', {
        method: 'POST',
        body: JSON.stringify({ ...payload, joiningDate: new Date().toISOString() }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doctors-list'] });
      qc.invalidateQueries({ queryKey: ['employees-min'] });
      setModalOpen(false);
      toast.success(editing ? 'Doctor updated' : 'Doctor added');
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save doctor'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/employees/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: 'Deactivated from Doctor Management' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doctors-list'] });
      qc.invalidateQueries({ queryKey: ['employees-min'] });
      setRemoveTarget(null);
      toast.success('Doctor deactivated');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to deactivate doctor'),
  });

  const statusTone = (s: string): 'emerald' | 'amber' | 'rose' | 'neutral' =>
    s === 'ACTIVE' ? 'emerald' : s === 'ON_LEAVE' ? 'amber' : s === 'TERMINATED' ? 'rose' : 'neutral';

  const deptFilterOptions = useMemo(
    () =>
      Array.from(new Set(doctors.map((d) => d.department?.name).filter(Boolean)))
        .sort()
        .map((n) => ({ value: String(n), label: String(n) })),
    [doctors],
  );

  const specFilterOptions = useMemo(
    () =>
      Array.from(new Set(doctors.map((d) => d.specialization || d.designation).filter(Boolean)))
        .sort()
        .map((n) => ({ value: String(n), label: String(n) })),
    [doctors],
  );

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'name',
        label: 'Doctor & License',
        mobilePrimary: true,
        accessor: (d) => fmtDoctorName(d),
        sortable: true,
        filterType: 'text',
        minWidth: 230,
        render: (d) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar src={d.avatarUrl} name={fmtDoctorName(d)} size="sm" />
            <div className="min-w-0">
              <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate">{fmtDoctorName(d)}</p>
              <p className="text-[11px] font-mono text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                {d.licenseNumber ? `Lic: ${d.licenseNumber}` : 'License pending'}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'specialty',
        label: 'Specialty',
        mobileSecondary: true,
        accessor: (d) => d.specialization || d.designation || '—',
        sortable: true,
        filterType: 'select',
        filterOptions: specFilterOptions,
        minWidth: 190,
        render: (d) => {
          const qualifications = (d.credentials ?? []).map((c: any) => c.name || c.title).filter(Boolean);
          return (
            <div>
              <p className="font-medium text-xs">{d.specialization || d.designation || '—'}</p>
              <p className="text-[11px] opacity-60">{d.designation}</p>
              {qualifications.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {qualifications.slice(0, 2).map((q: string) => (
                    <span
                      key={q}
                      className="inline-flex items-center gap-1 rounded-full bg-[#F6F3EC] dark:bg-[#141824] px-2 py-0.5 text-[10px]"
                    >
                      <Award className="h-2.5 w-2.5 text-teal-600" />
                      {q}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'department',
        label: 'Department',
        accessor: (d) => d.department?.name ?? '—',
        sortable: true,
        filterType: 'select',
        filterOptions: deptFilterOptions,
        minWidth: 145,
      },
      {
        id: 'contact',
        label: 'Contact',
        accessor: (d) => [d.phone, d.email].filter(Boolean).join(' · ') || '—',
        minWidth: 200,
        render: (d) => (
          <div className="text-xs space-y-0.5">
            {d.email && (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <Mail className="h-3 w-3 opacity-50 shrink-0" />
                <span>{d.email}</span>
              </div>
            )}
            {d.phone && (
              <div className="flex items-center gap-1.5 whitespace-nowrap font-mono">
                <Phone className="h-3 w-3 opacity-50 shrink-0" />
                <span>{d.phone}</span>
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'shift',
        label: 'Availability',
        accessor: (d) => {
          const shift = d.shifts?.[0];
          return shift ? `${fmtEnum(shift.shiftType)} (${shift.startTime}–${shift.endTime})` : 'Mon–Fri (09:00–17:00)';
        },
        defaultHidden: true,
        minWidth: 170,
        render: (d) => {
          const shift = d.shifts?.[0];
          return (
            <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap">
              <Clock className="h-3 w-3 opacity-50" />
              {shift ? `${fmtEnum(shift.shiftType)} (${shift.startTime}–${shift.endTime})` : 'Mon–Fri (09:00–17:00)'}
            </span>
          );
        },
      },
      {
        id: 'consultationFee',
        label: 'Fee',
        accessor: (d) => Number(d.consultationFee ?? 0),
        sortValue: (d) => Number(d.consultationFee ?? 0),
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 130,
        render: (d) => {
          const fee = Number(d.consultationFee ?? 0);
          const followFee = Number(d.followUpFee ?? 0);
          return (
            <div className="text-right">
              <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                {fmtCurrency(fee, 0)}
              </p>
              {followFee > 0 && (
                <p className="text-[11px] font-mono opacity-60">F/U {fmtCurrency(followFee, 0)}</p>
              )}
            </div>
          );
        },
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (d) => fmtEnum(d.status),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Active', label: 'Active' },
          { value: 'On Leave', label: 'On Leave' },
          { value: 'Terminated', label: 'Terminated' },
        ],
        width: 120,
        render: (d) => <Badge tone={statusTone(d.status)}>{fmtEnum(d.status)}</Badge>,
      },
    ],
    [deptFilterOptions, specFilterOptions],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'book',
        label: 'Book',
        variant: 'primary',
        icon: <Calendar className="h-3.5 w-3.5" />,
        onClick: (d) => navigate(`/appointments?doctorId=${d.id}`),
      },
      {
        id: 'edit',
        label: 'Edit',
        icon: <Edit2 className="h-3.5 w-3.5" />,
        onClick: (d) => openEdit(d),
      },
      {
        id: 'remove',
        label: 'Deactivate',
        variant: 'danger',
        icon: <UserX className="h-3.5 w-3.5" />,
        onClick: (d) => setRemoveTarget(d),
      },
    ],
    [navigate],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Doctors Management</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Manage clinical physicians, specialties, licenses, qualifications, shift availability, and consultation fees.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => navigate('/appointments')}>
            <Calendar className="h-4 w-4" />
            Appointments
          </Button>
          <Button type="button" onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add Doctor
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title={onlyDoctors ? 'Clinical Doctors' : 'All Staff Shown'}
          value={doctors.length}
          icon={Stethoscope}
          tone="sky"
          loading={isLoading}
          subtitle={onlyDoctors ? 'Filtered to physicians & consultants' : 'Including support staff'}
          meta={`Avg fee ${fmtCurrency(doctors.length > 0 ? doctors.reduce((s: number, d: any) => s + Number(d.consultationFee ?? 0), 0) / doctors.length : 0, 0)}`}
        />
        <KpiCard
          title="Active Physicians"
          value={activeCount}
          icon={CheckCircle2}
          tone="aqua"
          loading={isLoading}
          progress={doctors.length > 0 ? Math.round((activeCount / doctors.length) * 100) : 0}
          progressLabel={`${doctors.length > 0 ? Math.round((activeCount / doctors.length) * 100) : 0}% active on roster`}
          subtitle={`${Math.max(0, doctors.length - activeCount)} inactive or on leave`}
          badge={{ tone: 'ok', label: 'Roster Ready' }}
        />
        <KpiCard
          title="Medical Specialties"
          value={specCount}
          icon={Award}
          tone="butter"
          loading={isLoading}
          subtitle="Distinct clinical departments & specialties"
          trendIcon="activity"
          onClick={() => navigate('/departments')}
        />
      </div>

      <MasterTable
        tableId="doctors"
        data={doctors}
        columns={columns}
        loading={isLoading}
        error={isError ? (error as any)?.message || 'Failed to load doctors' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search doctor, specialty, department, license..."
        searchFields={(d) =>
          `${d.firstName} ${d.lastName} ${d.email ?? ''} ${d.phone ?? ''} ${d.designation ?? ''} ${d.specialization ?? ''} ${d.employeeCode ?? ''} ${d.licenseNumber ?? ''} ${d.department?.name ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={25}
        initialSort={[{ id: 'name', dir: 'asc' }]}
        itemLabel={onlyDoctors ? ['doctor', 'doctors'] : ['staff member', 'staff members']}
        exportFilename="evercare-doctors"
        headerActions={
          <label className="inline-flex items-center gap-2 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC] dark:bg-[#141824] px-3.5 py-2 text-xs font-medium cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={onlyDoctors}
              onChange={(e) => setOnlyDoctors(e.target.checked)}
              className="rounded accent-[#232A3F] dark:accent-[#7FD1C3]"
            />
            <span>Clinical doctors only</span>
          </label>
        }
        drawerTitle={(d) => fmtDoctorName(d)}
        renderDrawer={(d, close) => {
          const shift = d.shifts?.[0];
          const qualifications = (d.credentials ?? []).map((c: any) => c.name || c.title).filter(Boolean);
          return (
            <div className="space-y-5">
              <div className="flex items-center gap-3.5">
                <Avatar src={d.avatarUrl} name={fmtDoctorName(d)} size="lg" />
                <div>
                  <h3 className="text-lg font-bold">{fmtDoctorName(d)}</h3>
                  <p className="text-xs opacity-70">{d.specialization || d.designation}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge tone={statusTone(d.status)}>{fmtEnum(d.status)}</Badge>
                    {d.licenseNumber && <span className="font-mono text-[11px] opacity-65">{d.licenseNumber}</span>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-[14px] bg-[#CDEFE8]/65 text-[#232A3F] p-3">
                  <p className="uppercase opacity-70 font-semibold text-[10px]">Consultation Fee</p>
                  <p className="text-lg font-bold font-mono mt-0.5">{fmtCurrency(Number(d.consultationFee ?? 0), 0)}</p>
                </div>
                <div className="rounded-[14px] bg-[#FBEBB5]/75 text-[#232A3F] p-3">
                  <p className="uppercase opacity-70 font-semibold text-[10px]">Follow-Up Fee</p>
                  <p className="text-lg font-bold font-mono mt-0.5">{fmtCurrency(Number(d.followUpFee ?? 0), 0)}</p>
                </div>
              </div>

              <div className="rounded-[16px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="opacity-60">Department</span>
                  <span className="font-semibold">{d.department?.name ?? '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="opacity-60">Designation</span>
                  <span className="font-medium">{d.designation || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="opacity-60">Email</span>
                  <span className="font-medium truncate">{d.email || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="opacity-60">Phone</span>
                  <span className="font-mono font-medium">{d.phone || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="opacity-60">Schedule</span>
                  <span className="font-medium">
                    {shift ? `${fmtEnum(shift.shiftType)} (${shift.startTime}–${shift.endTime})` : 'Mon–Fri (09:00–17:00)'}
                  </span>
                </div>
              </div>

              {qualifications.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold uppercase opacity-60 mb-2">Qualifications &amp; Credentials</p>
                  <div className="flex flex-wrap gap-1.5">
                    {qualifications.map((q: string) => (
                      <span
                        key={q}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F6F3EC] dark:bg-[#141824] px-3 py-1 text-xs"
                      >
                        <Award className="h-3.5 w-3.5 text-teal-600" />
                        {q}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                <Button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/appointments?doctorId=${d.id}`);
                  }}
                >
                  <Calendar className="h-4 w-4" />
                  Book Appointment
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    close();
                    openEdit(d);
                  }}
                >
                  <Edit2 className="h-4 w-4" />
                  Edit Profile
                </Button>
              </div>
            </div>
          );
        }}
      />

      {modalOpen && (
        <QuickModal title={editing ? 'Edit Doctor' : 'Add Doctor'} onClose={() => setModalOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            {err && <p className="text-xs text-rose-600 bg-rose-50 p-2 rounded">{err}</p>}
            <PhotoUploader
              category="staff"
              label="Doctor Photo (optional)"
              shape="circle"
              compact
              enableCamera
              fallbackName={`${form.firstName} ${form.lastName}`.trim() || 'Doctor'}
              value={form.avatarUrl}
              onChange={(url) => setForm((f) => ({ ...f, avatarUrl: url ?? '' }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">First Name</label>
                <Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Last Name</label>
                <Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Email</label>
                <Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Phone</label>
                <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Specialization</label>
                <Select
                  required
                  value={form.specialization}
                  onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                >
                  {specialtyOptions.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Designation</label>
                <Select
                  required
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                >
                  {designationOptions.map((des) => (
                    <option key={des} value={des}>
                      {des}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">License Number</label>
                <Input
                  value={form.licenseNumber}
                  onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                  placeholder="BMDC-10234"
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Department</label>
                <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">None</option>
                  {clinicalDepartments.map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Consultation Fee (৳) *</label>
                <Input
                  required
                  type="number"
                  min={0}
                  step="50"
                  value={form.consultationFee}
                  onChange={(e) => setForm({ ...form, consultationFee: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Follow-Up Fee (৳)</label>
                <Input
                  type="number"
                  min={0}
                  step="50"
                  value={form.followUpFee}
                  onChange={(e) => setForm({ ...form, followUpFee: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Base Salary (৳)</label>
                <Input
                  type="number"
                  min={0}
                  value={form.baseSalary}
                  onChange={(e) => setForm({ ...form, baseSalary: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Status</label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="ACTIVE">Active</option>
                  <option value="ON_LEAVE">On Leave</option>
                  <option value="TERMINATED">Terminated</option>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Add Doctor'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {removeTarget && (
        <QuickModal title="Deactivate Doctor" onClose={() => setRemoveTarget(null)}>
          <div className="space-y-4">
            <p className="text-sm text-[#232A3F]/75 dark:text-[#EEF0F6]/75">
              Deactivate <strong>{fmtDoctorName(removeTarget)}</strong> ({removeTarget.employeeCode}) from active
              clinical scheduling?
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRemoveTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleteMut.isPending}
                onClick={() => deleteMut.mutate(removeTarget.id)}
              >
                {deleteMut.isPending ? 'Removing...' : 'Deactivate'}
              </Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
