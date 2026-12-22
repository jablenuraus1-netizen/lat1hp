import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  PackagePlus,
  Pencil,
  Pill,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input, Select } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtCurrency, fmtDateOnly, fmtDateTime, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { MEDICATION_CATEGORIES } from '../../lib/options';

const DOSAGE_FORMS = ['Capsule', 'Drops', 'Inhaler', 'Injection', 'Ointment', 'Powder', 'Solution', 'Syrup', 'Tablet'];

const EMPTY_MED = {
  code: '',
  name: '',
  genericName: '',
  category: 'Antibiotics',
  dosageForm: 'Tablet',
  strength: '500mg',
  manufacturer: '',
  unitPrice: '5',
  reorderLevel: '50',
  interactions: '',
};

export function PharmacyPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'medicines' | 'movements'>('medicines');
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<any | null>(null);
  const [medForm, setMedForm] = useState(EMPTY_MED);
  const [batchMed, setBatchMed] = useState<any | null>(null);
  const [batchForm, setBatchForm] = useState({ batchNumber: '', quantity: '100', costPrice: '2.50', expiryDate: '' });
  const [dispenseMed, setDispenseMed] = useState<any | null>(null);
  const [dispenseForm, setDispenseForm] = useState({ quantity: '1', reference: '', notes: '' });
  const [adjustMed, setAdjustMed] = useState<any | null>(null);
  const [adjustForm, setAdjustForm] = useState({ quantity: '0', notes: '' });

  const { data: medicines = [], isLoading, isError, error, refetch } = useQuery<any[]>({
    queryKey: ['pharmacy-medicines'],
    queryFn: () => apiFetch('/pharmacy/medicines'),
  });
  const { data: movements = [], isLoading: loadingMovements } = useQuery<any[]>({
    queryKey: ['pharmacy-movements'],
    queryFn: () => apiFetch('/pharmacy/movements'),
  });
  const { data: expiringBatches = [] } = useQuery<any[]>({
    queryKey: ['inventory-expiring'],
    queryFn: () => apiFetch('/inventory/expiring?days=120'),
  });

  const enriched = useMemo(() => {
    const now = Date.now();
    return medicines.map((m) => {
      const batches = [...(m.batches ?? [])].sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
      const totalQty = batches.reduce((s, b) => s + Number(b.quantity), 0);
      const earliest = batches.find((b) => b.quantity > 0) ?? null;
      const daysToExpiry = earliest ? Math.ceil((new Date(earliest.expiryDate).getTime() - now) / 86400000) : null;
      const stockState = totalQty === 0 ? 'Out of Stock' : totalQty <= m.reorderLevel ? 'Low Stock' : 'In Stock';
      return { ...m, batches, totalQty, earliest, daysToExpiry, stockState };
    });
  }, [medicines]);

  const categories = useMemo(() => sortByNameAsc(Array.from(new Set(enriched.map((m) => m.category).filter(Boolean)))), [enriched]);

  const kpis = useMemo(() => {
    const totalUnits = enriched.reduce((s, m) => s + m.totalQty, 0);
    const totalBatches = enriched.reduce((s, m) => s + m.batches.length, 0);
    const stockValue = enriched.reduce((s, m) => s + m.totalQty * Number(m.unitPrice ?? 0), 0);
    const avgPrice = enriched.length > 0 ? enriched.reduce((s, m) => s + Number(m.unitPrice ?? 0), 0) / enriched.length : 0;
    const outOfStock = enriched.filter((m) => m.totalQty === 0).length;
    const lowOnly = enriched.filter((m) => m.totalQty > 0 && m.totalQty <= m.reorderLevel).length;
    const lowStock = outOfStock + lowOnly;
    const inStock = enriched.length - lowStock;
    const healthyPct = enriched.length > 0 ? Math.round((inStock / enriched.length) * 100) : 0;
    const exp90Batches = expiringBatches.filter((b: any) => b.daysLeft <= 90);
    const exp30 = exp90Batches.filter((b: any) => b.daysLeft <= 30).length;
    const expiringSoon = exp90Batches.length;
    const expiringMeds = new Set(exp90Batches.map((b: any) => b.medicineId)).size;
    return {
      count: enriched.length,
      totalUnits,
      totalBatches,
      stockValue,
      avgPrice,
      outOfStock,
      lowOnly,
      lowStock,
      inStock,
      healthyPct,
      exp30,
      expiringSoon,
      expiringMeds,
    };
  }, [enriched, expiringBatches]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['pharmacy-medicines'] });
    qc.invalidateQueries({ queryKey: ['pharmacy-movements'] });
    qc.invalidateQueries({ queryKey: ['inventory-low-stock'] });
    qc.invalidateQueries({ queryKey: ['inventory-expiring'] });
  };

  const saveMedMut = useMutation({
    mutationFn: () =>
      apiFetch(editingMed ? `/pharmacy/medicines/${editingMed.id}` : '/pharmacy/medicines', {
        method: editingMed ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...medForm, unitPrice: Number(medForm.unitPrice), reorderLevel: Number(medForm.reorderLevel) }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success(editingMed ? 'Medicine updated' : 'Medicine added to catalog');
      setMedModalOpen(false);
      setEditingMed(null);
      setMedForm(EMPTY_MED);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMedMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/pharmacy/medicines/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidate();
      toast.success('Medicine removed');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const batchMut = useMutation({
    mutationFn: () =>
      apiFetch('/pharmacy/batches', {
        method: 'POST',
        body: JSON.stringify({ ...batchForm, medicineId: batchMed.id, quantity: Number(batchForm.quantity), costPrice: Number(batchForm.costPrice) }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Batch received');
      setBatchMed(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dispenseMut = useMutation({
    mutationFn: () =>
      apiFetch('/pharmacy/dispense', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: dispenseMed.id,
          quantity: Number(dispenseForm.quantity),
          reference: dispenseForm.reference || undefined,
          notes: dispenseForm.notes || undefined,
        }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Dispensed via FEFO');
      setDispenseMed(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch('/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: adjustMed.id,
          quantity: Number(adjustForm.quantity),
          notes: adjustForm.notes || 'Manual stock adjustment',
        }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Stock adjusted');
      setAdjustMed(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const batchBadge = (expiryDate: string) => {
    const days = Math.ceil((new Date(expiryDate).getTime() - Date.now()) / 86400000);
    if (days < 0) return <Badge tone="rose">Expired</Badge>;
    if (days <= 30) return <Badge tone="rose">Critical ({days}d)</Badge>;
    if (days <= 90) return <Badge tone="amber">Expiring ({days}d)</Badge>;
    return <Badge tone="emerald">OK ({days}d)</Badge>;
  };

  const medColumns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'name',
        label: 'Medicine',
        mobilePrimary: true,
        accessor: (m) => m.name,
        sortable: true,
        filterType: 'text',
        minWidth: 230,
        render: (m) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
              {m.name} <span className="text-xs font-normal opacity-60">({m.strength})</span>
            </p>
            <p className="text-[11px] opacity-60">{m.genericName} • {m.dosageForm}</p>
          </div>
        ),
      },
      {
        id: 'category',
        label: 'Category',
        mobileSecondary: true,
        accessor: (m) => m.category,
        sortable: true,
        filterType: 'select',
        filterOptions: categories.map((c) => ({ value: c, label: c })),
        minWidth: 135,
      },
      {
        id: 'unitPrice',
        label: 'Unit Price',
        accessor: (m) => Number(m.unitPrice),
        sortValue: (m) => Number(m.unitPrice),
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 110,
        render: (m) => <span className="font-mono">{fmtCurrency(Number(m.unitPrice))}</span>,
      },
      {
        id: 'totalQty',
        label: 'Stock / Reorder',
        accessor: (m) => m.totalQty,
        sortValue: (m) => m.totalQty,
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 130,
        render: (m) => (
          <Badge tone={m.totalQty === 0 ? 'rose' : m.totalQty <= m.reorderLevel ? 'amber' : 'emerald'}>
            {m.totalQty} / {m.reorderLevel}
          </Badge>
        ),
      },
      {
        id: 'stockState',
        label: 'State',
        accessor: (m) => m.stockState,
        filterType: 'select',
        filterOptions: [
          { value: 'In Stock', label: 'In Stock' },
          { value: 'Low Stock', label: 'Low Stock' },
          { value: 'Out of Stock', label: 'Out of Stock' },
        ],
        defaultHidden: true,
      },
      {
        id: 'nextExpiry',
        label: 'Next Expiry (FEFO)',
        accessor: (m) => (m.earliest ? m.earliest.expiryDate : ''),
        sortValue: (m) => (m.earliest ? new Date(m.earliest.expiryDate).getTime() : Number.MAX_SAFE_INTEGER),
        sortable: true,
        minWidth: 175,
        render: (m) =>
          m.totalQty === 0 ? (
            <span className="text-xs opacity-50">Out of stock</span>
          ) : m.earliest ? (
            <div className="flex items-center gap-1.5 text-xs whitespace-nowrap">
              <span>{fmtDateOnly(m.earliest.expiryDate)}</span>
              {batchBadge(m.earliest.expiryDate)}
            </div>
          ) : (
            <span className="text-xs opacity-50">No batches</span>
          ),
      },
      {
        id: 'batches',
        label: 'Batches',
        accessor: (m) => m.batches.length,
        sortValue: (m) => m.batches.length,
        sortable: true,
        align: 'right',
        width: 90,
        render: (m) => <span className="font-mono text-xs">{m.batches.length}</span>,
      },
    ],
    [categories],
  );

  const medActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'dispense',
        label: 'Dispense',
        variant: 'primary',
        hidden: (m) => m.totalQty <= 0,
        onClick: (m) => {
          setDispenseMed(m);
          setDispenseForm({ quantity: '1', reference: '', notes: '' });
        },
      },
      {
        id: 'batch',
        label: 'Receive',
        icon: <PackagePlus className="h-3.5 w-3.5" />,
        onClick: (m) => {
          setBatchMed(m);
          setBatchForm({
            batchNumber: `B-${Date.now().toString().slice(-5)}`,
            quantity: '100',
            costPrice: String((Number(m.unitPrice) * 0.6).toFixed(2)),
            expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
          });
        },
      },
      {
        id: 'adjust',
        label: 'Adjust',
        icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
        onClick: (m) => {
          setAdjustMed(m);
          setAdjustForm({ quantity: '10', notes: '' });
        },
      },
      {
        id: 'edit',
        label: 'Edit',
        icon: <Pencil className="h-3.5 w-3.5" />,
        onClick: (m) => {
          setEditingMed(m);
          setMedForm({
            code: m.code,
            name: m.name,
            genericName: m.genericName,
            category: m.category,
            dosageForm: m.dosageForm,
            strength: m.strength,
            manufacturer: m.manufacturer ?? '',
            unitPrice: String(m.unitPrice),
            reorderLevel: String(m.reorderLevel),
            interactions: m.interactions ?? '',
          });
          setMedModalOpen(true);
        },
      },
      {
        id: 'delete',
        label: 'Delete',
        variant: 'danger',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        confirmTitle: 'Remove Medicine',
        confirmMessage: (m) => `Remove ${m.name} (${m.code}) from the active pharmacy catalog?`,
        confirmLabel: 'Delete',
        onClick: (m) => deleteMedMut.mutate(m.id),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const mvColumns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'createdAt',
        label: 'Timestamp',
        accessor: (mv) => mv.createdAt,
        sortValue: (mv) => new Date(mv.createdAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        width: 165,
        render: (mv) => <span className="text-xs whitespace-nowrap">{fmtDateTime(mv.createdAt)}</span>,
      },
      {
        id: 'medicine',
        label: 'Medicine',
        mobilePrimary: true,
        accessor: (mv) => mv.medicine?.name ?? '—',
        sortable: true,
        filterType: 'text',
        minWidth: 190,
      },
      {
        id: 'type',
        label: 'Type',
        accessor: (mv) => fmtEnum(mv.type),
        sortable: true,
        filterType: 'select',
        filterOptions: ['In', 'Dispense', 'Out', 'Adjustment', 'Expired'].map((v) => ({ value: v, label: v })),
        width: 120,
        render: (mv) => (
          <Badge tone={mv.type === 'IN' ? 'emerald' : mv.type === 'DISPENSE' || mv.type === 'OUT' ? 'blue' : mv.type === 'EXPIRED' ? 'rose' : 'amber'}>
            {fmtEnum(mv.type)}
          </Badge>
        ),
      },
      {
        id: 'quantity',
        label: 'Qty',
        accessor: (mv) => mv.quantity,
        sortValue: (mv) => Number(mv.quantity),
        sortable: true,
        align: 'right',
        width: 90,
        render: (mv) => (
          <span className="font-mono font-semibold">
            {mv.quantity > 0 && mv.type === 'ADJUSTMENT' ? `+${mv.quantity}` : mv.quantity}
          </span>
        ),
      },
      {
        id: 'reference',
        label: 'Reference',
        accessor: (mv) => mv.reference ?? '—',
        width: 140,
        render: (mv) => <span className="font-mono text-xs">{mv.reference ?? '—'}</span>,
      },
      {
        id: 'notes',
        label: 'Notes',
        mobileSecondary: true,
        accessor: (mv) => mv.notes ?? '—',
        minWidth: 200,
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Pharmacy (FEFO)</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            First-Expired, First-Out batch inventory, dispensing, and stock movement ledger. Click any row to inspect FEFO batches.
          </p>
        </div>
        <Button onClick={() => { setEditingMed(null); setMedForm(EMPTY_MED); setMedModalOpen(true); }}>
          <Plus className="h-4 w-4" /> Add Medicine
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="sky"
          title="Catalog Items"
          value={kpis.count}
          icon={Pill}
          meta={`Avg ${fmtCurrency(kpis.avgPrice)} / unit`}
          subtitle={`${fmtPlural(categories.length, 'category', 'categories')} · ${kpis.inStock} healthy`}
          onClick={() => setTab('medicines')}
          loading={isLoading}
        />
        <KpiCard
          tone="aqua"
          title="Total Units"
          value={kpis.totalUnits.toLocaleString()}
          icon={Boxes}
          meta={`Retail value ${fmtCurrency(kpis.stockValue)}`}
          progress={kpis.healthyPct}
          progressLabel={`${kpis.healthyPct}% catalog stocked`}
          subtitle={fmtPlural(kpis.totalBatches, 'active batch', 'active batches')}
          onClick={() => setTab('movements')}
          loading={isLoading}
        />
        <KpiCard
          tone="butter"
          title="Low / Out of Stock"
          value={kpis.lowStock}
          icon={AlertTriangle}
          subtitle={`${kpis.lowOnly} low stock · ${kpis.outOfStock} out of stock`}
          badge={
            kpis.outOfStock > 0
              ? { tone: 'critical', label: `${kpis.outOfStock} Out` }
              : kpis.lowStock > 0
                ? { tone: 'warning', label: 'Reorder Soon' }
                : { tone: 'ok', label: 'Stocked' }
          }
          trendIcon="none"
          loading={isLoading}
        />
        <KpiCard
          tone="lime"
          title="Expiring ≤ 90d"
          value={kpis.expiringSoon}
          icon={CalendarClock}
          meta={kpis.exp30 > 0 ? `${kpis.exp30} critical ≤ 30d` : 'None expiring ≤ 30d'}
          subtitle={`${fmtPlural(kpis.expiringSoon, 'batch', 'batches')} (${fmtPlural(kpis.expiringMeds, 'med', 'meds')})`}
          badge={
            kpis.exp30 > 0
              ? { tone: 'critical', label: 'Critical Expiry' }
              : kpis.expiringSoon > 0
                ? { tone: 'warning', label: 'Watchlist' }
                : { tone: 'ok', label: 'Healthy' }
          }
          trendIcon="none"
          loading={isLoading}
        />
      </div>

      <div className="inline-flex rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#1D2334] p-1">
        <button
          type="button"
          onClick={() => setTab('medicines')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-full transition ${
            tab === 'medicines' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
          }`}
        >
          Medicines &amp; FEFO Batches ({enriched.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('movements')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-full transition ${
            tab === 'movements' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
          }`}
        >
          Stock Movements ({movements.length})
        </button>
      </div>

      {tab === 'medicines' ? (
        <MasterTable
          tableId="pharmacy-medicines"
          persistInUrl={false}
          data={enriched}
          columns={medColumns}
          loading={isLoading}
          error={isError ? (error as any)?.message || 'Failed to load medicines' : null}
          onRetry={() => refetch()}
          searchPlaceholder="Search medicine, generic, code, category, manufacturer..."
          searchFields={(m) => `${m.code} ${m.name} ${m.genericName} ${m.category} ${m.manufacturer ?? ''} ${m.dosageForm}`}
          rowActions={medActions}
          itemLabel={['medicine', 'medicines']}
          exportFilename="evercare-pharmacy-catalog"
          drawerTitle={(m) => `${m.name} (${m.strength})`}
          renderDrawer={(m, close) => (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <Badge tone={m.totalQty === 0 ? 'rose' : m.totalQty <= m.reorderLevel ? 'amber' : 'emerald'}>
                  {m.stockState} · {m.totalQty} / {m.reorderLevel}
                </Badge>
                <span className="font-mono opacity-65">{m.code}</span>
              </div>
              <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
                <div className="flex justify-between"><span className="opacity-60">Generic</span><span className="font-semibold">{m.genericName}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Category</span><span>{m.category}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Form / Strength</span><span>{m.dosageForm} · {m.strength}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Unit Price</span><span className="font-mono font-semibold">{fmtCurrency(Number(m.unitPrice))}</span></div>
                {m.manufacturer && <div className="flex justify-between"><span className="opacity-60">Manufacturer</span><span>{m.manufacturer}</span></div>}
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase opacity-60">
                  FEFO Batch Queue ({fmtPlural(m.batches.length, 'batch', 'batches')})
                </p>
                {m.batches.length === 0 ? (
                  <p className="opacity-55">No batches received yet.</p>
                ) : (
                  m.batches.map((b: any, idx: number) => (
                    <div key={b.id} className="rounded-[12px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-semibold">#{idx + 1} · {b.batchNumber}</p>
                        <p className="opacity-60">Exp: {fmtDateOnly(b.expiryDate)} · Cost {fmtCurrency(Number(b.costPrice))}</p>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="font-mono font-bold">{b.quantity} units</p>
                        {batchBadge(b.expiryDate)}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                {m.totalQty > 0 && (
                  <Button type="button" onClick={() => { close(); setDispenseMed(m); setDispenseForm({ quantity: '1', reference: '', notes: '' }); }}>
                    Dispense FEFO
                  </Button>
                )}
                <Button type="button" variant="secondary" onClick={() => {
                  close();
                  setBatchMed(m);
                  setBatchForm({
                    batchNumber: `B-${Date.now().toString().slice(-5)}`,
                    quantity: '100',
                    costPrice: String((Number(m.unitPrice) * 0.6).toFixed(2)),
                    expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
                  });
                }}>
                  <PackagePlus className="h-3.5 w-3.5" /> Receive Batch
                </Button>
              </div>
            </div>
          )}
        />
      ) : (
        <MasterTable
          tableId="pharmacy-movements"
          persistInUrl={false}
          data={movements}
          columns={mvColumns}
          loading={loadingMovements}
          searchPlaceholder="Search medicine, type, reference, notes..."
          searchFields={(mv) => `${mv.medicine?.name ?? ''} ${mv.medicine?.code ?? ''} ${mv.type} ${mv.reference ?? ''} ${mv.notes ?? ''}`}
          initialSort={[{ id: 'createdAt', dir: 'desc' }]}
          itemLabel={['movement', 'movements']}
          exportFilename="evercare-stock-movements"
        />
      )}

      {medModalOpen && (
        <QuickModal title={editingMed ? `Edit Medicine — ${editingMed.code}` : 'Add Medicine'} size="lg" onClose={() => setMedModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMedMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium opacity-75 mb-1">Brand / Name *</label><Input required value={medForm.name} onChange={(e) => setMedForm({ ...medForm, name: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Generic Name *</label><Input required value={medForm.genericName} onChange={(e) => setMedForm({ ...medForm, genericName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Code (optional auto)</label><Input value={medForm.code} disabled={Boolean(editingMed)} onChange={(e) => setMedForm({ ...medForm, code: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Category</label>
                <Select value={medForm.category} onChange={(e) => setMedForm({ ...medForm, category: e.target.value })}>
                  {sortByNameAsc(Array.from(new Set([...MEDICATION_CATEGORIES, ...(medForm.category ? [medForm.category] : [])]))).map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Dosage Form</label>
                <Select value={medForm.dosageForm} onChange={(e) => setMedForm({ ...medForm, dosageForm: e.target.value })}>
                  {sortByNameAsc(Array.from(new Set([...DOSAGE_FORMS, ...(medForm.dosageForm ? [medForm.dosageForm] : [])]))).map((df) => (
                    <option key={df} value={df}>{df}</option>
                  ))}
                </Select>
              </div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Strength</label><Input value={medForm.strength} onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Unit Price (৳)</label><Input type="number" step="0.01" min={0} value={medForm.unitPrice} onChange={(e) => setMedForm({ ...medForm, unitPrice: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Reorder Level</label><Input type="number" min={0} value={medForm.reorderLevel} onChange={(e) => setMedForm({ ...medForm, reorderLevel: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Manufacturer</label><Input value={medForm.manufacturer} onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setMedModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMedMut.isPending}>{saveMedMut.isPending ? 'Saving...' : editingMed ? 'Save Changes' : 'Add Medicine'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {batchMed && (
        <QuickModal title={`Receive Batch — ${batchMed.name}`} onClose={() => setBatchMed(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); batchMut.mutate(); }}>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Batch Number *</label><Input required value={batchForm.batchNumber} onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium opacity-75 mb-1">Quantity *</label><Input required type="number" min={1} value={batchForm.quantity} onChange={(e) => setBatchForm({ ...batchForm, quantity: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Unit Cost (৳)</label><Input required type="number" step="0.01" min={0} value={batchForm.costPrice} onChange={(e) => setBatchForm({ ...batchForm, costPrice: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Expiry Date *</label><Input required type="date" value={batchForm.expiryDate} onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setBatchMed(null)}>Cancel</Button>
              <Button type="submit" disabled={batchMut.isPending}>Receive Batch</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {dispenseMed && (
        <QuickModal title={`FEFO Dispense — ${dispenseMed.name}`} onClose={() => setDispenseMed(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); dispenseMut.mutate(); }}>
            <p className="text-xs opacity-75">Available stock: <strong>{fmtPlural(dispenseMed.totalQty, 'unit', 'units')}</strong>. Earliest-expiring batches are deducted first.</p>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Quantity *</label><Input required type="number" min={1} max={dispenseMed.totalQty} value={dispenseForm.quantity} onChange={(e) => setDispenseForm({ ...dispenseForm, quantity: e.target.value })} /></div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Prescription / Ref</label><Input value={dispenseForm.reference} onChange={(e) => setDispenseForm({ ...dispenseForm, reference: e.target.value })} placeholder="RX-..." /></div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Notes</label><Input value={dispenseForm.notes} onChange={(e) => setDispenseForm({ ...dispenseForm, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDispenseMed(null)}>Cancel</Button>
              <Button type="submit" disabled={dispenseMut.isPending}>Dispense Stock</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {adjustMed && (
        <QuickModal title={`Adjust Stock — ${adjustMed.name}`} onClose={() => setAdjustMed(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); adjustMut.mutate(); }}>
            <p className="text-xs opacity-75">Use positive numbers to add units or negative numbers to deduct. Current total: <strong>{adjustMed.totalQty}</strong></p>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Quantity Delta *</label><Input required type="number" value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} /></div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Reason / Notes *</label><Input required value={adjustForm.notes} onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })} placeholder="Cycle count correction, damaged stock..." /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdjustMed(null)}>Cancel</Button>
              <Button type="submit" disabled={adjustMut.isPending}>Apply Adjustment</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
