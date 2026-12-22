import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Landmark, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';

const EMPTY = { code: '', name: '', description: '', budget: '250000', headId: '', costCenter: '', location: '' };

export function DepartmentsPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [staffDept, setStaffDept] = useState<any | null>(null);
  const [delTarget, setDelTarget] = useState<any | null>(null);

  const { data: departments = [], isLoading, error, refetch } = useQuery<any[]>({
    queryKey: ['departments'],
    queryFn: () => apiFetch('/departments'),
  });
  const { data: empRes } = useQuery<any>({
    queryKey: ['employees-all'],
    queryFn: () => apiFetch('/employees?limit=500'),
  });
  const employees: any[] = Array.isArray(empRes) ? empRes : (empRes?.items ?? []);
  const headOptions = useMemo(
    () =>
      sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`).map((e: any) => ({
        value: e.id,
        label: `${e.firstName} ${e.lastName}`,
        sublabel: e.designation ?? undefined,
      })),
    [employees],
  );

  const totalBudget = useMemo(() => departments.reduce((s, d) => s + Number(d.budget ?? 0), 0), [departments]);
  const totalStaff = useMemo(() => departments.reduce((s, d) => s + Number(d._count?.employees ?? 0), 0), [departments]);
  const withHeadCount = useMemo(() => departments.filter((d) => Boolean(d.headName || d.headId)).length, [departments]);
  const staffedCount = useMemo(() => departments.filter((d) => Number(d._count?.employees ?? 0) > 0).length, [departments]);
  const headPct = departments.length > 0 ? Math.round((withHeadCount / departments.length) * 100) : 0;
  const avgBudget = departments.length > 0 ? totalBudget / departments.length : 0;
  const avgStaff = departments.length > 0 ? (totalStaff / departments.length).toFixed(1) : '0';

  const openEdit = (d: any) => {
    setEditing(d);
    setForm({
      code: d.code,
      name: d.name,
      description: d.description ?? '',
      budget: String(d.budget),
      headId: d.headId ?? '',
      costCenter: d.costCenter ?? '',
      location: d.location ?? '',
    });
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/departments/${editing.id}` : '/departments', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...form, budget: Number(form.budget), headId: form.headId || null }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['departments'] });
      toast.success(editing ? 'Department updated' : 'Department created');
      setModalOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/departments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['departments'] });
      toast.success('Department deleted');
      setDelTarget(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'code',
      label: 'Code',
      accessor: (r) => r.code,
      sortable: true,
      defaultHidden: true,
      minWidth: 95,
      render: (r) => <span className="font-mono text-xs">{r.code}</span>,
    },
    {
      id: 'name',
      label: 'Department',
      accessor: (r) => r.name,
      sortable: true,
      minWidth: 175,
      mobilePrimary: true,
      render: (r) => <span className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{r.name}</span>,
    },
    {
      id: 'description',
      label: 'Description',
      accessor: (r) => r.description ?? '',
      minWidth: 200,
      render: (r) => <span className="text-xs text-slate-600 dark:text-slate-400">{r.description || '—'}</span>,
    },
    {
      id: 'headName',
      label: 'Head of Dept',
      accessor: (r) => r.headName ?? 'Unassigned',
      sortable: true,
      minWidth: 155,
      mobileSecondary: true,
      render: (r) => <span className="text-xs font-medium whitespace-nowrap">{r.headName ?? 'Unassigned'}</span>,
    },
    {
      id: 'location',
      label: 'Location',
      accessor: (r) => r.location ?? 'Main Campus',
      sortable: true,
      minWidth: 135,
      render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.location ?? 'Main Campus'}</span>,
    },
    {
      id: 'costCenter',
      label: 'Cost Center',
      accessor: (r) => r.costCenter ?? '',
      defaultHidden: true,
      minWidth: 115,
      render: (r) => <span className="font-mono text-xs">{r.costCenter || '—'}</span>,
    },
    {
      id: 'budget',
      label: 'Annual Budget',
      align: 'right',
      accessor: (r) => Number(r.budget ?? 0),
      sortable: true,
      filterType: 'numberRange',
      minWidth: 135,
      render: (r) => <span className="font-mono font-medium tabular-nums whitespace-nowrap">{fmtCurrency(Number(r.budget ?? 0))}</span>,
      exportValue: (r) => Number(r.budget ?? 0).toFixed(2),
    },
    {
      id: 'staffCount',
      label: 'Staff',
      align: 'center',
      accessor: (r) => Number(r._count?.employees ?? 0),
      sortable: true,
      minWidth: 100,
      render: (r) => {
        const count = Number(r._count?.employees ?? 0);
        return (
          <button
            type="button"
            onClick={(ev) => { ev.stopPropagation(); setStaffDept(r); }}
            className="inline-flex"
          >
            <Badge tone={count > 0 ? 'emerald' : 'neutral'}>{fmtPlural(count, 'member')}</Badge>
          </button>
        );
      },
    },
  ], []);

  const rowActions: MasterRowAction<any>[] = [
    {
      id: 'staff',
      label: 'View Staff',
      icon: <Users className="h-3.5 w-3.5" />,
      onClick: (d) => setStaffDept(d),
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
      hidden: (d) => Number(d._count?.employees ?? 0) > 0,
      onClick: (d) => setDelTarget(d),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Departments</h1>
          <p className="text-sm text-slate-500">
            Clinical and operational units, department heads, budgets, cost centers, and assigned staff.
          </p>
        </div>
        <Button onClick={() => { setEditing(null); setForm(EMPTY); setModalOpen(true); }}>
          <Plus className="h-4 w-4" /> Add Department
        </Button>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <KpiCard
          tone="aqua"
          title="Total Departments"
          value={departments.length}
          icon={Building2}
          progress={headPct}
          progressLabel={`${headPct}% have assigned head`}
          subtitle={`${staffedCount} staffed · ${departments.length - staffedCount} empty`}
          loading={isLoading}
        />

        <KpiCard
          tone="sky"
          title="Assigned Staff"
          value={totalStaff}
          icon={Users}
          meta={`Avg ${avgStaff} members / department`}
          subtitle={`${withHeadCount} of ${departments.length} with HOD`}
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="Combined Annual Budget"
          value={fmtCurrency(totalBudget)}
          icon={Landmark}
          meta={`Avg ${fmtCurrency(avgBudget, 0)} / unit`}
          subtitle={fmtPlural(departments.length, 'cost center')}
          trendIcon="activity"
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="departments-list"
        data={departments}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search department, head, location, cost center..."
        searchFields={(d) =>
          `${d.code} ${d.name} ${d.description ?? ''} ${d.headName ?? ''} ${d.costCenter ?? ''} ${d.location ?? ''}`
        }
        rowActions={rowActions}
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'name', dir: 'asc' }]}
        itemLabel={['department', 'departments']}
        exportFilename="evercare-departments"
        emptyTitle="No departments found"
        emptyDescription="No departments match your active filters."
        drawerTitle={(d) => d.name}
        renderDrawer={(d, close) => {
          const staffCount = Number(d._count?.employees ?? 0);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-[#232A3F] dark:text-[#EEF0F6]">{d.name}</p>
                  <p className="text-xs font-mono text-slate-500">{d.code}{d.costCenter ? ` · ${d.costCenter}` : ''}</p>
                </div>
                <Badge tone={staffCount > 0 ? 'emerald' : 'neutral'}>{fmtPlural(staffCount, 'member')}</Badge>
              </div>
              {d.description && <p className="text-xs text-slate-600 dark:text-slate-400">{d.description}</p>}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Head of Department</p>
                  <p className="font-semibold mt-0.5">{d.headName ?? 'Unassigned'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-slate-500">Location</p>
                  <p className="font-semibold mt-0.5">{d.location ?? 'Main Campus'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 col-span-2">
                  <p className="text-slate-500">Annual Budget</p>
                  <p className="font-mono font-semibold mt-0.5">{fmtCurrency(Number(d.budget ?? 0))}</p>
                </div>
              </div>
              {staffCount > 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-xl p-2.5">
                  Reassign {fmtPlural(staffCount, 'staff member')} before deleting this department.
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <Button variant="secondary" onClick={() => { close(); setStaffDept(d); }}>
                  <Users className="h-4 w-4" /> View Staff
                </Button>
                <Button variant="secondary" onClick={() => { close(); openEdit(d); }}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
                {staffCount === 0 && (
                  <Button variant="danger" onClick={() => { close(); setDelTarget(d); }}>
                    <Trash2 className="h-4 w-4" /> Delete
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      />

      {modalOpen && (
        <QuickModal title={editing ? `Edit Department — ${editing.code}` : 'Add Department'} onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Code *</label><Input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Name *</label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Description</label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Head of Department</label>
                <SearchableSelect value={form.headId} onChange={(v) => setForm({ ...form, headId: v })} options={headOptions} placeholder="Select head..." searchPlaceholder="Search staff..." />
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Annual Budget (৳)</label><Input type="number" min={0} value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Cost Center</label><Input value={form.costCenter} onChange={(e) => setForm({ ...form, costCenter: e.target.value })} placeholder="CC-CARD" /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Location</label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Wing A, Level 2" /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Department</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {staffDept && (
        <QuickModal title={`Assigned Staff — ${staffDept.name}`} onClose={() => setStaffDept(null)}>
          {(staffDept.employees ?? []).length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No staff currently assigned.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#232A3F]/12 dark:border-[#EEF0F6]/12 text-slate-500">
                  <th className="py-2 text-left">Name</th>
                  <th className="py-2 text-left">Role</th>
                  <th className="py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {sortByNameAsc(staffDept.employees ?? [], (e: any) => `${e.firstName} ${e.lastName}`).map((e: any) => (
                  <tr key={e.id} className="border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8">
                    <td className="py-1.5 font-medium">{e.firstName} {e.lastName}</td>
                    <td className="py-1.5">{e.designation}</td>
                    <td className="py-1.5"><Badge tone={e.status === 'ACTIVE' ? 'emerald' : 'amber'}>{fmtEnum(e.status)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Department" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Delete department <strong>{delTarget.name}</strong>?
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
