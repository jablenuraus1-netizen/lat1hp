import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Banknote, CalendarClock, PackageX, ShoppingCart, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtPlural } from '../../lib/utils';

export function InventoryPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'low' | 'expiring'>('low');
  const [poItem, setPoItem] = useState<any | null>(null);
  const [poForm, setPoForm] = useState({ supplierId: '', quantity: '', unitCost: '', notes: '' });
  const [adjustItem, setAdjustItem] = useState<any | null>(null);
  const [adjustForm, setAdjustForm] = useState({ quantity: '20', notes: '' });

  const { data: lowStock = [], isLoading: loadingLow, isError: errLow, refetch: refetchLow } = useQuery<any[]>({
    queryKey: ['inventory-low-stock'],
    queryFn: () => apiFetch('/inventory/low-stock'),
  });
  const { data: expiring = [], isLoading: loadingExp, isError: errExp, refetch: refetchExp } = useQuery<any[]>({
    queryKey: ['inventory-expiring'],
    queryFn: () => apiFetch('/inventory/expiring?days=120'),
  });
  const { data: suppliers = [] } = useQuery<any[]>({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch('/suppliers'),
  });

  const createPoMut = useMutation({
    mutationFn: () =>
      apiFetch('/suppliers/pos', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: poForm.supplierId,
          notes: poForm.notes || `Reorder from Inventory Alerts for ${poItem.name}`,
          items: [{ medicineId: poItem.id, quantity: Number(poForm.quantity), unitCost: Number(poForm.unitCost) }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      toast.success('Draft PO created — redirecting to Suppliers & POs');
      setPoItem(null);
      navigate('/suppliers');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch('/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: adjustItem.id,
          quantity: Number(adjustForm.quantity),
          notes: adjustForm.notes || 'Stock replenishment adjustment',
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-low-stock'] });
      qc.invalidateQueries({ queryKey: ['inventory-expiring'] });
      qc.invalidateQueries({ queryKey: ['pharmacy-medicines'] });
      toast.success('Inventory adjusted');
      setAdjustItem(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const outCount = lowStock.filter((m) => m.totalQty === 0).length;
    const onlyLowCount = lowStock.filter((m) => m.totalQty > 0).length;
    const estReorder = lowStock.reduce((s, m) => s + Number(m.suggestedReorderQty ?? 0) * Number(m.unitCost ?? 0), 0);
    const totalSuggestedUnits = lowStock.reduce((s, m) => s + Number(m.suggestedReorderQty ?? 0), 0);
    const outPct = lowStock.length > 0 ? Math.round((outCount / lowStock.length) * 100) : 0;
    const exp90Batches = expiring.filter((b) => b.daysLeft <= 90);
    const expCritical = exp90Batches.filter((b) => b.daysLeft <= 30).length;
    const expValue = exp90Batches.reduce((s, b) => s + Number(b.stockValue ?? 0), 0);
    const exp90 = exp90Batches.length;
    const exp90Meds = new Set(exp90Batches.map((b) => b.medicineId)).size;
    return {
      lowCount: onlyLowCount,
      outCount,
      outPct,
      totalAlerts: lowStock.length,
      exp90,
      expCritical,
      expValue,
      exp90Meds,
      estReorder,
      totalSuggestedUnits,
    };
  }, [lowStock, expiring]);

  const lowColumns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'name',
        label: 'Medicine',
        mobilePrimary: true,
        accessor: (m) => m.name,
        sortable: true,
        filterType: 'text',
        minWidth: 200,
        render: (m) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{m.name}</p>
            <p className="text-[11px] opacity-60">{m.category}</p>
          </div>
        ),
      },
      {
        id: 'totalQty',
        label: 'On Hand',
        accessor: (m) => m.totalQty,
        sortValue: (m) => Number(m.totalQty),
        sortable: true,
        align: 'right',
        width: 95,
        render: (m) => <span className="font-mono font-bold">{m.totalQty}</span>,
      },
      {
        id: 'reorderLevel',
        label: 'Reorder Lvl',
        accessor: (m) => m.reorderLevel,
        sortValue: (m) => Number(m.reorderLevel),
        sortable: true,
        align: 'right',
        width: 105,
        render: (m) => <span className="font-mono">{m.reorderLevel}</span>,
      },
      {
        id: 'deficit',
        label: 'Deficit',
        accessor: (m) => m.deficit,
        sortValue: (m) => Number(m.deficit),
        sortable: true,
        align: 'right',
        width: 90,
        render: (m) => <span className="font-mono text-rose-600">-{m.deficit}</span>,
      },
      {
        id: 'suggestedReorderQty',
        label: 'Suggested Qty',
        accessor: (m) => m.suggestedReorderQty,
        sortValue: (m) => Number(m.suggestedReorderQty),
        sortable: true,
        align: 'right',
        width: 120,
        render: (m) => <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{m.suggestedReorderQty}</span>,
      },
      {
        id: 'unitCost',
        label: 'Unit Cost',
        accessor: (m) => Number(m.unitCost),
        sortValue: (m) => Number(m.unitCost),
        sortable: true,
        align: 'right',
        width: 110,
        render: (m) => <span className="font-mono">{fmtCurrency(Number(m.unitCost))}</span>,
      },
      {
        id: 'status',
        label: 'Status',
        mobileSecondary: true,
        accessor: (m) => (m.totalQty === 0 ? 'Out of Stock' : 'Low Stock'),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Out of Stock', label: 'Out of Stock' },
          { value: 'Low Stock', label: 'Low Stock' },
        ],
        width: 125,
        render: (m) => <Badge tone={m.totalQty === 0 ? 'rose' : 'amber'}>{m.totalQty === 0 ? 'Out of Stock' : 'Low Stock'}</Badge>,
      },
    ],
    [],
  );

  const lowActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'adjust',
        label: 'Adjust',
        icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
        onClick: (m) => {
          setAdjustItem(m);
          setAdjustForm({ quantity: String(Math.max(10, m.deficit || 20)), notes: '' });
        },
      },
      {
        id: 'po',
        label: 'Create PO',
        variant: 'primary',
        icon: <ShoppingCart className="h-3.5 w-3.5" />,
        onClick: (m) => {
          setPoItem(m);
          setPoForm({
            supplierId: suppliers[0]?.id ?? '',
            quantity: String(m.suggestedReorderQty || m.reorderLevel || 50),
            unitCost: String(m.unitCost),
            notes: '',
          });
        },
      },
    ],
    [suppliers],
  );

  const expColumns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'medicine',
        label: 'Medicine',
        mobilePrimary: true,
        accessor: (b) => b.medicine?.name ?? '—',
        sortable: true,
        filterType: 'text',
        minWidth: 200,
        render: (b) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{b.medicine?.name}</p>
            <p className="text-[11px] opacity-60">{b.medicine?.category} · Batch {b.batchNumber}</p>
          </div>
        ),
      },
      {
        id: 'expiryDate',
        label: 'Expiry Date',
        accessor: (b) => b.expiryDate,
        sortValue: (b) => new Date(b.expiryDate).getTime(),
        sortable: true,
        filterType: 'dateRange',
        width: 130,
        render: (b) => <span className="text-xs whitespace-nowrap">{fmtDateOnly(b.expiryDate)}</span>,
      },
      {
        id: 'daysLeft',
        label: 'Days Left',
        accessor: (b) => b.daysLeft,
        sortValue: (b) => Number(b.daysLeft),
        sortable: true,
        align: 'right',
        width: 100,
        render: (b) => (
          <span className={`font-mono font-bold ${b.daysLeft < 0 ? 'text-rose-600' : b.daysLeft <= 30 ? 'text-orange-600' : 'text-amber-600'}`}>
            {b.daysLeft}d
          </span>
        ),
      },
      {
        id: 'quantity',
        label: 'Qty',
        accessor: (b) => b.quantity,
        sortValue: (b) => Number(b.quantity),
        sortable: true,
        align: 'right',
        width: 85,
        render: (b) => <span className="font-mono">{b.quantity}</span>,
      },
      {
        id: 'stockValue',
        label: 'Stock Value',
        accessor: (b) => Number(b.stockValue),
        sortValue: (b) => Number(b.stockValue),
        sortable: true,
        align: 'right',
        width: 120,
        render: (b) => <span className="font-mono">{fmtCurrency(Number(b.stockValue))}</span>,
      },
      {
        id: 'status',
        label: 'Status',
        mobileSecondary: true,
        accessor: (b) => fmtEnum(b.status),
        sortable: true,
        filterType: 'select',
        filterOptions: Array.from(new Set(expiring.map((b) => fmtEnum(b.status)))).map((v) => ({ value: v, label: v })),
        width: 120,
        render: (b) => <Badge tone={b.status === 'EXPIRED' || b.status === 'CRITICAL' ? 'rose' : 'amber'}>{fmtEnum(b.status)}</Badge>,
      },
    ],
    [expiring],
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Inventory Alerts</h1>
        <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
          Monitor low/out-of-stock deficits, near-expiry FEFO batches, and create reorder POs in one click.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="butter"
          title="Low Stock Items"
          value={kpis.lowCount}
          icon={AlertTriangle}
          meta={`Total alerts: ${kpis.totalAlerts} (${kpis.lowCount} low · ${kpis.outCount} out)`}
          subtitle="Below reorder threshold"
          badge={
            kpis.lowCount > 0
              ? { tone: 'warning', label: 'Reorder Soon' }
              : { tone: 'ok', label: 'Healthy' }
          }
          onClick={() => setTab('low')}
          trendIcon="none"
          loading={loadingLow}
        />
        <KpiCard
          tone="sky"
          title="Out of Stock"
          value={kpis.outCount}
          icon={PackageX}
          progress={kpis.outPct}
          progressLabel={`${kpis.outPct}% of total alerts`}
          subtitle="Zero units on hand"
          badge={
            kpis.outCount > 0
              ? { tone: 'critical', label: 'Critical Deficit' }
              : { tone: 'ok', label: 'None Out' }
          }
          onClick={() => setTab('low')}
          trendIcon="none"
          loading={loadingLow}
        />
        <KpiCard
          tone="lime"
          title="Expiring ≤ 90d"
          value={kpis.exp90}
          icon={CalendarClock}
          meta={kpis.expValue > 0 ? `At risk ${fmtCurrency(kpis.expValue)}` : 'No value at risk'}
          subtitle={`${fmtPlural(kpis.exp90, 'batch', 'batches')} (${fmtPlural(kpis.exp90Meds, 'med', 'meds')})`}
          badge={
            kpis.expCritical > 0
              ? { tone: 'critical', label: `${kpis.expCritical} ≤ 30d` }
              : kpis.exp90 > 0
                ? { tone: 'warning', label: 'Watchlist' }
                : { tone: 'ok', label: 'Clear' }
          }
          onClick={() => setTab('expiring')}
          trendIcon="none"
          loading={loadingExp}
        />
        <KpiCard
          tone="aqua"
          title="Est. Reorder Value"
          value={fmtCurrency(kpis.estReorder)}
          icon={Banknote}
          meta={`Across ${fmtPlural(kpis.totalAlerts, 'SKU', 'SKUs')}`}
          subtitle={`${kpis.totalSuggestedUnits.toLocaleString()} suggested units`}
          trendIcon="activity"
          loading={loadingLow}
        />
      </div>

      <div className="inline-flex rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#1D2334] p-1">
        <button
          type="button"
          onClick={() => setTab('low')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-full transition ${
            tab === 'low' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
          }`}
        >
          Low &amp; Out-of-Stock ({lowStock.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('expiring')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-full transition ${
            tab === 'expiring' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
          }`}
        >
          Expiring Batches ({expiring.length})
        </button>
      </div>

      {tab === 'low' ? (
        <MasterTable
          tableId="inventory-low"
          persistInUrl={false}
          data={lowStock}
          columns={lowColumns}
          loading={loadingLow}
          error={errLow ? 'Failed to load stock alerts' : null}
          onRetry={() => refetchLow()}
          searchPlaceholder="Search code, medicine, category..."
          searchFields={(m) => `${m.code} ${m.name} ${m.genericName ?? ''} ${m.category ?? ''}`}
          rowActions={lowActions}
          initialSort={[{ id: 'totalQty', dir: 'asc' }]}
          itemLabel={['alert', 'alerts']}
          exportFilename="evercare-low-stock"
        />
      ) : (
        <MasterTable
          tableId="inventory-expiring"
          persistInUrl={false}
          data={expiring}
          columns={expColumns}
          loading={loadingExp}
          error={errExp ? 'Failed to load expiring batches' : null}
          onRetry={() => refetchExp()}
          searchPlaceholder="Search batch, medicine, category..."
          searchFields={(b) => `${b.batchNumber} ${b.medicine?.name ?? ''} ${b.medicine?.code ?? ''} ${b.medicine?.category ?? ''}`}
          initialSort={[{ id: 'daysLeft', dir: 'asc' }]}
          itemLabel={['batch', 'batches']}
          exportFilename="evercare-expiring-batches"
        />
      )}

      {poItem && (
        <QuickModal title={`Create Reorder PO — ${poItem.name}`} onClose={() => setPoItem(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createPoMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium opacity-75 mb-1">Supplier *</label>
              <SearchableSelect
                required
                value={poForm.supplierId}
                onChange={(v) => setPoForm({ ...poForm, supplierId: v })}
                options={suppliers.map((s: any) => ({ value: s.id, label: s.name, sublabel: s.phone ?? s.contact ?? undefined }))}
                placeholder="Select supplier..."
                searchPlaceholder="Search supplier..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium opacity-75 mb-1">Quantity *</label><Input required type="number" min={1} value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Unit Cost (৳) *</label><Input required type="number" step="0.01" min={0} value={poForm.unitCost} onChange={(e) => setPoForm({ ...poForm, unitCost: e.target.value })} /></div>
            </div>
            <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-2.5 text-xs flex justify-between">
              <span>Estimated PO Total</span>
              <strong className="font-mono">{fmtCurrency(Number(poForm.quantity || 0) * Number(poForm.unitCost || 0))}</strong>
            </div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Notes</label><Input value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPoItem(null)}>Cancel</Button>
              <Button type="submit" disabled={createPoMut.isPending}>{createPoMut.isPending ? 'Creating...' : 'Create Draft PO'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {adjustItem && (
        <QuickModal title={`Adjust Stock — ${adjustItem.name}`} onClose={() => setAdjustItem(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); adjustMut.mutate(); }}>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Quantity Change</label><Input required type="number" value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} /></div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Notes</label><Input value={adjustForm.notes} onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdjustItem(null)}>Cancel</Button>
              <Button type="submit" disabled={adjustMut.isPending}>Apply</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
