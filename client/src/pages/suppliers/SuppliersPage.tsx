import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Clock,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Input } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterRowAction, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtPlural } from '../../lib/utils';

type PoLine = { medicineId: string; quantity: number; unitCost: number };
const EMPTY_SUP = { name: '', contact: '', email: '', phone: '', address: '', rating: '4.5' };

export function SuppliersPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'pos' | 'suppliers'>('pos');
  const [supModal, setSupModal] = useState(false);
  const [editSup, setEditSup] = useState<any | null>(null);
  const [supForm, setSupForm] = useState(EMPTY_SUP);

  const [poModal, setPoModal] = useState(false);
  const [editPo, setEditPo] = useState<any | null>(null);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poLines, setPoLines] = useState<PoLine[]>([{ medicineId: '', quantity: 50, unitCost: 2.5 }]);

  const { data: suppliers = [], isLoading: loadingSups, isError: errSups, refetch: refetchSups } = useQuery<any[]>({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch('/suppliers'),
  });
  const { data: pos = [], isLoading: loadingPos, isError: errPos, refetch: refetchPos } = useQuery<any[]>({
    queryKey: ['purchase-orders'],
    queryFn: () => apiFetch('/suppliers/pos'),
  });
  const { data: medicines = [] } = useQuery<any[]>({
    queryKey: ['pharmacy-medicines'],
    queryFn: () => apiFetch('/pharmacy/medicines'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['suppliers'] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['pharmacy-medicines'] });
    qc.invalidateQueries({ queryKey: ['inventory-low-stock'] });
  };

  const saveSupMut = useMutation({
    mutationFn: () =>
      apiFetch(editSup ? `/suppliers/${editSup.id}` : '/suppliers', {
        method: editSup ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...supForm, rating: Number(supForm.rating || 4.5) }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success(editSup ? 'Supplier updated' : 'Supplier added');
      setSupModal(false);
      setEditSup(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delSupMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/suppliers/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidate();
      toast.success('Supplier deleted');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const savePoMut = useMutation({
    mutationFn: () =>
      apiFetch(editPo ? `/suppliers/pos/${editPo.id}` : '/suppliers/pos', {
        method: editPo ? 'PATCH' : 'POST',
        body: JSON.stringify({
          supplierId: poSupplierId,
          expectedDate: poExpectedDate || undefined,
          notes: poNotes || undefined,
          items: poLines.filter((l) => l.medicineId),
        }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success(editPo ? 'Purchase order updated' : 'Draft purchase order created');
      setPoModal(false);
      setEditPo(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const poActionMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'receive' | 'cancel' }) =>
      apiFetch(`/suppliers/pos/${id}/${action}`, { method: 'PATCH' }),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(vars.action === 'approve' ? 'PO approved' : vars.action === 'receive' ? 'PO marked received & stock updated' : 'PO cancelled');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openCreatePo = () => {
    setEditPo(null);
    setPoSupplierId(suppliers[0]?.id ?? '');
    setPoExpectedDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    setPoNotes('');
    setPoLines([{ medicineId: medicines[0]?.id ?? '', quantity: 50, unitCost: Number((Number(medicines[0]?.unitPrice ?? 4) * 0.6).toFixed(2)) }]);
    setPoModal(true);
  };

  const openEditPo = (po: any) => {
    setEditPo(po);
    setPoSupplierId(po.supplierId);
    setPoExpectedDate(po.expectedDate ? String(po.expectedDate).slice(0, 10) : '');
    setPoNotes(po.notes ?? '');
    setPoLines(
      (po.items ?? []).length > 0
        ? po.items.map((it: any) => ({ medicineId: it.medicineId, quantity: it.quantity, unitCost: it.unitCost }))
        : [{ medicineId: medicines[0]?.id ?? '', quantity: 50, unitCost: 2.5 }],
    );
    setPoModal(true);
  };

  const kpis = useMemo(() => {
    const draftPos = pos.filter((p) => p.status === 'DRAFT');
    const approvedPos = pos.filter((p) => p.status === 'APPROVED');
    const received = pos.filter((p) => p.status === 'RECEIVED');
    const activeTotal = pos.filter((p) => p.status !== 'CANCELLED').length;
    const draftSpend = draftPos.reduce((s, p) => s + Number(p.totalCost ?? 0), 0);
    const approvedSpend = approvedPos.reduce((s, p) => s + Number(p.totalCost ?? 0), 0);
    const receivedSpend = received.reduce((s, p) => s + Number(p.totalCost ?? 0), 0);
    const fulfilledPct = activeTotal > 0 ? Math.round((received.length / activeTotal) * 100) : 0;
    const avgRating =
      suppliers.length > 0
        ? suppliers.reduce((s, sup) => s + Number(sup.rating ?? 0), 0) / suppliers.length
        : 0;
    const activeSuppliers = new Set(pos.map((p) => p.supplierId).filter(Boolean)).size;
    const draftSpark = buildSeriesFromDates(draftPos, (p) => p.orderedAt);
    const receivedSpark = buildSeriesFromDates(received, (p) => p.orderedAt, 7, (p) => Number(p.totalCost ?? 0));
    return {
      suppliers: suppliers.length,
      avgRating,
      activeSuppliers,
      draft: draftPos.length,
      draftSpend,
      approved: approvedPos.length,
      approvedSpend,
      received: received.length,
      receivedSpend,
      fulfilledPct,
      draftSpark,
      receivedSpark,
    };
  }, [suppliers, pos]);

  const poTotal = poLines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitCost || 0), 0);
  const poTone = (s: string) => (s === 'RECEIVED' ? 'emerald' : s === 'APPROVED' ? 'blue' : s === 'CANCELLED' ? 'rose' : 'amber');

  const poColumns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'poNumber',
        label: 'PO #',
        mobilePrimary: true,
        accessor: (po) => po.poNumber,
        sortable: true,
        filterType: 'text',
        width: 135,
        render: (po) => <span className="font-mono text-xs font-semibold">{po.poNumber}</span>,
      },
      {
        id: 'supplier',
        label: 'Supplier',
        mobileSecondary: true,
        accessor: (po) => po.supplier?.name ?? '—',
        sortable: true,
        filterType: 'text',
        minWidth: 190,
      },
      {
        id: 'orderedAt',
        label: 'Ordered / ETA',
        accessor: (po) => po.orderedAt,
        sortValue: (po) => new Date(po.orderedAt).getTime(),
        sortable: true,
        filterType: 'dateRange',
        minWidth: 155,
        render: (po) => (
          <div className="text-xs whitespace-nowrap">
            <div>Ord: {fmtDateOnly(po.orderedAt)}</div>
            <div className="opacity-60">ETA: {fmtDateOnly(po.expectedDate)}</div>
          </div>
        ),
      },
      {
        id: 'items',
        label: 'Items',
        accessor: (po) => (po.items ?? []).length,
        sortValue: (po) => (po.items ?? []).length,
        sortable: true,
        align: 'right',
        width: 80,
        render: (po) => <span className="font-mono">{(po.items ?? []).length}</span>,
      },
      {
        id: 'totalCost',
        label: 'Total Cost',
        accessor: (po) => Number(po.totalCost ?? 0),
        sortValue: (po) => Number(po.totalCost ?? 0),
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 130,
        render: (po) => <span className="font-mono font-semibold">{fmtCurrency(Number(po.totalCost ?? 0))}</span>,
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (po) => fmtEnum(po.status),
        sortable: true,
        filterType: 'select',
        filterOptions: ['Draft', 'Approved', 'Received', 'Cancelled'].map((v) => ({ value: v, label: v })),
        width: 120,
        render: (po) => <Badge tone={poTone(po.status)}>{fmtEnum(po.status)}</Badge>,
      },
    ],
    [],
  );

  const poActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'approve',
        label: 'Approve',
        variant: 'primary',
        hidden: (po) => po.status !== 'DRAFT',
        onClick: (po) => poActionMut.mutate({ id: po.id, action: 'approve' }),
      },
      {
        id: 'receive',
        label: 'Receive',
        variant: 'primary',
        hidden: (po) => po.status !== 'APPROVED',
        onClick: (po) => poActionMut.mutate({ id: po.id, action: 'receive' }),
      },
      {
        id: 'edit',
        label: 'Edit',
        icon: <Pencil className="h-3.5 w-3.5" />,
        hidden: (po) => po.status !== 'DRAFT' && po.status !== 'APPROVED',
        onClick: (po) => openEditPo(po),
      },
      {
        id: 'pdf',
        label: 'PDF',
        icon: <FileDown className="h-3.5 w-3.5" />,
        onClick: (po) => downloadAuthFile(`/api/suppliers/pos/${po.id}/pdf`, `po-${po.poNumber}.pdf`),
      },
      {
        id: 'cancel',
        label: 'Cancel',
        variant: 'danger',
        icon: <XCircle className="h-3.5 w-3.5" />,
        hidden: (po) => po.status !== 'DRAFT' && po.status !== 'APPROVED',
        confirmTitle: 'Cancel Purchase Order',
        confirmMessage: (po) => `Cancel purchase order ${po.poNumber}?`,
        confirmLabel: 'Cancel PO',
        onClick: (po) => poActionMut.mutate({ id: po.id, action: 'cancel' }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const supColumns: MasterColumn<any>[] = useMemo(
    () => [
      {
        id: 'name',
        label: 'Supplier Name',
        mobilePrimary: true,
        accessor: (s) => s.name,
        sortable: true,
        filterType: 'text',
        minWidth: 200,
      },
      {
        id: 'contact',
        label: 'Contact Person',
        accessor: (s) => s.contact ?? s.contactName ?? '—',
        sortable: true,
        minWidth: 150,
      },
      {
        id: 'comm',
        label: 'Email / Phone',
        mobileSecondary: true,
        accessor: (s) => [s.email, s.phone].filter(Boolean).join(' · ') || '—',
        minWidth: 200,
        render: (s) => (
          <div className="text-xs">
            <div>{s.email ?? '—'}</div>
            <div className="font-mono opacity-60">{s.phone ?? '—'}</div>
          </div>
        ),
      },
      {
        id: 'address',
        label: 'Address',
        accessor: (s) => s.address ?? '—',
        minWidth: 190,
      },
      {
        id: 'rating',
        label: 'Rating',
        accessor: (s) => Number(s.rating ?? 0),
        sortValue: (s) => Number(s.rating ?? 0),
        sortable: true,
        align: 'right',
        width: 90,
        render: (s) => <span className="font-mono font-semibold">{Number(s.rating ?? 0).toFixed(1)}</span>,
      },
      {
        id: 'pos',
        label: 'POs',
        accessor: (s) => s._count?.purchaseOrders ?? 0,
        sortValue: (s) => Number(s._count?.purchaseOrders ?? 0),
        sortable: true,
        align: 'right',
        width: 75,
        render: (s) => <span className="font-mono">{s._count?.purchaseOrders ?? 0}</span>,
      },
    ],
    [],
  );

  const supActions: MasterRowAction<any>[] = useMemo(
    () => [
      {
        id: 'edit',
        label: 'Edit',
        icon: <Pencil className="h-3.5 w-3.5" />,
        onClick: (s) => {
          setEditSup(s);
          setSupForm({
            name: s.name,
            contact: s.contact ?? s.contactName ?? '',
            email: s.email ?? '',
            phone: s.phone ?? '',
            address: s.address ?? '',
            rating: String(s.rating ?? 4.5),
          });
          setSupModal(true);
        },
      },
      {
        id: 'delete',
        label: 'Delete',
        variant: 'danger',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        confirmTitle: 'Delete Supplier',
        confirmMessage: (s) => `Delete ${s.name}? Suppliers with linked purchase orders cannot be deleted.`,
        confirmLabel: 'Delete',
        onClick: (s) => delSupMut.mutate(s.id),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Suppliers &amp; POs</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Vendor directory and strict Draft → Approved → Received purchase order workflow.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => { setEditSup(null); setSupForm(EMPTY_SUP); setSupModal(true); }}>
            <Plus className="h-4 w-4" /> Add Supplier
          </Button>
          <Button onClick={openCreatePo}>
            <Plus className="h-4 w-4" /> Create PO
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="sky"
          title="Suppliers"
          value={kpis.suppliers}
          icon={Building2}
          meta={`Avg rating ${kpis.avgRating.toFixed(1)} / 5.0`}
          subtitle={`${fmtPlural(kpis.activeSuppliers, 'vendor', 'vendors')} with orders`}
          onClick={() => setTab('suppliers')}
          loading={loadingSups}
        />
        <KpiCard
          tone="butter"
          title="Draft POs"
          value={kpis.draft}
          icon={FileText}
          meta={`Draft value ${fmtCurrency(kpis.draftSpend)}`}
          sparkData={kpis.draftSpark}
          subtitle={`${fmtPlural(kpis.draft, 'order', 'orders')} awaiting approval`}
          badge={
            kpis.draft > 0
              ? { tone: 'warning', label: 'Pending Approval' }
              : { tone: 'ok', label: 'All Cleared' }
          }
          onClick={() => setTab('pos')}
          loading={loadingPos}
        />
        <KpiCard
          tone="lime"
          title="Approved POs"
          value={kpis.approved}
          icon={Clock}
          meta={`Committed ${fmtCurrency(kpis.approvedSpend)}`}
          subtitle="Pending warehouse delivery"
          badge={
            kpis.approved > 0
              ? { tone: 'info', label: 'In Transit' }
              : { tone: 'ok', label: 'None Open' }
          }
          onClick={() => setTab('pos')}
          trendIcon="activity"
          loading={loadingPos}
        />
        <KpiCard
          tone="aqua"
          title="Received Spend"
          value={fmtCurrency(kpis.receivedSpend)}
          icon={CheckCircle2}
          sparkData={kpis.receivedSpark}
          progress={kpis.fulfilledPct}
          progressLabel={`${kpis.fulfilledPct}% active POs fulfilled`}
          subtitle={fmtPlural(kpis.received, 'received PO', 'received POs')}
          loading={loadingPos}
        />
      </div>

      <div className="inline-flex rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#1D2334] p-1">
        <button
          type="button"
          onClick={() => setTab('pos')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-full transition ${
            tab === 'pos' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
          }`}
        >
          Purchase Orders ({pos.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-full transition ${
            tab === 'suppliers' ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]' : 'opacity-70'
          }`}
        >
          Suppliers ({suppliers.length})
        </button>
      </div>

      {tab === 'pos' ? (
        <MasterTable
          tableId="purchase-orders"
          persistInUrl={false}
          data={pos}
          columns={poColumns}
          loading={loadingPos}
          error={errPos ? 'Failed to load purchase orders' : null}
          onRetry={() => refetchPos()}
          searchPlaceholder="Search PO #, supplier, notes..."
          searchFields={(p) => `${p.poNumber} ${p.supplier?.name ?? ''} ${p.notes ?? ''} ${p.status}`}
          rowActions={poActions}
          initialSort={[{ id: 'orderedAt', dir: 'desc' }]}
          itemLabel={['purchase order', 'purchase orders']}
          exportFilename="evercare-purchase-orders"
          drawerTitle={(po) => `PO ${po.poNumber}`}
          renderDrawer={(po, close) => (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <Badge tone={poTone(po.status)}>{fmtEnum(po.status)}</Badge>
                <span className="font-mono font-bold text-base">{fmtCurrency(Number(po.totalCost ?? 0))}</span>
              </div>
              <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 space-y-2">
                <div className="flex justify-between"><span className="opacity-60">Supplier</span><span className="font-semibold">{po.supplier?.name ?? '—'}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Ordered</span><span>{fmtDateOnly(po.orderedAt)}</span></div>
                <div className="flex justify-between"><span className="opacity-60">Expected</span><span>{fmtDateOnly(po.expectedDate)}</span></div>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase opacity-60">Line Items</p>
                {(po.items ?? []).map((it: any) => (
                  <div key={it.id} className="rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 flex justify-between gap-2">
                    <div>
                      <p className="font-semibold">{it.medicine?.name}</p>
                      <p className="opacity-60">{it.quantity} × {fmtCurrency(Number(it.unitCost))}</p>
                    </div>
                    <span className="font-mono font-semibold">{fmtCurrency(Number(it.quantity) * Number(it.unitCost))}</span>
                  </div>
                ))}
              </div>
              {po.notes && (
                <div className="rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3">
                  <p className="text-[10px] font-semibold uppercase opacity-55 mb-1">Notes</p>
                  <p>{po.notes}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                {po.status === 'DRAFT' && (
                  <Button type="button" onClick={() => { poActionMut.mutate({ id: po.id, action: 'approve' }); close(); }}>
                    Approve PO
                  </Button>
                )}
                {po.status === 'APPROVED' && (
                  <Button type="button" onClick={() => { poActionMut.mutate({ id: po.id, action: 'receive' }); close(); }}>
                    Mark Received
                  </Button>
                )}
                <Button type="button" variant="secondary" onClick={() => downloadAuthFile(`/api/suppliers/pos/${po.id}/pdf`, `po-${po.poNumber}.pdf`)}>
                  <FileDown className="h-3.5 w-3.5" /> Export PDF
                </Button>
              </div>
            </div>
          )}
        />
      ) : (
        <MasterTable
          tableId="suppliers"
          persistInUrl={false}
          data={suppliers}
          columns={supColumns}
          loading={loadingSups}
          error={errSups ? 'Failed to load suppliers' : null}
          onRetry={() => refetchSups()}
          searchPlaceholder="Search supplier, contact, email, phone..."
          searchFields={(s) => `${s.name} ${s.contact ?? s.contactName ?? ''} ${s.email ?? ''} ${s.phone ?? ''} ${s.address ?? ''}`}
          rowActions={supActions}
          itemLabel={['supplier', 'suppliers']}
          exportFilename="evercare-suppliers"
        />
      )}

      {supModal && (
        <QuickModal title={editSup ? 'Edit Supplier' : 'Add Supplier'} onClose={() => setSupModal(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveSupMut.mutate(); }}>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Supplier Name *</label><Input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium opacity-75 mb-1">Contact Person</label><Input value={supForm.contact} onChange={(e) => setSupForm({ ...supForm, contact: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Rating (1–5)</label><Input type="number" step="0.1" min={1} max={5} value={supForm.rating} onChange={(e) => setSupForm({ ...supForm, rating: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium opacity-75 mb-1">Email</label><Input type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} /></div>
              <div><label className="block text-xs font-medium opacity-75 mb-1">Phone</label><Input value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Address</label><Input value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setSupModal(false)}>Cancel</Button>
              <Button type="submit" disabled={saveSupMut.isPending}>Save Supplier</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {poModal && (
        <QuickModal title={editPo ? `Edit PO — ${editPo.poNumber}` : 'Create Purchase Order'} size="lg" onClose={() => setPoModal(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); savePoMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Supplier *</label>
                <SearchableSelect
                  required
                  value={poSupplierId}
                  onChange={setPoSupplierId}
                  options={suppliers.map((s) => ({ value: s.id, label: s.name, sublabel: s.phone ?? s.contact ?? undefined }))}
                  placeholder="Select supplier..."
                  searchPlaceholder="Search supplier..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-75 mb-1">Expected Delivery Date</label>
                <Input type="date" value={poExpectedDate} onChange={(e) => setPoExpectedDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium opacity-75">Line Items</label>
                <Button type="button" variant="secondary" className="py-1 px-2 text-xs" onClick={() => setPoLines([...poLines, { medicineId: medicines[0]?.id ?? '', quantity: 50, unitCost: 2.5 }])}>
                  + Add Line
                </Button>
              </div>
              <div className="grid grid-cols-12 gap-2 text-[11px] font-medium opacity-60 px-1">
                <span className="col-span-6">Medicine</span>
                <span className="col-span-2">Qty</span>
                <span className="col-span-3">Unit Cost (৳)</span>
                <span className="col-span-1"></span>
              </div>
              {poLines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <SearchableSelect
                      required
                      value={line.medicineId}
                      onChange={(val) => {
                        const med = medicines.find((m) => m.id === val);
                        const next = [...poLines];
                        next[idx] = { ...line, medicineId: val, unitCost: med ? Number((Number(med.unitPrice) * 0.6).toFixed(2)) : line.unitCost };
                        setPoLines(next);
                      }}
                      options={medicines.map((m) => ({ value: m.id, label: m.name, sublabel: [m.strength, m.genericName].filter(Boolean).join(' · ') || undefined }))}
                      placeholder="Select medicine..."
                      searchPlaceholder="Search medicine..."
                    />
                  </div>
                  <Input required type="number" min={1} value={line.quantity} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, quantity: Number(e.target.value) }; setPoLines(next); }} className="col-span-2 py-1.5 text-xs" />
                  <Input required type="number" step="0.01" min={0} value={line.unitCost} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, unitCost: Number(e.target.value) }; setPoLines(next); }} className="col-span-3 py-1.5 text-xs" />
                  <button type="button" onClick={() => setPoLines(poLines.filter((_, i) => i !== idx))} disabled={poLines.length === 1} className="col-span-1 text-rose-500 disabled:opacity-30">
                    <Trash2 className="h-4 w-4 mx-auto" />
                  </button>
                </div>
              ))}
            </div>
            <div><label className="block text-xs font-medium opacity-75 mb-1">Notes</label><Input value={poNotes} onChange={(e) => setPoNotes(e.target.value)} placeholder="Delivery terms, special storage..." /></div>
            <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3 flex justify-between text-sm font-bold">
              <span>Total PO Amount</span>
              <span className="font-mono">{fmtCurrency(poTotal)}</span>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPoModal(false)}>Cancel</Button>
              <Button type="submit" disabled={savePoMut.isPending}>{editPo ? 'Save Changes' : 'Create Draft PO'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
