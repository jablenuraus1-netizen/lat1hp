import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Ambulance,
  CheckCircle2,
  Edit2,
  MapPin,
  Phone,
  Plus,
  Send,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDateOnly, fmtDateTime, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';

export function AmbulancesPage() {
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [maintTarget, setMaintTarget] = useState<any | null>(null);
  const [dispatchTarget, setDispatchTarget] = useState<any | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ title: string; url: string } | null>(null);

  const [form, setForm] = useState({
    plateNumber: '',
    vehicleType: 'ALS',
    driverName: '',
    driverPhone: '',
    paramedicName: '',
    status: 'AVAILABLE',
    photoUrl: '',
  });
  const [tripForm, setTripForm] = useState({
    patientName: '',
    pickup: '',
    destination: 'Evercare ER Bay-1',
    eta: '12 mins',
    paramedic: '',
  });
  const [maintForm, setMaintForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    type: 'Routine Service',
    notes: '',
    cost: '',
  });

  const { data: items = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['ambulances'],
    queryFn: () => apiFetch('/ambulances'),
  });

  const kpis = useMemo(
    () => ({
      total: items.length,
      available: items.filter((a) => a.status === 'AVAILABLE').length,
      dispatched: items.filter((a) => a.status === 'DISPATCHED').length,
      maintenance: items.filter((a) => a.status === 'MAINTENANCE').length,
    }),
    [items],
  );

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = { ...form, photoUrl: form.photoUrl.trim() || null };
      return editing
        ? apiFetch(`/ambulances/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/ambulances', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      setOpen(false);
      setEditing(null);
      toast.success(editing ? 'Vehicle updated' : 'Ambulance added');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save vehicle'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status, activeTrip }: { id: string; status: string; activeTrip?: any }) =>
      apiFetch(`/ambulances/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, activeTrip }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      setDispatchTarget(null);
      toast.success('Dispatch status updated');
    },
    onError: (e: any) => toast.error(e?.message || 'Status update failed'),
  });

  const maintMut = useMutation({
    mutationFn: () =>
      apiFetch(`/ambulances/${maintTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          lastService: maintForm.date,
          maintenanceEntry: {
            date: maintForm.date,
            type: maintForm.type,
            notes: maintForm.notes,
            cost: maintForm.cost ? Number(maintForm.cost) : undefined,
          },
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      setMaintForm({ date: new Date().toISOString().slice(0, 10), type: 'Routine Service', notes: '', cost: '' });
      toast.success('Maintenance entry logged');
      setMaintTarget(null);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/ambulances/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      toast.success('Vehicle removed');
    },
  });

  const openAdd = () => {
    setEditing(null);
    setForm({ plateNumber: '', vehicleType: 'ALS', driverName: '', driverPhone: '', paramedicName: '', status: 'AVAILABLE', photoUrl: '' });
    setOpen(true);
  };
  const openEdit = (a: any) => {
    setEditing(a);
    setForm({
      plateNumber: a.plateNumber,
      vehicleType: a.vehicleType,
      driverName: a.driverName ?? '',
      driverPhone: a.driverPhone ?? '',
      paramedicName: a.paramedicName ?? '',
      status: a.status,
      photoUrl: a.photoUrl ?? '',
    });
    setOpen(true);
  };

  const columns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'plateNumber',
        label: 'Plate #',
        mobilePrimary: true,
        accessor: (a) => a.plateNumber,
        sortable: true,
        filterType: 'text',
        minWidth: 165,
        render: (a) => (
          <div className="flex items-center gap-2.5">
            {a.photoUrl ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPhotoPreview({ title: `${a.plateNumber} (${a.vehicleType})`, url: a.photoUrl });
                }}
                className="shrink-0 rounded-lg overflow-hidden hover:ring-2 hover:ring-[#7FD1C3] transition"
                title="Preview vehicle photo"
              >
                <Avatar src={a.photoUrl} name={a.plateNumber} size="sm" shape="rounded" />
              </button>
            ) : (
              <Avatar src={null} name={a.plateNumber} size="sm" shape="rounded" />
            )}
            <span className="font-mono font-semibold">{a.plateNumber}</span>
          </div>
        ),
      },
      {
        id: 'vehicleType',
        label: 'Type',
        accessor: (a) => a.vehicleType,
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'ALS', label: 'ALS' },
          { value: 'BLS', label: 'BLS' },
          { value: 'ICU', label: 'ICU Mobile' },
          { value: 'NEONATAL', label: 'Neonatal' },
        ],
        width: 100,
        render: (a) => <Badge tone="blue">{a.vehicleType}</Badge>,
      },
      {
        id: 'crew',
        label: 'Crew & Phone',
        mobileSecondary: true,
        accessor: (a) => `${a.driverName ?? 'Unassigned'} ${a.driverPhone ?? ''} ${a.paramedicName ?? ''}`.trim(),
        minWidth: 185,
        render: (a) => (
          <div className="text-xs space-y-0.5">
            <p className="font-semibold">{a.driverName || 'Unassigned'}</p>
            {a.driverPhone && (
              <p className="opacity-65 inline-flex items-center gap-1 font-mono">
                <Phone className="h-3 w-3" />
                {a.driverPhone}
              </p>
            )}
            {a.paramedicName && <p className="opacity-55">Paramedic: {a.paramedicName}</p>}
          </div>
        ),
      },
      {
        id: 'activeTrip',
        label: 'Active Dispatch',
        accessor: (a) =>
          a.status === 'DISPATCHED' && a.activeTrip
            ? `${a.activeTrip.patientName ?? ''} ${a.activeTrip.pickup ?? ''} → ${a.activeTrip.destination ?? ''}`.trim()
            : 'No active trip',
        minWidth: 230,
        render: (a) =>
          a.status === 'DISPATCHED' && a.activeTrip ? (
            <div className="rounded-xl bg-[#FBEBB5]/75 text-[#232A3F] px-3 py-2 text-xs space-y-0.5">
              <p className="font-semibold">Patient: {a.activeTrip.patientName || 'Emergency Pickup'}</p>
              <p className="inline-flex items-center gap-1 opacity-85">
                <MapPin className="h-3 w-3 shrink-0" />
                {a.activeTrip.pickup ? `${a.activeTrip.pickup} → ` : ''}
                {a.activeTrip.destination || 'Hospital ER'}
              </p>
              <p className="text-[11px] opacity-75">ETA: <strong>{a.activeTrip.eta || 'TBD'}</strong></p>
            </div>
          ) : (
            <span className="text-xs opacity-50">No active trip</span>
          ),
      },
      {
        id: 'lastService',
        label: 'Last Service',
        accessor: (a) => a.lastService ?? '',
        sortable: true,
        width: 125,
        render: (a) => (
          <div className="text-xs">
            <p>{fmtDateOnly(a.lastService)}</p>
            <p className="text-[11px] opacity-55">{fmtPlural((a.maintenanceLog ?? []).length, 'log')}</p>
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
          { value: 'Available', label: 'Available' },
          { value: 'Dispatched', label: 'Dispatched' },
          { value: 'Maintenance', label: 'Maintenance' },
        ],
        width: 125,
        render: (a) => (
          <Badge tone={a.status === 'AVAILABLE' ? 'emerald' : a.status === 'DISPATCHED' ? 'amber' : 'rose'}>
            {fmtEnum(a.status)}
          </Badge>
        ),
      },
    ],
    [],
  );

  const rowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'dispatch',
        label: 'Dispatch',
        variant: 'primary',
        icon: <Send className="h-3.5 w-3.5" />,
        hidden: (a) => a.status !== 'AVAILABLE',
        onClick: (a) => {
          setDispatchTarget(a);
          setTripForm({ patientName: '', pickup: '', destination: 'Evercare ER Bay-1', eta: '12 mins', paramedic: a.paramedicName ?? '' });
        },
      },
      {
        id: 'return',
        label: 'Mark Available',
        hidden: (a) => a.status === 'AVAILABLE',
        onClick: (a) => statusMut.mutate({ id: a.id, status: 'AVAILABLE' }),
      },
      {
        id: 'logs',
        label: 'Logs',
        icon: <Wrench className="h-3.5 w-3.5" />,
        onClick: (a) => setMaintTarget(a),
      },
      {
        id: 'edit',
        label: 'Edit',
        icon: <Edit2 className="h-3.5 w-3.5" />,
        onClick: (a) => openEdit(a),
      },
      {
        id: 'delete',
        label: 'Remove',
        variant: 'danger',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        confirmTitle: 'Remove Ambulance',
        confirmMessage: (a) => `Permanently remove vehicle ${a.plateNumber} from the fleet?`,
        confirmLabel: 'Delete',
        onClick: (a) => deleteMut.mutate(a.id),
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
            Ambulances &amp; Fleet
          </h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Manage emergency vehicles, active dispatches, crew contacts, and service logs.
          </p>
        </div>
        <Button type="button" onClick={openAdd}>
          <Plus className="h-4 w-4" />
          Add Ambulance
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Fleet"
          value={kpis.total}
          icon={Ambulance}
          tone="sky"
          loading={isLoading}
          subtitle={`${items.reduce((s: number, a: any) => s + (a.maintenanceLog?.length ?? 0), 0)} total service logs`}
        />
        <KpiCard
          title="Available Units"
          value={kpis.available}
          icon={CheckCircle2}
          tone="aqua"
          loading={isLoading}
          progress={kpis.total > 0 ? Math.round((kpis.available / kpis.total) * 100) : 0}
          progressLabel={`${kpis.total > 0 ? Math.round((kpis.available / kpis.total) * 100) : 0}% fleet ready`}
          subtitle="Standing by for dispatch"
          badge={{ tone: 'ok', label: 'Ready' }}
        />
        <KpiCard
          title="Dispatched"
          value={kpis.dispatched}
          icon={Send}
          tone="butter"
          loading={isLoading}
          subtitle={kpis.dispatched > 0 ? 'Active emergency transport' : 'No units on road'}
          badge={kpis.dispatched > 0 ? { tone: 'warning', label: 'En Route' } : null}
          trendIcon="activity"
        />
        <KpiCard
          title="In Maintenance"
          value={kpis.maintenance}
          icon={Wrench}
          tone="lime"
          loading={isLoading}
          subtitle={kpis.maintenance > 0 ? 'Temporarily out of service' : 'All vehicles serviced'}
          badge={kpis.maintenance > 0 ? { tone: 'critical', label: 'Offline' } : { tone: 'ok', label: '100% Fit' }}
          trendIcon="activity"
        />
      </div>

      <MasterTable
        tableId="ambulances"
        data={items}
        columns={columns}
        loading={isLoading}
        error={isError ? (error as any)?.message || 'Failed to load fleet' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search plate, driver, phone, patient, destination..."
        searchFields={(a) =>
          `${a.plateNumber} ${a.vehicleType} ${a.driverName ?? ''} ${a.driverPhone ?? ''} ${a.paramedicName ?? ''} ${a.activeTrip?.patientName ?? ''} ${a.activeTrip?.destination ?? ''} ${a.status}`
        }
        rowActions={rowActions}
        itemLabel={['vehicle', 'vehicles']}
        exportFilename="evercare-ambulances"
        drawerTitle={(a) => `${a.plateNumber} (${a.vehicleType})`}
        renderDrawer={(a, close) => (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <Badge tone={a.status === 'AVAILABLE' ? 'emerald' : a.status === 'DISPATCHED' ? 'amber' : 'rose'}>
                {fmtEnum(a.status)}
              </Badge>
              <Badge tone="blue">{a.vehicleType}</Badge>
            </div>
            {a.photoUrl && (
              <img
                src={a.photoUrl}
                alt={a.plateNumber}
                referrerPolicy="no-referrer"
                className="w-full h-44 object-cover rounded-[16px] border border-[#232A3F]/10"
              />
            )}
            <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
              <div className="flex justify-between"><span className="opacity-60">Driver</span><span className="font-semibold">{a.driverName || 'Unassigned'}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Phone</span><span className="font-mono">{a.driverPhone || '—'}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Paramedic</span><span>{a.paramedicName || '—'}</span></div>
              <div className="flex justify-between"><span className="opacity-60">Last Service</span><span>{fmtDateOnly(a.lastService)}</span></div>
            </div>
            {a.status === 'DISPATCHED' && a.activeTrip && (
              <div className="rounded-[14px] bg-[#FBEBB5]/75 text-[#232A3F] p-3.5 space-y-1">
                <p className="font-semibold">Active Trip — {a.activeTrip.patientName}</p>
                <p>{a.activeTrip.pickup} → {a.activeTrip.destination}</p>
                <p className="opacity-75">Dispatched: {a.activeTrip.dispatchTime ? fmtDateTime(a.activeTrip.dispatchTime) : 'Active'} · ETA: {a.activeTrip.eta}</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
              {a.status === 'AVAILABLE' && (
                <Button
                  type="button"
                  onClick={() => {
                    close();
                    setDispatchTarget(a);
                    setTripForm({ patientName: '', pickup: '', destination: 'Evercare ER Bay-1', eta: '12 mins', paramedic: a.paramedicName ?? '' });
                  }}
                >
                  <Send className="h-3.5 w-3.5" /> Dispatch
                </Button>
              )}
              <Button type="button" variant="secondary" onClick={() => { close(); setMaintTarget(a); }}>
                <Wrench className="h-3.5 w-3.5" /> Logs
              </Button>
              <Button type="button" variant="secondary" onClick={() => { close(); openEdit(a); }}>
                <Edit2 className="h-3.5 w-3.5" /> Edit
              </Button>
            </div>
          </div>
        )}
      />

      {open && (
        <QuickModal title={editing ? `Edit Ambulance — ${editing.plateNumber}` : 'Add Ambulance'} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">Plate Number</label><Input required value={form.plateNumber} onChange={(e) => setForm({ ...form, plateNumber: e.target.value })} placeholder="DHA-AMB-105" /></div>
              <div>
                <label className="block text-xs font-medium mb-1">Vehicle Type</label>
                <Select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
                  <option value="ALS">ALS (Advanced Life Support)</option>
                  <option value="BLS">BLS (Basic Life Support)</option>
                  <option value="ICU">ICU Mobile</option>
                  <option value="NEONATAL">Neonatal</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">Driver Name</label><Input value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium mb-1">Driver Phone</label><Input value={form.driverPhone} onChange={(e) => setForm({ ...form, driverPhone: e.target.value })} placeholder="+8801711-000000" /></div>
            </div>
            <div><label className="block text-xs font-medium mb-1">Assigned Paramedic</label><Input value={form.paramedicName} onChange={(e) => setForm({ ...form, paramedicName: e.target.value })} /></div>
            <PhotoUploader
              category="ambulances"
              label="Ambulance Photo (optional)"
              shape="rounded"
              compact
              enableCamera
              value={form.photoUrl}
              onChange={(url) => setForm((f) => ({ ...f, photoUrl: url ?? '' }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Vehicle</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {dispatchTarget && (
        <QuickModal title={`Dispatch ${dispatchTarget.plateNumber}`} onClose={() => setDispatchTarget(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              statusMut.mutate({
                id: dispatchTarget.id,
                status: 'DISPATCHED',
                activeTrip: { ...tripForm, dispatchTime: new Date().toISOString() },
              });
            }}
          >
            <div><label className="block text-xs font-medium mb-1">Patient Name</label><Input required value={tripForm.patientName} onChange={(e) => setTripForm({ ...tripForm, patientName: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">Pickup Location</label><Input required value={tripForm.pickup} onChange={(e) => setTripForm({ ...tripForm, pickup: e.target.value })} placeholder="Road / Sector" /></div>
              <div><label className="block text-xs font-medium mb-1">Destination</label><Input required value={tripForm.destination} onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">ETA</label><Input value={tripForm.eta} onChange={(e) => setTripForm({ ...tripForm, eta: e.target.value })} placeholder="12 mins" /></div>
              <div><label className="block text-xs font-medium mb-1">Paramedic Onboard</label><Input value={tripForm.paramedic} onChange={(e) => setTripForm({ ...tripForm, paramedic: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDispatchTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={statusMut.isPending}>Confirm Dispatch</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {maintTarget && (
        <QuickModal title={`Maintenance Log — ${maintTarget.plateNumber}`} onClose={() => setMaintTarget(null)} size="lg">
          <div className="space-y-4">
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {(maintTarget.maintenanceLog ?? []).length === 0 ? (
                <p className="text-xs opacity-55">No service entries logged yet.</p>
              ) : (
                maintTarget.maintenanceLog.map((entry: any, idx: number) => (
                  <div key={idx} className="rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 text-xs flex justify-between gap-2">
                    <div>
                      <p className="font-semibold">{entry.type}</p>
                      <p className="opacity-70">{entry.notes}</p>
                      <p className="opacity-50 mt-0.5">{fmtDateOnly(entry.date)}</p>
                    </div>
                    {entry.cost !== undefined && (
                      <span className="font-mono font-semibold text-emerald-700 whitespace-nowrap">{fmtCurrency(Number(entry.cost))}</span>
                    )}
                  </div>
                ))
              )}
            </div>
            <form className="space-y-3 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10 pt-3" onSubmit={(e) => { e.preventDefault(); maintMut.mutate(); }}>
              <p className="text-xs font-semibold uppercase opacity-60">Add Service Entry</p>
              <div className="grid grid-cols-3 gap-2">
                <Input type="date" value={maintForm.date} onChange={(e) => setMaintForm({ ...maintForm, date: e.target.value })} />
                <Select required value={maintForm.type} onChange={(e) => setMaintForm({ ...maintForm, type: e.target.value })}>
                  {sortByNameAsc(['Breakdown Repair', 'Diagnostic Check', 'Equipment Calibration', 'Oxygen Refill', 'Routine Service', 'Tire & Brake Service']).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </Select>
                <Input type="number" min={0} placeholder="Cost (৳)" value={maintForm.cost} onChange={(e) => setMaintForm({ ...maintForm, cost: e.target.value })} />
              </div>
              <Input required placeholder="Work performed / notes" value={maintForm.notes} onChange={(e) => setMaintForm({ ...maintForm, notes: e.target.value })} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setMaintTarget(null)}>Close</Button>
                <Button type="submit" disabled={maintMut.isPending}>Log Maintenance</Button>
              </div>
            </form>
          </div>
        </QuickModal>
      )}

      {photoPreview && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setPhotoPreview(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-[#1D2334] rounded-[20px] border border-[#232A3F]/15 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#232A3F]/10">
              <h3 className="font-semibold truncate">{photoPreview.title}</h3>
              <button type="button" onClick={() => setPhotoPreview(null)} className="p-1 rounded-full hover:bg-[#F6F3EC] dark:hover:bg-[#141824]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-[#F6F3EC] dark:bg-[#141824] rounded-xl p-2">
              <img src={photoPreview.url} alt={photoPreview.title} referrerPolicy="no-referrer" className="max-h-[70vh] w-auto object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
