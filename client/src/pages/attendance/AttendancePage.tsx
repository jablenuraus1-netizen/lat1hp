import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Clock, FileDown, Pencil, Plus, Trash2, Users, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Input, Select } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';

const fmtClock = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

const statusTone = (s: string) =>
  s === 'PRESENT' ? 'emerald' : s === 'LATE' ? 'amber' : s === 'LEAVE' ? 'blue' : 'rose';

export function AttendancePage() {
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ employeeId: '', status: 'PRESENT', overtime: '0', notes: '' });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({ status: 'PRESENT', departmentId: '' });

  const { data: rows = [], isLoading, error, refetch } = useQuery<any[]>({
    queryKey: ['attendance', date],
    queryFn: () => apiFetch(`/attendance?date=${date}`),
  });
  const { data: empRes } = useQuery<any>({
    queryKey: ['employees-all'],
    queryFn: () => apiFetch('/employees?limit=500'),
  });
  const { data: departments = [] } = useQuery<any[]>({
    queryKey: ['departments'],
    queryFn: () => apiFetch('/departments'),
  });
  const employees: any[] = Array.isArray(empRes) ? empRes : (empRes?.items ?? []);
  const sortedEmployees = useMemo(
    () => sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim()),
    [employees],
  );
  const sortedDepartments = useMemo(() => sortByNameAsc(departments, (d: any) => d.name ?? ''), [departments]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['attendance'] });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiFetch(`/attendance/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: form.status, overtime: Number(form.overtime), notes: form.notes }),
          })
        : apiFetch('/attendance', {
            method: 'POST',
            body: JSON.stringify({ employeeId: form.employeeId, date, status: form.status, overtime: Number(form.overtime), notes: form.notes }),
          }),
    onSuccess: () => {
      invalidate();
      toast.success(editing ? 'Attendance updated' : 'Attendance recorded');
      setModalOpen(false);
      setEditing(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkMut = useMutation({
    mutationFn: () =>
      apiFetch('/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({ date, status: bulkForm.status, departmentId: bulkForm.departmentId || undefined }),
      }),
    onSuccess: (d: any) => {
      invalidate();
      toast.success(`Marked ${fmtPlural(d.count, 'staff member')} as ${fmtEnum(d.status)}`);
      setBulkOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/attendance/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Record deleted'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const present = rows.filter((r) => r.status === 'PRESENT').length;
    const late = rows.filter((r) => r.status === 'LATE').length;
    const leave = rows.filter((r) => r.status === 'LEAVE').length;
    const absent = rows.filter((r) => r.status === 'ABSENT').length;
    const total = rows.length;
    const totalOt = rows.reduce(
      (s, r) => s + (['LEAVE', 'ABSENT'].includes(r.status) ? 0 : Number(r.overtime ?? 0)),
      0,
    );
    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
    return {
      present,
      late,
      leave,
      absent,
      total,
      totalOt,
      presentPct: pct(present),
      attendedPct: pct(present + late),
      leavePct: pct(leave),
      absentPct: pct(absent),
    };
  }, [rows]);

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'employee',
      label: 'Employee',
      accessor: (r) => `${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''}`.trim(),
      sortable: true,
      minWidth: 190,
      mobilePrimary: true,
      render: (r) => (
        <div className="leading-tight">
          <div className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">
            {r.employee?.firstName} {r.employee?.lastName}
          </div>
          {r.employee?.designation && (
            <div className="text-xs text-slate-500">{r.employee.designation}</div>
          )}
        </div>
      ),
    },
    {
      id: 'department',
      label: 'Department / Shift',
      accessor: (r) => r.employee?.department?.name ?? 'Unassigned',
      sortable: true,
      filterType: 'select',
      filterOptions: sortedDepartments.map((d: any) => ({ value: d.name, label: d.name })),
      minWidth: 185,
      mobileSecondary: true,
      render: (r) => (
        <div className="text-xs leading-tight">
          <div>{r.employee?.department?.name ?? '—'}</div>
          <div className="text-slate-500">
            {r.shift ? `${fmtEnum(r.shift.shiftType)} (${r.shift.startTime}–${r.shift.endTime})` : 'Standard'}
          </div>
        </div>
      ),
    },
    {
      id: 'clock',
      label: 'Clock In / Out',
      accessor: (r) => `${fmtClock(r.checkIn)} – ${fmtClock(r.checkOut)}`,
      minWidth: 155,
      render: (r) => (
        <span className="text-xs font-mono whitespace-nowrap">
          In: {fmtClock(r.checkIn)} | Out: {fmtClock(r.checkOut)}
        </span>
      ),
    },
    {
      id: 'hoursWorked',
      label: 'Hours / OT',
      align: 'right',
      accessor: (r) => Number(r.hoursWorked ?? 0),
      sortable: true,
      minWidth: 115,
      render: (r) => (
        <div className="text-right text-xs font-mono tabular-nums">
          <div>{Number(r.hoursWorked ?? 0).toFixed(1)}h</div>
          <div className="text-slate-500">
            OT: {['LEAVE', 'ABSENT'].includes(r.status) ? '0.0' : Number(r.overtime ?? 0).toFixed(1)}h
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      label: 'Status',
      accessor: (r) => r.status,
      sortable: true,
      filterType: 'select',
      filterOptions: sortByNameAsc(['ABSENT', 'HALF_DAY', 'LATE', 'LEAVE', 'PRESENT'], fmtEnum).map((st) => ({
        value: st,
        label: fmtEnum(st),
      })),
      render: (r) => <Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge>,
    },
  ], [sortedDepartments]);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'edit',
      label: 'Edit',
      icon: <Pencil className="h-3.5 w-3.5" />,
      onClick: (r) => {
        setEditing(r);
        setForm({ employeeId: r.employeeId, status: r.status, overtime: String(r.overtime ?? 0), notes: r.notes ?? '' });
        setModalOpen(true);
      },
    },
    {
      id: 'delete',
      label: 'Delete',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      variant: 'danger',
      confirmTitle: 'Delete Attendance Record',
      confirmMessage: (r) => `Remove attendance record for ${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''} on ${date}?`,
      confirmLabel: 'Delete',
      onClick: (r) => delMut.mutate(r.id),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Attendance</h1>
          <p className="text-sm text-slate-500">
            Daily clock-in/out tracking, shift linkage, overtime controls, and bulk marking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" aria-label="Attendance date" />
          <Button variant="secondary" onClick={() => downloadAuthedFile('/attendance/export/csv', 'attendance-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={() => setBulkOpen(true)}>
            <Users className="h-4 w-4" /> Bulk Mark
          </Button>
          <Button onClick={() => { setEditing(null); setForm({ employeeId: employees[0]?.id ?? '', status: 'PRESENT', overtime: '0', notes: '' }); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> Mark Attendance
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="aqua"
          title="Present"
          value={kpis.present}
          icon={CheckCircle2}
          progress={kpis.presentPct}
          progressLabel={`${kpis.presentPct}% of ${fmtPlural(kpis.total, 'record')}`}
          meta={kpis.totalOt > 0 ? `${kpis.totalOt.toFixed(1)}h total overtime` : 'No overtime logged'}
          subtitle={`${kpis.attendedPct}% on-duty incl. late`}
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="Late Arrivals"
          value={kpis.late}
          icon={Clock}
          subtitle={kpis.late > 0 ? `${Math.round((kpis.late / Math.max(1, kpis.total)) * 100)}% of logged staff` : 'Everyone on time'}
          badge={
            kpis.late > 0
              ? { tone: 'warning', label: 'Delayed' }
              : { tone: 'ok', label: 'On Time' }
          }
          trendIcon="none"
          loading={isLoading}
        />

        <KpiCard
          tone="sky"
          title="On Leave"
          value={kpis.leave}
          icon={Calendar}
          progress={kpis.leavePct}
          progressLabel={`${kpis.leavePct}% of roster`}
          subtitle="Approved absence for date"
          loading={isLoading}
        />

        <KpiCard
          tone="lime"
          title="Absent"
          value={kpis.absent}
          icon={XCircle}
          progress={kpis.absentPct}
          progressLabel={`${kpis.absentPct}% absent rate`}
          subtitle="Unplanned / unexcused"
          badge={
            kpis.absent > 0
              ? { tone: 'critical', label: `${kpis.absent} Absent` }
              : { tone: 'ok', label: 'Zero Absent' }
          }
          trendIcon="none"
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="attendance-daily"
        data={rows}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search employee, code, department..."
        searchFields={(r) =>
          `${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''} ${r.employee?.employeeCode ?? ''} ${r.employee?.department?.name ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'employee', dir: 'asc' }]}
        itemLabel={['record', 'records']}
        exportFilename={`evercare-attendance-${date}`}
        emptyTitle="No attendance records"
        emptyDescription="No attendance entries were found for the selected date."
      />

      {modalOpen && (
        <QuickModal title={editing ? 'Edit Attendance' : 'Mark Attendance'} onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            {!editing && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Employee *</label>
                <SearchableSelect
                  required
                  value={form.employeeId}
                  onChange={(v) => setForm({ ...form, employeeId: v })}
                  placeholder="Select employee..."
                  searchPlaceholder="Search staff member..."
                  options={sortedEmployees.map((e: any) => ({
                    value: e.id,
                    label: `${e.firstName} ${e.lastName}`,
                    sublabel: e.department?.name || e.designation || undefined,
                  }))}
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                <Select
                  value={form.status}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      status: e.target.value,
                      overtime: ['LEAVE', 'ABSENT'].includes(e.target.value) ? '0' : form.overtime,
                    })
                  }
                >
                  {sortByNameAsc(['ABSENT', 'HALF_DAY', 'LATE', 'LEAVE', 'PRESENT'], fmtEnum).map((st) => (
                    <option key={st} value={st}>{fmtEnum(st)}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Overtime (hrs)</label>
                <Input
                  type="number"
                  step="0.5"
                  min={0}
                  disabled={['LEAVE', 'ABSENT'].includes(form.status)}
                  value={['LEAVE', 'ABSENT'].includes(form.status) ? '0' : form.overtime}
                  onChange={(e) => setForm({ ...form, overtime: e.target.value })}
                />
              </div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {bulkOpen && (
        <QuickModal title={`Bulk Mark Attendance — ${date}`} onClose={() => setBulkOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); bulkMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department Scope</label>
              <Select value={bulkForm.departmentId} onChange={(e) => setBulkForm({ ...bulkForm, departmentId: e.target.value })}>
                <option value="">All Active Staff</option>
                {sortedDepartments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mark As</label>
              <Select value={bulkForm.status} onChange={(e) => setBulkForm({ ...bulkForm, status: e.target.value })}>
                {sortByNameAsc(['ABSENT', 'HOLIDAY', 'PRESENT'], fmtEnum).map((st) => (
                  <option key={st} value={st}>{fmtEnum(st)}</option>
                ))}
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setBulkOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={bulkMut.isPending}>Apply Bulk Mark</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
