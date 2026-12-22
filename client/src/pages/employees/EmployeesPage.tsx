import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Eye, FileDown, Pencil, Plus, Trash2, UserCheck, UserMinus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { STAFF_DESIGNATIONS } from '../../lib/options';

const EMPTY = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  gender: 'MALE',
  designation: 'Registered Nurse',
  departmentId: '',
  baseSalary: '25000',
  employmentType: 'FULL_TIME',
  licenseNumber: '',
  avatarUrl: '',
};

const statusTone = (s: string) => (s === 'ACTIVE' ? 'emerald' : s === 'ON_LEAVE' ? 'amber' : 'rose');

export function EmployeesPage() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [delTarget, setDelTarget] = useState<any | null>(null);

  const { data: res, isLoading, error, refetch } = useQuery<any>({
    queryKey: ['employees', 'all'],
    queryFn: () => apiFetch('/employees?limit=500&sortBy=name&sortDir=asc'),
  });
  const { data: departments = [] } = useQuery<any[]>({
    queryKey: ['departments'],
    queryFn: () => apiFetch('/departments'),
  });
  const { data: profile } = useQuery<any>({
    queryKey: ['employee-profile', profileId],
    queryFn: () => apiFetch(`/employees/${profileId}`),
    enabled: Boolean(profileId),
  });

  const items: any[] = Array.isArray(res) ? res : (res?.items ?? []);
  const sortedDepartments = useMemo(() => sortByNameAsc(departments, (d: any) => d.name ?? ''), [departments]);

  const requestedProfile = searchParams.get('profile');
  useEffect(() => {
    if (!requestedProfile) return;
    if (requestedProfile === '1') {
      if (items.length > 0 && !profileId) setProfileId(items[0].id);
    } else if (profileId !== requestedProfile) {
      setProfileId(requestedProfile);
    }
  }, [requestedProfile, items, profileId]);

  const closeProfileModal = () => {
    setProfileId(null);
    if (searchParams.has('profile')) {
      const next = new URLSearchParams(searchParams);
      next.delete('profile');
      setSearchParams(next, { replace: true });
    }
  };

  const openEdit = (e: any) => {
    setEditing(e);
    setForm({
      firstName: e.firstName,
      lastName: e.lastName,
      email: e.email,
      phone: e.phone,
      gender: e.gender,
      designation: e.designation,
      departmentId: e.departmentId ?? '',
      baseSalary: String(e.baseSalary),
      employmentType: e.employmentType,
      licenseNumber: e.licenseNumber ?? '',
      avatarUrl: e.avatarUrl ?? '',
    });
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/employees/${editing.id}` : '/employees', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...form,
          baseSalary: Number(form.baseSalary),
          departmentId: form.departmentId || null,
          avatarUrl: form.avatarUrl.trim() || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      toast.success(editing ? 'Employee updated' : 'Employee created');
      setModalOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/employees/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      toast.success('Employee deleted');
      setDelTarget(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const active = items.filter((e) => e.status === 'ACTIVE').length;
    const onLeave = items.filter((e) => e.status === 'ON_LEAVE').length;
    const fullTime = items.filter((e) => e.employmentType === 'FULL_TIME').length;
    const payrollBase = items.reduce((s, e) => s + Number(e.baseSalary ?? 0), 0);
    const activePct = items.length > 0 ? Math.round((active / items.length) * 100) : 0;
    const deptSet = new Set(items.map((e) => e.department?.name).filter(Boolean));
    const avgPerDept = deptSet.size > 0 ? (items.length / deptSet.size).toFixed(1) : '0';
    return {
      total: items.length,
      active,
      onLeave,
      fullTime,
      payrollBase,
      activePct,
      deptCount: deptSet.size,
      avgPerDept,
    };
  }, [items]);

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'employeeCode',
      label: 'Code',
      accessor: (r) => r.employeeCode,
      sortable: true,
      defaultHidden: true,
      minWidth: 110,
      render: (r) => <span className="font-mono text-xs">{r.employeeCode}</span>,
    },
    {
      id: 'name',
      label: 'Employee',
      accessor: (r) => `${r.firstName} ${r.lastName}`.trim(),
      sortable: true,
      minWidth: 220,
      mobilePrimary: true,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={r.avatarUrl} name={`${r.firstName} ${r.lastName}`} size="sm" />
          <div className="min-w-0 leading-tight">
            <div className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
              {r.firstName} {r.lastName}
            </div>
            <div className="text-xs text-slate-500">
              {fmtEnum(r.gender)} • {fmtEnum(r.employmentType)}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'designation',
      label: 'Role / Dept',
      accessor: (r) => `${r.designation ?? ''} ${r.department?.name ?? ''}`.trim(),
      sortable: true,
      minWidth: 185,
      mobileSecondary: true,
      render: (r) => (
        <div className="text-xs leading-tight">
          <div className="font-medium text-slate-800 dark:text-slate-200">{r.designation}</div>
          <div className="text-slate-500">{r.department?.name ?? 'Unassigned'}</div>
        </div>
      ),
    },
    {
      id: 'department',
      label: 'Department',
      accessor: (r) => r.department?.name ?? 'Unassigned',
      defaultHidden: true,
      filterType: 'select',
      filterOptions: [
        { value: 'Unassigned', label: 'Unassigned' },
        ...sortedDepartments.map((d: any) => ({ value: d.name, label: d.name })),
      ],
    },
    {
      id: 'contact',
      label: 'Contact',
      accessor: (r) => `${r.email ?? ''} ${r.phone ?? ''}`.trim(),
      minWidth: 185,
      render: (r) => (
        <div className="text-xs leading-tight">
          <div>{r.email}</div>
          <div className="text-slate-500 font-mono">{r.phone}</div>
        </div>
      ),
    },
    {
      id: 'baseSalary',
      label: 'Base Salary',
      align: 'right',
      accessor: (r) => Number(r.baseSalary ?? 0),
      sortable: true,
      filterType: 'numberRange',
      minWidth: 125,
      render: (r) => <span className="font-mono font-medium tabular-nums whitespace-nowrap">{fmtCurrency(Number(r.baseSalary ?? 0))}</span>,
      exportValue: (r) => Number(r.baseSalary ?? 0).toFixed(2),
    },
    {
      id: 'status',
      label: 'Status',
      accessor: (r) => r.status,
      sortable: true,
      filterType: 'select',
      filterOptions: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'ON_LEAVE', label: 'On Leave' },
        { value: 'TERMINATED', label: 'Terminated' },
      ],
      render: (r) => <Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge>,
    },
  ], [sortedDepartments]);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'profile',
      label: 'Full Profile',
      icon: <Eye className="h-3.5 w-3.5" />,
      variant: 'primary',
      onClick: (e) => setProfileId(e.id),
    },
    {
      id: 'edit',
      label: 'Edit',
      icon: <Pencil className="h-3.5 w-3.5" />,
      onClick: openEdit,
    },
    {
      id: 'delete',
      label: 'Delete',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      variant: 'danger',
      onClick: (e) => setDelTarget(e),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Employees</h1>
          <p className="text-sm text-slate-500">
            Staff directory, clickable employee profiles, credentials, leave, and payroll history.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadAuthedFile('/employees/export/csv', 'employees-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => { setEditing(null); setForm({ ...EMPTY, departmentId: departments[0]?.id ?? '' }); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> Add Employee
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="sky"
          title="Total Staff"
          value={kpis.total}
          icon={Users}
          meta={`Monthly base ${fmtCurrency(kpis.payrollBase, 0)}`}
          subtitle={`${kpis.fullTime} full-time · ${kpis.total - kpis.fullTime} part/contract`}
          loading={isLoading}
        />

        <KpiCard
          tone="aqua"
          title="Active Staff"
          value={kpis.active}
          icon={UserCheck}
          progress={kpis.activePct}
          progressLabel={`${kpis.activePct}% active workforce`}
          subtitle="Currently rostered & active"
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="On Leave"
          value={kpis.onLeave}
          icon={UserMinus}
          subtitle="Temporarily away from duty"
          badge={
            kpis.onLeave > 0
              ? { tone: 'warning', label: 'Coverage Needed' }
              : { tone: 'ok', label: 'Full Roster' }
          }
          trendIcon="none"
          loading={isLoading}
        />

        <KpiCard
          tone="lime"
          title="Departments"
          value={kpis.deptCount}
          icon={Building2}
          meta={`${kpis.avgPerDept} avg staff / unit`}
          subtitle={`Out of ${fmtPlural(departments.length, 'total unit', 'total units')}`}
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="employees-directory"
        data={items}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search name, code, role, department, email..."
        searchFields={(e) =>
          `${e.firstName} ${e.lastName} ${e.employeeCode} ${e.designation ?? ''} ${e.department?.name ?? ''} ${e.email ?? ''} ${e.phone ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'name', dir: 'asc' }]}
        itemLabel={['employee', 'employees']}
        exportFilename="evercare-employees"
        emptyTitle="No employees found"
        emptyDescription="No staff records match your active filters."
        drawerTitle={(e) => `${e.firstName} ${e.lastName}`}
        renderDrawer={(e, close) => (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3">
              <Avatar src={e.avatarUrl} name={`${e.firstName} ${e.lastName}`} size="lg" />
              <div>
                <p className="font-bold text-[#232A3F] dark:text-[#EEF0F6]">{e.firstName} {e.lastName}</p>
                <p className="text-xs text-slate-500">{e.designation} · {e.department?.name ?? 'Unassigned'}</p>
                <div className="mt-1"><Badge tone={statusTone(e.status)}>{fmtEnum(e.status)}</Badge></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">Employee Code</p>
                <p className="font-mono font-semibold mt-0.5">{e.employeeCode}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">Base Salary</p>
                <p className="font-mono font-semibold mt-0.5">{fmtCurrency(Number(e.baseSalary ?? 0))}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 col-span-2">
                <p className="text-slate-500">Contact</p>
                <p className="font-medium mt-0.5">{e.email}</p>
                <p className="font-mono text-slate-500">{e.phone}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">Employment</p>
                <p className="font-semibold mt-0.5">{fmtEnum(e.employmentType)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">License #</p>
                <p className="font-mono font-semibold mt-0.5">{e.licenseNumber || 'N/A'}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button onClick={() => { close(); setProfileId(e.id); }}>
                <Eye className="h-4 w-4" /> Full Profile
              </Button>
              <Button variant="secondary" onClick={() => { close(); openEdit(e); }}>
                <Pencil className="h-4 w-4" /> Edit
              </Button>
              <Button variant="danger" onClick={() => { close(); setDelTarget(e); }}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            </div>
          </div>
        )}
      />

      {modalOpen && (
        <QuickModal title={editing ? `Edit Employee — ${editing.employeeCode}` : 'Add Employee'} size="lg" onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <PhotoUploader
              category="staff"
              label="Staff Photo (optional)"
              shape="circle"
              compact
              enableCamera
              fallbackName={`${form.firstName} ${form.lastName}`.trim() || 'Staff'}
              value={form.avatarUrl}
              onChange={(url) => setForm((f) => ({ ...f, avatarUrl: url ?? '' }))}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">First Name *</label><Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Last Name *</label><Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Email *</label><Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Phone *</label><Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Gender</label>
                <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="OTHER">Other</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">Unassigned</option>
                  {sortedDepartments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Designation *</label>
                <Select required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                  <option value="">Select designation...</option>
                  {sortByNameAsc(
                    Array.from(new Set([...STAFF_DESIGNATIONS, ...(form.designation ? [form.designation] : [])])),
                  ).map((des) => (
                    <option key={des} value={des}>{des}</option>
                  ))}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Base Salary (৳)</label><Input type="number" min={0} step="0.01" value={form.baseSalary} onChange={(e) => setForm({ ...form, baseSalary: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Employment Type</label>
                <Select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
                  <option value="CONTRACT">Contract</option>
                  <option value="FULL_TIME">Full Time</option>
                  <option value="PART_TIME">Part Time</option>
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">License #</label><Input value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Employee</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {profileId && (
        <QuickModal title={profile ? `Employee Profile — ${profile.firstName} ${profile.lastName}` : 'Loading Profile...'} size="xl" onClose={closeProfileModal}>
          {!profile ? (
            <div className="space-y-3 py-4">
              <Skeleton className="h-12 w-full rounded-xl" />
              <div className="grid grid-cols-4 gap-2">
                <Skeleton className="h-16 rounded-xl" />
                <Skeleton className="h-16 rounded-xl" />
                <Skeleton className="h-16 rounded-xl" />
                <Skeleton className="h-16 rounded-xl" />
              </div>
              <Skeleton className="h-32 w-full rounded-xl" />
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-3.5 pb-3 border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8">
                <Avatar src={profile.avatarUrl} name={`${profile.firstName} ${profile.lastName}`} size="lg" />
                <div>
                  <h3 className="text-base font-bold text-[#232A3F] dark:text-white">{profile.firstName} {profile.lastName}</h3>
                  <p className="text-xs text-slate-500">{profile.designation} · {profile.department?.name ?? 'General'}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-slate-50 dark:bg-slate-900 rounded-xl p-3"><p className="text-slate-500">Code / Role</p><p className="font-semibold">{profile.employeeCode} • {profile.designation}</p></div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-xl p-3"><p className="text-slate-500">Department</p><p className="font-semibold">{profile.department?.name ?? '—'}</p></div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-xl p-3"><p className="text-slate-500">Hire Date</p><p className="font-semibold">{fmtDateOnly(profile.hireDate)}</p></div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-xl p-3"><p className="text-slate-500">Status</p><Badge tone={statusTone(profile.status)}>{fmtEnum(profile.status)}</Badge></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 rounded-xl p-3 space-y-1">
                  <p className="font-semibold uppercase text-slate-500">Contact &amp; Emergency</p>
                  <p>Email: <strong>{profile.email}</strong></p>
                  <p>Phone: <strong className="font-mono">{profile.phone}</strong></p>
                  <p>Emergency: <strong>{profile.emergencyContact ?? 'On file at HR desk'}</strong></p>
                  <p>License: <strong className="font-mono">{profile.licenseNumber ?? 'N/A'}</strong></p>
                </div>
                <div className="border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 rounded-xl p-3 space-y-1">
                  <p className="font-semibold uppercase text-slate-500">Credentials &amp; Training</p>
                  <p>
                    Credentials: <strong>{fmtPlural((profile.credentials ?? []).length, 'record')}</strong> ({(profile.credentials ?? []).filter((c: any) => c.verified).length} verified)
                  </p>
                  {(profile.credentials ?? []).slice(0, 3).map((c: any) => <p key={c.id} className="text-slate-600 dark:text-slate-400">• {c.name} ({c.issuer})</p>)}
                  <p className="pt-1">Training Records: <strong>{(profile.trainingRecords ?? []).length}</strong></p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 rounded-xl p-3">
                  <p className="font-semibold uppercase text-slate-500 mb-1.5">Recent Leave Requests</p>
                  {(profile.leaveRequests ?? []).length === 0 ? <p className="text-slate-400">No leave requests.</p> : (profile.leaveRequests ?? []).slice(0, 4).map((l: any) => (
                    <div key={l.id} className="flex justify-between py-1 border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8 last:border-0">
                      <span>{fmtEnum(l.leaveType)} ({fmtDateOnly(l.startDate)})</span>
                      <Badge tone={l.status === 'APPROVED' ? 'emerald' : l.status === 'REJECTED' ? 'rose' : 'amber'}>{fmtEnum(l.status)}</Badge>
                    </div>
                  ))}
                </div>
                <div className="border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 rounded-xl p-3">
                  <p className="font-semibold uppercase text-slate-500 mb-1.5">Recent Payroll</p>
                  {(profile.payrolls ?? []).length === 0 ? <p className="text-slate-400">No payroll records.</p> : (profile.payrolls ?? []).slice(0, 4).map((p: any) => (
                    <div key={p.id} className="flex justify-between py-1 border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8 last:border-0">
                      <span>{p.month}/{p.year}</span>
                      <span className="font-mono font-semibold">{fmtCurrency(Number(p.netSalary))} ({fmtEnum(p.status)})</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Employee" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Delete employee <strong>{delTarget.firstName} {delTarget.lastName}</strong> ({delTarget.employeeCode})?
          </p>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="secondary" onClick={() => setDelTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => delMut.mutate(delTarget.id)}>Delete</Button>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
