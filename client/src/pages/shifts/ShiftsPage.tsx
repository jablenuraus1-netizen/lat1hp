import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, List, Moon, Pencil, PhoneCall, Plus, Sun, Sunset, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const SHIFT_HOURS: Record<string, { startTime: string; endTime: string; label: string }> = {
  MORNING: { startTime: '08:00', endTime: '16:00', label: '08:00 – 16:00' },
  EVENING: { startTime: '16:00', endTime: '00:00', label: '16:00 – 00:00' },
  NIGHT: { startTime: '00:00', endTime: '08:00', label: '00:00 – 08:00' },
  ON_CALL: { startTime: 'Flexible', endTime: 'Flexible', label: 'Flexible' },
};

const shiftTone = (t: string) => {
  switch (String(t).toUpperCase()) {
    case 'MORNING': return 'amber';
    case 'EVENING': return 'blue';
    case 'NIGHT': return 'indigo';
    case 'ON_CALL': return 'teal';
    default: return 'neutral';
  }
};

export function ShiftsPage() {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);

  const [view, setView] = useState<'list' | 'weekly'>('list');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({
    employeeId: '',
    date: today,
    shiftType: 'MORNING',
    startTime: '08:00',
    endTime: '16:00',
    wardName: '',
    notes: '',
  });

  const { data: items = [], isLoading, error, refetch } = useQuery<any[]>({
    queryKey: ['shifts'],
    queryFn: () => apiFetch('/shifts'),
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=500');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const departments = useMemo(() => {
    const set = new Set<string>();
    items.forEach((s) => {
      if (s.employee?.department?.name) set.add(s.employee.department.name);
    });
    return sortByNameAsc(Array.from(set));
  }, [items]);

  const sortedEmployees = useMemo(
    () => sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim()),
    [employees],
  );

  const coverage = useMemo(() => {
    const counts = { MORNING: 0, EVENING: 0, NIGHT: 0, ON_CALL: 0, conflicts: 0 };
    items.forEach((s) => {
      if (s.shiftType in counts) counts[s.shiftType as keyof typeof counts] += 1;
      if (s.hasLeaveConflict) counts.conflicts += 1;
    });
    return counts;
  }, [items]);

  const weeklyDates = useMemo(() => {
    const dates = Array.from(new Set(items.map((s) => new Date(s.date).toISOString().slice(0, 10)))).sort();
    return dates.slice(0, 7);
  }, [items]);

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiFetch(`/shifts/${editing.id}`, { method: 'PATCH', body: JSON.stringify(form) })
        : apiFetch('/shifts', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shifts'] });
      setOpen(false);
      setEditing(null);
      setErr('');
      toast.success(editing ? 'Shift updated.' : 'Shift assigned.');
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save shift'),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/shifts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shifts'] });
      toast.success('Shift removed.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to remove shift'),
  });

  const handleShiftTypeChange = (nextType: string) => {
    const def = SHIFT_HOURS[nextType] ?? SHIFT_HOURS.MORNING;
    setForm((prev) => ({
      ...prev,
      shiftType: nextType,
      startTime: def.startTime,
      endTime: def.endTime,
    }));
  };

  const openCreate = () => {
    setEditing(null);
    setErr('');
    setForm({
      employeeId: employees[0]?.id ?? '',
      date: today,
      shiftType: 'MORNING',
      startTime: '08:00',
      endTime: '16:00',
      wardName: '',
      notes: '',
    });
    setOpen(true);
  };

  const openEdit = (s: any) => {
    setEditing(s);
    setErr('');
    setForm({
      employeeId: s.employeeId,
      date: new Date(s.date).toISOString().slice(0, 10),
      shiftType: s.shiftType,
      startTime: SHIFT_HOURS[s.shiftType]?.startTime ?? s.startTime,
      endTime: SHIFT_HOURS[s.shiftType]?.endTime ?? s.endTime,
      wardName: s.wardName ?? '',
      notes: s.notes ?? '',
    });
    setOpen(true);
  };

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'date',
      label: 'Date',
      accessor: (r) => new Date(r.date).toISOString().slice(0, 10),
      sortable: true,
      filterType: 'dateRange',
      minWidth: 115,
      mobileSecondary: true,
      render: (r) => <span className="font-medium text-xs whitespace-nowrap">{fmtDateOnly(r.date)}</span>,
    },
    {
      id: 'employee',
      label: 'Employee',
      accessor: (r) => `${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''}`.trim(),
      sortable: true,
      minWidth: 200,
      mobilePrimary: true,
      render: (r) => (
        <div className="flex items-center gap-2">
          <Avatar
            src={r.employee?.avatarUrl}
            name={`${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''}`.trim()}
            size="sm"
          />
          <div className="min-w-0 leading-tight">
            <div className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">
              {r.employee?.firstName} {r.employee?.lastName}
            </div>
            <div className="text-[11px] text-slate-500">{r.employee?.designation ?? '—'}</div>
          </div>
        </div>
      ),
    },
    {
      id: 'department',
      label: 'Department / Ward',
      accessor: (r) => r.employee?.department?.name ?? '—',
      sortable: true,
      filterType: 'select',
      filterOptions: departments.map((d) => ({ value: d, label: d })),
      minWidth: 165,
      render: (r) => (
        <div className="text-xs leading-tight">
          <div className="text-slate-700 dark:text-slate-300">{r.employee?.department?.name ?? '—'}</div>
          {r.wardName && <div className="text-slate-500">{r.wardName}</div>}
        </div>
      ),
    },
    {
      id: 'shiftType',
      label: 'Shift',
      accessor: (r) => r.shiftType,
      sortable: true,
      filterType: 'select',
      filterOptions: [
        { value: 'MORNING', label: 'Morning (08:00–16:00)' },
        { value: 'EVENING', label: 'Evening (16:00–00:00)' },
        { value: 'NIGHT', label: 'Night (00:00–08:00)' },
        { value: 'ON_CALL', label: 'On Call (Flexible)' },
      ],
      render: (r) => <Badge tone={shiftTone(r.shiftType)}>{fmtEnum(r.shiftType)}</Badge>,
    },
    {
      id: 'hours',
      label: 'Hours',
      accessor: (r) => {
        const canon = SHIFT_HOURS[r.shiftType];
        return r.shiftType === 'ON_CALL' ? 'Flexible' : `${canon?.startTime ?? r.startTime} – ${canon?.endTime ?? r.endTime}`;
      },
      minWidth: 120,
      render: (r) => {
        const canon = SHIFT_HOURS[r.shiftType];
        const hrs = r.shiftType === 'ON_CALL' ? 'Flexible' : `${canon?.startTime ?? r.startTime} – ${canon?.endTime ?? r.endTime}`;
        return <span className="text-xs font-mono whitespace-nowrap">{hrs}</span>;
      },
    },
    {
      id: 'leaveCheck',
      label: 'Leave Check',
      accessor: (r) => (r.hasLeaveConflict ? 'Conflict' : 'Clear'),
      sortable: true,
      render: (r) =>
        r.hasLeaveConflict ? (
          <Badge tone="orange" className="gap-1">
            <AlertTriangle className="h-3 w-3" /> Conflict
          </Badge>
        ) : (
          <Badge tone="emerald">Clear</Badge>
        ),
    },
    {
      id: 'status',
      label: 'Status',
      accessor: (r) => r.status,
      sortable: true,
      render: (r) => <Badge tone={r.status === 'SCHEDULED' ? 'emerald' : 'neutral'}>{fmtEnum(r.status)}</Badge>,
    },
  ], [departments]);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'edit',
      label: 'Edit / Swap',
      icon: <Pencil className="h-3.5 w-3.5" />,
      onClick: openEdit,
    },
    {
      id: 'delete',
      label: 'Delete',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      variant: 'danger',
      confirmTitle: 'Remove Shift Assignment',
      confirmMessage: (s) => `Remove ${fmtEnum(s.shiftType)} shift for ${s.employee?.firstName ?? ''} ${s.employee?.lastName ?? ''} on ${fmtDateOnly(s.date)}?`,
      confirmLabel: 'Remove',
      onClick: (s) => delMut.mutate(s.id),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Shift Roster</h1>
          <p className="text-sm text-slate-500">
            Schedule clinical and support shifts with standardized hours and automatic leave conflict detection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[#232A3F]/12 dark:border-[#EEF0F6]/12 bg-[#FFFFFF] dark:bg-[#1D2334] p-0.5">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                view === 'list' ? 'bg-[#232A3F] text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-[#F6F3EC] dark:hover:bg-[#252D42]'
              }`}
            >
              <List className="h-3.5 w-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setView('weekly')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                view === 'weekly' ? 'bg-[#232A3F] text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-[#F6F3EC] dark:hover:bg-[#252D42]'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" /> Weekly Grid
            </button>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Assign Shift
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <KpiCard
          tone="butter"
          title="Morning Shift"
          value={coverage.MORNING}
          icon={Sun}
          progress={items.length > 0 ? Math.round((coverage.MORNING / items.length) * 100) : 0}
          progressLabel={`${items.length > 0 ? Math.round((coverage.MORNING / items.length) * 100) : 0}% of roster`}
          subtitle="08:00–16:00 block"
          trendIcon="none"
          loading={isLoading}
        />
        <KpiCard
          tone="sky"
          title="Evening Shift"
          value={coverage.EVENING}
          icon={Sunset}
          progress={items.length > 0 ? Math.round((coverage.EVENING / items.length) * 100) : 0}
          progressLabel={`${items.length > 0 ? Math.round((coverage.EVENING / items.length) * 100) : 0}% of roster`}
          subtitle="16:00–00:00 block"
          trendIcon="none"
          loading={isLoading}
        />
        <KpiCard
          tone="aqua"
          title="Night Shift"
          value={coverage.NIGHT}
          icon={Moon}
          progress={items.length > 0 ? Math.round((coverage.NIGHT / items.length) * 100) : 0}
          progressLabel={`${items.length > 0 ? Math.round((coverage.NIGHT / items.length) * 100) : 0}% of roster`}
          subtitle="00:00–08:00 block"
          trendIcon="none"
          loading={isLoading}
        />
        <KpiCard
          tone="lime"
          title="On Call"
          value={coverage.ON_CALL}
          icon={PhoneCall}
          progress={items.length > 0 ? Math.round((coverage.ON_CALL / items.length) * 100) : 0}
          progressLabel={`${items.length > 0 ? Math.round((coverage.ON_CALL / items.length) * 100) : 0}% of roster`}
          subtitle="Flexible standby duty"
          trendIcon="activity"
          loading={isLoading}
        />
        <KpiCard
          tone="butter"
          title="Leave Conflicts"
          value={coverage.conflicts}
          icon={AlertTriangle}
          subtitle={`${items.length - coverage.conflicts} conflict-free shifts`}
          badge={
            coverage.conflicts > 0
              ? { tone: 'critical', label: 'Swap Needed' }
              : { tone: 'ok', label: 'Roster Clear' }
          }
          trendIcon="none"
          loading={isLoading}
        />
      </div>

      {view === 'list' ? (
        <MasterTable
          tableId="shift-roster"
          persistInUrl={false}
          data={items}
          columns={columns}
          loading={isLoading}
          error={error ? (error as Error).message : null}
          onRetry={() => refetch()}
          searchPlaceholder="Search employee, code, department, ward..."
          searchFields={(s) =>
            [s.employee?.firstName, s.employee?.lastName, s.employee?.employeeCode, s.employee?.department?.name, s.wardName, s.shiftType]
              .filter(Boolean).join(' ')
          }
          rowActions={rowActions}
          pageSizeOptions={[15, 25, 50, 100]}
          defaultPageSize={15}
          initialSort={[{ id: 'date', dir: 'asc' }]}
          itemLabel={['shift', 'shifts']}
          exportFilename="evercare-shifts"
          emptyTitle="No shifts scheduled"
          emptyDescription="Assign a shift or adjust your filters."
        />
      ) : (
        <Card className="p-4 rounded-[20px] overflow-x-auto">
          {weeklyDates.length === 0 ? (
            <p className="text-sm text-slate-500">No shifts scheduled yet.</p>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/70 dark:bg-[#141824]/70">
                  <th className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300">Shift Block</th>
                  {weeklyDates.map((d) => (
                    <th key={d} className="px-2.5 py-2 text-left font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {fmtDateOnly(d)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(['MORNING', 'EVENING', 'NIGHT', 'ON_CALL'] as const).map((type) => (
                  <tr key={type} className="border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8/60 align-top">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge tone={shiftTone(type)}>{fmtEnum(type)}</Badge>
                      <div className="text-[10px] font-mono text-slate-500 mt-1">{SHIFT_HOURS[type].label}</div>
                    </td>
                    {weeklyDates.map((d) => {
                      const matches = items.filter(
                        (s) => s.shiftType === type && new Date(s.date).toISOString().slice(0, 10) === d,
                      );
                      return (
                        <td key={d} className="px-2 py-2 min-w-[140px]">
                          {matches.length === 0 ? (
                            <span className="text-[11px] text-slate-400">Open</span>
                          ) : (
                            <div className="space-y-1">
                              {matches.map((m: any) => (
                                <button
                                  type="button"
                                  key={m.id}
                                  onClick={() => openEdit(m)}
                                  className={`w-full text-left rounded-lg border px-2 py-1 transition ${
                                    m.hasLeaveConflict
                                      ? 'border-orange-300 bg-orange-50 text-orange-800'
                                      : 'border-[#232A3F]/12 dark:border-[#EEF0F6]/12 bg-[#FFFFFF] dark:bg-[#1D2334] hover:border-emerald-400'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Avatar
                                      src={m.employee?.avatarUrl}
                                      name={`${m.employee?.firstName ?? ''} ${m.employee?.lastName ?? ''}`.trim()}
                                      size="xs"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="font-medium truncate">
                                        {m.employee?.firstName} {m.employee?.lastName}
                                      </div>
                                      <div className="text-[10px] text-slate-500 truncate">
                                        {m.employee?.department?.name ?? '—'}
                                      </div>
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {open && (
        <QuickModal title={editing ? 'Edit / Reassign Shift' : 'Assign Shift'} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            {err && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-xl flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Employee</label>
              <SearchableSelect
                required
                value={form.employeeId}
                onChange={(v) => setForm({ ...form, employeeId: v })}
                placeholder="Select employee..."
                searchPlaceholder="Search staff member..."
                options={sortedEmployees.map((e: any) => ({
                  value: e.id,
                  label: `${e.firstName} ${e.lastName}`,
                  sublabel: e.department?.name || e.designation || 'General',
                }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Date</label><Input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Shift Type</label>
                <Select value={form.shiftType} onChange={(e) => handleShiftTypeChange(e.target.value)}>
                  {sortByNameAsc(
                    [
                      { value: 'EVENING', label: 'Evening (16:00–00:00)' },
                      { value: 'MORNING', label: 'Morning (08:00–16:00)' },
                      { value: 'NIGHT', label: 'Night (00:00–08:00)' },
                      { value: 'ON_CALL', label: 'On Call (Flexible)' },
                    ],
                    (o) => o.label,
                  ).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Start Time</label>
                <Input
                  readOnly={form.shiftType === 'ON_CALL'}
                  type={form.shiftType === 'ON_CALL' ? 'text' : 'time'}
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">End Time</label>
                <Input
                  readOnly={form.shiftType === 'ON_CALL'}
                  type={form.shiftType === 'ON_CALL' ? 'text' : 'time'}
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Ward / Station (optional)</label>
              <Input value={form.wardName} onChange={(e) => setForm({ ...form, wardName: e.target.value })} placeholder="e.g., ICU Level 3, Emergency Bay A" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Assign Shift'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
