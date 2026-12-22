import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowRightLeft, Box, Calendar, FileDown, Landmark, Pencil, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select, TableSkeleton } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { downloadCsvFile, fmtCurrency, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { ASSET_CATEGORIES } from '../../lib/options';

const EMPTY = {
  assetTag: '',
  name: '',
  category: 'Medical Imaging',
  purchaseCost: '',
  purchaseDate: new Date().toISOString().slice(0, 10),
  depreciation: '0',
  status: 'ACTIVE',
  method: 'STRAIGHT_LINE',
  usefulLifeYears: '10',
  salvageValue: '0',
  department: 'Radiology',
  location: 'Main Building',
  serialNumber: '',
  warrantyExpiry: '',
  photoUrl: '',
};

export function FixedAssetsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [schedAsset, setSchedAsset] = useState<any | null>(null);
  const [transferAsset, setTransferAsset] = useState<any | null>(null);
  const [transferForm, setTransferForm] = useState({ department: '', location: '', status: 'ACTIVE' });
  const [delTarget, setDelTarget] = useState<any | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ title: string; url: string } | null>(null);

  const { data: assets = [], isLoading } = useQuery<any[]>({ queryKey: ['enterprise', 'fixed-assets'], queryFn: () => apiFetch('/enterprise/fixed-assets') });
  const { data: departments = [] } = useQuery<any[]>({ queryKey: ['departments'], queryFn: () => apiFetch('/departments') });
  const sortedDepartments = useMemo(() => sortByNameAsc(departments, (d: any) => d.name ?? ''), [departments]);
  const categoryOptions = useMemo(
    () => sortByNameAsc(Array.from(new Set([...ASSET_CATEGORIES, ...(form.category ? [form.category] : [])]))),
    [form.category],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (statusFilter && a.status !== statusFilter) return false;
      if (!q) return true;
      return `${a.assetTag} ${a.name} ${a.category} ${a.department ?? ''} ${a.location ?? ''} ${a.serialNumber ?? ''}`.toLowerCase().includes(q);
    });
  }, [assets, search, statusFilter]);

  const kpis = useMemo(() => {
    const grossCost = assets.reduce((s, a) => s + Number(a.purchaseCost), 0);
    const accumDep = assets.reduce((s, a) => s + Number(a.depreciation), 0);
    const nbv = assets.reduce((s, a) => s + Number(a.netBookValue ?? a.purchaseCost - a.depreciation), 0);
    const activeCount = assets.filter((a) => a.status === 'ACTIVE').length;
    return { count: assets.length, activeCount, grossCost, accumDep, nbv };
  }, [assets]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'fixed-assets'] });

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/enterprise/fixed-assets/${editing.id}` : '/enterprise/fixed-assets', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...form, photoUrl: form.photoUrl.trim() || null }),
      }),
    onSuccess: () => { invalidate(); toast.success(editing ? 'Asset updated' : 'Fixed asset registered'); setModalOpen(false); setEditing(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const transferMut = useMutation({
    mutationFn: () =>
      apiFetch(`/enterprise/fixed-assets/${transferAsset.id}`, {
        method: 'PATCH',
        body: JSON.stringify(transferForm),
      }),
    onSuccess: () => { invalidate(); toast.success('Asset updated / transferred'); setTransferAsset(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/enterprise/fixed-assets/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Asset deleted'); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleExport = () => {
    downloadCsvFile(
      'fixed-assets.csv',
      ['Asset Tag', 'Name', 'Category', 'Department', 'Location', 'Serial #', 'Purchase Date', 'Cost (৳)', 'Accum. Dep (৳)', 'NBV (৳)', 'Method', 'Useful Life', 'Salvage (৳)', 'Warranty', 'Status'],
      filtered.map((a) => [a.assetTag, a.name, a.category, a.department, a.location, a.serialNumber, fmtDateOnly(a.purchaseDate), Number(a.purchaseCost).toFixed(2), Number(a.depreciation).toFixed(2), Number(a.netBookValue).toFixed(2), fmtEnum(a.method), `${a.usefulLifeYears} yrs`, Number(a.salvageValue).toFixed(2), a.warrantyExpiry ? fmtDateOnly(a.warrantyExpiry) : '', a.status]),
    );
  };

  const statusTone = (s: string) => (s === 'ACTIVE' ? 'emerald' : s === 'DISPOSED' ? 'rose' : s === 'MAINTENANCE' ? 'amber' : 'blue');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Fixed Assets</h1>
          <p className="text-sm text-slate-500">Capital asset register, Net Book Value, depreciation schedules, transfers, and disposals.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleExport}><FileDown className="h-4 w-4" /> Export CSV</Button>
          <Button onClick={() => { setEditing(null); setForm(EMPTY); setModalOpen(true); }}><Plus className="h-4 w-4" /> Add Asset</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          title="Total Assets"
          value={kpis.count}
          icon={Box}
          tone="sky"
          loading={isLoading}
          subtitle={`${kpis.activeCount} active in service`}
          progress={kpis.count > 0 ? Math.round((kpis.activeCount / kpis.count) * 100) : 0}
          trendIcon="none"
          onClick={() => setStatusFilter('')}
        />
        <KpiCard
          title="Gross Acquisition Cost"
          value={fmtCurrency(kpis.grossCost)}
          icon={Landmark}
          tone="aqua"
          loading={isLoading}
          subtitle="Original purchase value"
          trendIcon="none"
        />
        <KpiCard
          title="Accum. Depreciation"
          value={fmtCurrency(kpis.accumDep)}
          icon={Archive}
          tone="butter"
          loading={isLoading}
          subtitle={kpis.grossCost > 0 ? `${Math.round((kpis.accumDep / kpis.grossCost) * 100)}% depreciated` : 'Straight-line basis'}
          progress={kpis.grossCost > 0 ? Math.round((kpis.accumDep / kpis.grossCost) * 100) : 0}
          trendIcon="down"
        />
        <KpiCard
          title="Total Net Book Value"
          value={fmtCurrency(kpis.nbv)}
          icon={Wallet}
          tone="lime"
          loading={isLoading}
          subtitle="Current carrying value"
          trendIcon="none"
        />
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tag, name, serial, department..." className="pl-8" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
            <option value="">All Statuses</option>
            {sortByNameAsc(['ACTIVE', 'DISPOSED', 'MAINTENANCE', 'TRANSFERRED'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <TableSkeleton rows={5} cols={5} /> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead><tr className="border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900"><th className="px-3 py-2.5">Asset</th><th className="px-3 py-2.5">Dept / Location</th><th className="px-3 py-2.5">Serial / Warranty</th><th className="px-3 py-2.5 text-right">Cost / NBV</th><th className="px-3 py-2.5">Depreciation Terms</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5 text-right">Actions</th></tr></thead>
              <tbody>
                {filtered.map((a) => (
                  <tr key={a.id} className="border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8/70 align-top">
                    <td className="px-3 py-2.5">
                      <div className="flex items-start gap-2.5">
                        {a.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => setPhotoPreview({ title: a.name, url: a.photoUrl })}
                            className="shrink-0 rounded-lg overflow-hidden hover:ring-2 hover:ring-teal-500 transition"
                            title="Preview asset photo"
                          >
                            <Avatar src={a.photoUrl} name={a.name} size="sm" shape="rounded" />
                          </button>
                        ) : (
                          <Avatar src={null} name={a.name} size="sm" shape="rounded" />
                        )}
                        <div>
                          <div className="font-medium">{a.name}</div>
                          <div className="text-xs text-slate-500">{a.category} • {fmtDateOnly(a.purchaseDate)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div className="font-medium">{a.department ?? '—'}</div>
                      <div className="text-slate-500">{a.location ?? '—'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div className="font-mono">{a.serialNumber ?? '—'}</div>
                      <div className="text-slate-500">War: {a.warrantyExpiry ? fmtDateOnly(a.warrantyExpiry) : 'N/A'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="text-xs text-slate-500">{fmtCurrency(Number(a.purchaseCost))}</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">NBV {fmtCurrency(Number(a.netBookValue))}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{fmtEnum(a.method)} • {a.usefulLifeYears} yrs</div>
                      <div className="text-slate-500">Salvage: {fmtCurrency(Number(a.salvageValue))}</div>
                    </td>
                    <td className="px-3 py-2.5"><Badge tone={statusTone(a.status)}>{fmtEnum(a.status)}</Badge></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => setSchedAsset(a)} title="Depreciation schedule"><Calendar className="h-3.5 w-3.5" /> Schedule</Button>
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setTransferAsset(a); setTransferForm({ department: a.department ?? '', location: a.location ?? '', status: a.status }); }} title="Transfer / Dispose"><ArrowRightLeft className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditing(a); setForm({ assetTag: a.assetTag, name: a.name, category: a.category, purchaseCost: String(a.purchaseCost), purchaseDate: String(a.purchaseDate).slice(0, 10), depreciation: String(a.depreciation), status: a.status, method: a.method, usefulLifeYears: String(a.usefulLifeYears), salvageValue: String(a.salvageValue), department: a.department ?? '', location: a.location ?? '', serialNumber: a.serialNumber ?? '', warrantyExpiry: a.warrantyExpiry ? String(a.warrantyExpiry).slice(0, 10) : '', photoUrl: a.photoUrl ?? '' }); setModalOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => setDelTarget(a)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-sm text-slate-400">No fixed assets match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? `Edit Fixed Asset — ${editing.assetTag}` : 'Register Fixed Asset'} size="lg" onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Asset Tag *</label><Input required disabled={Boolean(editing)} value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} placeholder="FA-2026-003" /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Asset Name *</label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {categoryOptions.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Serial #</label><Input value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Department</label><Select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}><option value="">Select...</option>{sortedDepartments.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}</Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Location</label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Purchase Cost (৳) *</label><Input required type="number" step="0.01" min={0} value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Purchase Date *</label><Input required type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Depreciation Method</label>
                <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                  {sortByNameAsc(
                    [
                      { value: 'DECLINING_BALANCE', label: 'Declining Balance (2x)' },
                      { value: 'STRAIGHT_LINE', label: 'Straight Line' },
                    ],
                    (o) => o.label,
                  ).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Useful Life (Years)</label><Input type="number" min={1} max={50} value={form.usefulLifeYears} onChange={(e) => setForm({ ...form, usefulLifeYears: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Salvage Value (৳)</label><Input type="number" step="0.01" min={0} value={form.salvageValue} onChange={(e) => setForm({ ...form, salvageValue: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Warranty Expiry</label><Input type="date" value={form.warrantyExpiry} onChange={(e) => setForm({ ...form, warrantyExpiry: e.target.value })} /></div>
            </div>
            <PhotoUploader
              category="assets"
              label="Asset Photo (optional)"
              shape="rounded"
              compact
              enableCamera
              value={form.photoUrl}
              onChange={(url) => setForm((f) => ({ ...f, photoUrl: url ?? '' }))}
            />
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMut.isPending}>{editing ? 'Save Changes' : 'Register Asset'}</Button></div>
          </form>
        </QuickModal>
      )}

      {schedAsset && (
        <QuickModal title={`Depreciation Schedule — ${schedAsset.name}`} size="lg" onClose={() => setSchedAsset(null)}>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-slate-900 p-3 rounded-lg">
              <div><span className="text-slate-500">Method:</span> <strong>{fmtEnum(schedAsset.method)}</strong></div>
              <div><span className="text-slate-500">Useful Life:</span> <strong>{schedAsset.usefulLifeYears} yrs</strong></div>
              <div><span className="text-slate-500">Salvage:</span> <strong>{fmtCurrency(Number(schedAsset.salvageValue))}</strong></div>
            </div>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead><tr className="border-b border-[#232A3F]/12 dark:border-[#EEF0F6]/12 text-slate-500"><th className="py-2 text-left">Year</th><th className="py-2 text-right">Opening NBV</th><th className="py-2 text-right">Annual Dep.</th><th className="py-2 text-right">Accumulated</th><th className="py-2 text-right">Closing NBV</th></tr></thead>
                <tbody>
                  {(schedAsset.schedule ?? []).map((row: any) => (
                    <tr key={row.year} className="border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8">
                      <td className="py-1.5 font-mono font-semibold">{row.year}</td>
                      <td className="py-1.5 text-right">{fmtCurrency(Number(row.openingNbv))}</td>
                      <td className="py-1.5 text-right text-amber-600">{fmtCurrency(Number(row.depreciation))}</td>
                      <td className="py-1.5 text-right">{fmtCurrency(Number(row.accumulated))}</td>
                      <td className="py-1.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">{fmtCurrency(Number(row.closingNbv))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </QuickModal>
      )}

      {transferAsset && (
        <QuickModal title={`Transfer / Dispose — ${transferAsset.assetTag}`} onClose={() => setTransferAsset(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); transferMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
              <Select value={transferForm.status} onChange={(e) => setTransferForm({ ...transferForm, status: e.target.value })}>
                {sortByNameAsc(['ACTIVE', 'DISPOSED', 'MAINTENANCE', 'TRANSFERRED'], fmtEnum).map((st) => (
                  <option key={st} value={st}>{fmtEnum(st)}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Assigned Department</label>
              <Select value={transferForm.department} onChange={(e) => setTransferForm({ ...transferForm, department: e.target.value })}>
                <option value="">Select department...</option>
                {sortedDepartments.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </Select>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Location / Room</label><Input value={transferForm.location} onChange={(e) => setTransferForm({ ...transferForm, location: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setTransferAsset(null)}>Cancel</Button><Button type="submit" disabled={transferMut.isPending}>Update Asset</Button></div>
          </form>
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Fixed Asset" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete <strong>{delTarget.name}</strong> ({delTarget.assetTag})?</p>
          <div className="flex justify-end gap-2 pt-4"><Button variant="secondary" onClick={() => setDelTarget(null)}>Cancel</Button><Button variant="danger" onClick={() => delMut.mutate(delTarget.id)}>Delete</Button></div>
        </QuickModal>
      )}

      {photoPreview && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setPhotoPreview(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-[#FFFFFF] dark:bg-[#1D2334] rounded-xl border border-[#232A3F]/12 dark:border-[#EEF0F6]/12 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
              <h3 className="font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate">{photoPreview.title}</h3>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-[#F6F3EC] dark:hover:bg-[#252D42]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-lg p-2">
              <img src={photoPreview.url} alt={photoPreview.title} referrerPolicy="no-referrer" className="max-h-[70vh] w-auto object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
