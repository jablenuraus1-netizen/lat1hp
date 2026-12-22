import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  GripVertical,
  Lock,
  RefreshCw,
  Rows3,
  Rows4,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePermission } from '../../hooks/usePermission';
import { useAuthStore } from '../../store/auth.store';
import { cn, downloadCsvFile, fmtPlural } from '../../lib/utils';
import { Button, Skeleton } from './Primitives';

export type FilterType = 'text' | 'select' | 'dateRange' | 'numberRange';

export interface MasterFilterOption {
  value: string;
  label: string;
}

export interface MasterColumn<T> {
  id: string;
  label: string;
  accessor: (row: T) => string | number | Date | null | undefined;
  render?: (row: T) => React.ReactNode;
  exportValue?: (row: T) => string | number;
  sortable?: boolean;
  sortValue?: (row: T) => string | number | null | undefined;
  filterType?: FilterType;
  filterOptions?: MasterFilterOption[];
  filterPlaceholder?: string;
  defaultHidden?: boolean;
  minWidth?: number;
  width?: number;
  align?: 'left' | 'center' | 'right';
  hideOnMobileCard?: boolean;
  mobilePrimary?: boolean;
  mobileSecondary?: boolean;
  sticky?: boolean;
}

export interface MasterSortRule {
  id: string;
  dir: 'asc' | 'desc';
}

export interface MasterRowAction<T> {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: (row: T) => void;
  variant?: 'default' | 'primary' | 'danger';
  roles?: string[];
  hidden?: (row: T) => boolean;
  confirmTitle?: string;
  confirmMessage?: (row: T) => string;
  confirmLabel?: string;
}

export interface MasterBulkAction<T> {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: (rows: T[], clearSelection: () => void) => void | Promise<void>;
  variant?: 'default' | 'danger';
  roles?: string[];
  confirmTitle?: string;
  confirmMessage?: (rows: T[]) => string;
}

interface SavedView {
  id: string;
  name: string;
  search: string;
  filters: Record<string, string>;
  sorts: MasterSortRule[];
  visibleIds: string[];
  columnOrder: string[];
  density: 'comfortable' | 'compact';
}

export interface MasterTableProps<T extends { id: string }> {
  tableId: string;
  title?: string;
  subtitle?: string;
  data: T[];
  columns: MasterColumn<T>[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  requiredRoles?: string[];
  searchPlaceholder?: string;
  searchFields?: (row: T) => string;
  rowActions?: MasterRowAction<T>[];
  bulkActions?: MasterBulkAction<T>[];
  onRowClick?: (row: T) => void;
  renderDrawer?: (row: T, close: () => void) => React.ReactNode;
  drawerTitle?: (row: T) => string;
  pageSizeOptions?: number[];
  defaultPageSize?: number;
  headerActions?: React.ReactNode;
  exportFilename?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  initialSort?: MasterSortRule[];
  itemLabel?: [string, string];
  renderMobileCard?: (row: T, onOpen: () => void) => React.ReactNode;
  persistInUrl?: boolean;
}

function getViewsKey(tableId: string) {
  return `evercare_master_views_${tableId}_v1`;
}

function loadSavedViews(tableId: string): SavedView[] {
  try {
    const raw = localStorage.getItem(getViewsKey(tableId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveViews(tableId: string, views: SavedView[]) {
  try {
    localStorage.setItem(getViewsKey(tableId), JSON.stringify(views));
  } catch {
    // ignore storage errors
  }
}

function parseSorts(raw: string | null, fallback: MasterSortRule[]): MasterSortRule[] {
  if (!raw) return fallback;
  const rules: MasterSortRule[] = [];
  for (const part of raw.split(',')) {
    const [id, dir] = part.split(':');
    if (id && (dir === 'asc' || dir === 'desc')) {
      rules.push({ id, dir });
    }
  }
  return rules.length > 0 ? rules : fallback;
}

function serializeSorts(sorts: MasterSortRule[]): string {
  return sorts.map((s) => `${s.id}:${s.dir}`).join(',');
}

export function MasterTable<T extends { id: string }>({
  tableId,
  title,
  subtitle,
  data,
  columns,
  loading = false,
  error = null,
  onRetry,
  requiredRoles,
  searchPlaceholder = 'Search records…',
  searchFields,
  rowActions = [],
  bulkActions = [],
  onRowClick,
  renderDrawer,
  drawerTitle,
  pageSizeOptions = [15, 25, 50, 100],
  defaultPageSize = 25,
  headerActions,
  exportFilename,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or clearing active filters.',
  initialSort = [],
  itemLabel = ['record', 'records'],
  renderMobileCard,
  persistInUrl = true,
}: MasterTableProps<T>) {
  const { hasRole } = usePermission();
  const [searchParams, setSearchParams] = useSearchParams();

  // Column definitions keyed for lookup
  const colMap = useMemo(() => {
    const m = new Map<string, MasterColumn<T>>();
    for (const c of columns) m.set(c.id, c);
    return m;
  }, [columns]);

  // URL-synced state initialization
  const [search, setSearch] = useState<string>(() => (persistInUrl ? searchParams.get('search') ?? '' : ''));
  const [filters, setFilters] = useState<Record<string, string>>(() => {
    if (!persistInUrl) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of searchParams.entries()) {
      if (k.startsWith('f_') && v) out[k.slice(2)] = v;
    }
    return out;
  });
  const [sorts, setSorts] = useState<MasterSortRule[]>(() =>
    persistInUrl ? parseSorts(searchParams.get('sort'), initialSort) : initialSort,
  );
  const [page, setPage] = useState<number>(() => {
    if (!persistInUrl) return 1;
    const p = Number(searchParams.get('page') ?? 1);
    return Number.isFinite(p) && p >= 1 ? Math.floor(p) : 1;
  });
  const [pageSize, setPageSize] = useState<number>(() => {
    if (!persistInUrl) return defaultPageSize;
    const s = Number(searchParams.get('pageSize') ?? defaultPageSize);
    return pageSizeOptions.includes(s) ? s : defaultPageSize;
  });

  // Layout state: density, column order, visibility, widths, saved views
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [columnOrder, setColumnOrder] = useState<string[]>(() => columns.map((c) => c.id));
  const [visibleIds, setVisibleIds] = useState<string[]>(() =>
    columns.filter((c) => !c.defaultHidden).map((c) => c.id),
  );
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const c of columns) {
      if (c.width) out[c.id] = c.width;
    }
    return out;
  });
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => loadSavedViews(tableId));
  const [newViewName, setNewViewName] = useState('');

  // Menus & Drawers
  const [colsMenuOpen, setColsMenuOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewsMenuOpen, setViewsMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [drawerRow, setDrawerRow] = useState<T | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  // Drag reorder & resize refs
  const dragColId = useRef<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const resizingRef = useRef<{ id: string; startX: number; startW: number } | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  // Keep column order/visibility synced if columns list changes
  useEffect(() => {
    setColumnOrder((prev) => {
      const valid = prev.filter((id) => colMap.has(id));
      const added = columns.map((c) => c.id).filter((id) => !valid.includes(id));
      return added.length > 0 || valid.length !== prev.length ? [...valid, ...added] : prev;
    });
    setVisibleIds((prev) => {
      const valid = prev.filter((id) => colMap.has(id));
      const existing = new Set(prev);
      const newlyAdded = columns.filter((c) => !existing.has(c.id) && !c.defaultHidden && !prev.includes(c.id));
      return valid.length === 0 ? columns.filter((c) => !c.defaultHidden).map((c) => c.id) : prev.length !== valid.length ? [...valid, ...newlyAdded.map((c) => c.id)] : prev;
    });
  }, [columns, colMap]);

  // Sync external URL search change (e.g., navigating from Universal Search to /patients?search=PAT-0001)
  useEffect(() => {
    if (!persistInUrl) return;
    const urlSearch = searchParams.get('search') ?? '';
    if (urlSearch !== search && urlSearch) {
      setSearch(urlSearch);
      setPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.get('search')]);

  // Persist state back into URL query string
  useEffect(() => {
    if (!persistInUrl) return;
    const next = new URLSearchParams(searchParams);
    if (search.trim()) next.set('search', search.trim());
    else next.delete('search');

    for (const k of Array.from(next.keys())) {
      if (k.startsWith('f_')) next.delete(k);
    }
    for (const [k, v] of Object.entries(filters)) {
      if (v) next.set(`f_${k}`, v);
    }

    const sStr = serializeSorts(sorts);
    if (sStr && sStr !== serializeSorts(initialSort)) next.set('sort', sStr);
    else next.delete('sort');

    if (page > 1) next.set('page', String(page));
    else next.delete('page');

    if (pageSize !== defaultPageSize) next.set('pageSize', String(pageSize));
    else next.delete('pageSize');

    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, filters, sorts, page, pageSize, persistInUrl]);

  // Close popovers on outside click / Esc
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setColsMenuOpen(false);
        setViewsMenuOpen(false);
        setExportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmState) setConfirmState(null);
        else if (drawerRow) setDrawerRow(null);
        else if (filtersOpen) setFiltersOpen(false);
        else {
          setColsMenuOpen(false);
          setViewsMenuOpen(false);
          setExportMenuOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [confirmState, drawerRow, filtersOpen]);

  // Column resize listeners
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const { id, startX, startW } = resizingRef.current;
      const minW = colMap.get(id)?.minWidth ?? 90;
      const nextW = Math.max(minW, Math.round(startW + (e.clientX - startX)));
      setColWidths((prev) => ({ ...prev, [id]: nextW }));
    };
    const onUp = () => {
      resizingRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [colMap]);

  // Permission-filtered row & bulk actions
  const visibleRowActions = useMemo(
    () => rowActions.filter((a) => !a.roles || hasRole(...a.roles)),
    [rowActions, hasRole],
  );
  const visibleBulkActions = useMemo(
    () => bulkActions.filter((a) => !a.roles || hasRole(...a.roles)),
    [bulkActions, hasRole],
  );

  // Ordered visible columns
  const activeColumns = useMemo(
    () =>
      columnOrder
        .filter((id) => visibleIds.includes(id) && colMap.has(id))
        .map((id) => colMap.get(id)!),
    [columnOrder, visibleIds, colMap],
  );

  const filterableColumns = useMemo(() => columns.filter((c) => c.filterType), [columns]);

  // Compute filtered + sorted dataset
  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((row) => {
      if (q) {
        const hay = searchFields
          ? searchFields(row).toLowerCase()
          : columns
              .map((c) => String(c.accessor(row) ?? ''))
              .join(' ')
              .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      for (const col of filterableColumns) {
        if (col.filterType === 'text') {
          const val = (filters[col.id] ?? '').trim().toLowerCase();
          if (val && !String(col.accessor(row) ?? '').toLowerCase().includes(val)) return false;
        } else if (col.filterType === 'select') {
          const val = filters[col.id] ?? '';
          if (val && String(col.accessor(row) ?? '') !== val) return false;
        } else if (col.filterType === 'numberRange') {
          const minRaw = filters[`${col.id}_min`];
          const maxRaw = filters[`${col.id}_max`];
          if (minRaw || maxRaw) {
            const num = Number(col.accessor(row) ?? 0);
            if (minRaw !== undefined && minRaw !== '' && num < Number(minRaw)) return false;
            if (maxRaw !== undefined && maxRaw !== '' && num > Number(maxRaw)) return false;
          }
        } else if (col.filterType === 'dateRange') {
          const fromRaw = filters[`${col.id}_from`];
          const toRaw = filters[`${col.id}_to`];
          if (fromRaw || toRaw) {
            const raw = col.accessor(row);
            if (!raw) return false;
            const d = raw instanceof Date ? raw : new Date(String(raw));
            if (Number.isNaN(d.getTime())) return false;
            const day = d.toISOString().slice(0, 10);
            if (fromRaw && day < fromRaw) return false;
            if (toRaw && day > toRaw) return false;
          }
        }
      }
      return true;
    });
  }, [data, search, filters, columns, filterableColumns, searchFields]);

  const sortedData = useMemo(() => {
    if (sorts.length === 0) return filteredData;
    const copy = [...filteredData];
    copy.sort((a, b) => {
      for (const rule of sorts) {
        const col = colMap.get(rule.id);
        if (!col) continue;
        const va = col.sortValue ? col.sortValue(a) : col.accessor(a);
        const vb = col.sortValue ? col.sortValue(b) : col.accessor(b);
        const mul = rule.dir === 'asc' ? 1 : -1;
        if (va === vb) continue;
        if (va === null || va === undefined || va === '') return 1;
        if (vb === null || vb === undefined || vb === '') return -1;
        if (typeof va === 'number' && typeof vb === 'number') {
          return (va - vb) * mul;
        }
        if (va instanceof Date && vb instanceof Date) {
          return (va.getTime() - vb.getTime()) * mul;
        }
        const cmp = String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp * mul;
      }
      return 0;
    });
    return copy;
  }, [filteredData, sorts, colMap]);

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageData = useMemo(
    () => sortedData.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedData, safePage, pageSize],
  );

  // Active filter chips
  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; remove: () => void }> = [];
    if (search.trim()) {
      chips.push({
        key: 'search',
        label: `Search: "${search.trim()}"`,
        remove: () => {
          setSearch('');
          setPage(1);
        },
      });
    }
    for (const col of filterableColumns) {
      if (col.filterType === 'text' && filters[col.id]) {
        chips.push({
          key: col.id,
          label: `${col.label}: "${filters[col.id]}"`,
          remove: () => {
            setFilters((f) => {
              const n = { ...f };
              delete n[col.id];
              return n;
            });
            setPage(1);
          },
        });
      } else if (col.filterType === 'select' && filters[col.id]) {
        const opt = col.filterOptions?.find((o) => o.value === filters[col.id]);
        chips.push({
          key: col.id,
          label: `${col.label}: ${opt?.label ?? filters[col.id]}`,
          remove: () => {
            setFilters((f) => {
              const n = { ...f };
              delete n[col.id];
              return n;
            });
            setPage(1);
          },
        });
      } else if (col.filterType === 'numberRange') {
        const min = filters[`${col.id}_min`];
        const max = filters[`${col.id}_max`];
        if (min || max) {
          chips.push({
            key: `${col.id}_num`,
            label: `${col.label}: ${min || '0'} – ${max || '∞'}`,
            remove: () => {
              setFilters((f) => {
                const n = { ...f };
                delete n[`${col.id}_min`];
                delete n[`${col.id}_max`];
                return n;
              });
              setPage(1);
            },
          });
        }
      } else if (col.filterType === 'dateRange') {
        const from = filters[`${col.id}_from`];
        const to = filters[`${col.id}_to`];
        if (from || to) {
          chips.push({
            key: `${col.id}_date`,
            label: `${col.label}: ${from || 'Any'} to ${to || 'Any'}`,
            remove: () => {
              setFilters((f) => {
                const n = { ...f };
                delete n[`${col.id}_from`];
                delete n[`${col.id}_to`];
                return n;
              });
              setPage(1);
            },
          });
        }
      }
    }
    return chips;
  }, [search, filters, filterableColumns]);

  const clearAllFilters = () => {
    setSearch('');
    setFilters({});
    setPage(1);
  };

  // Multi-column sort toggle (Shift+click adds/cycles secondary sort)
  const handleSortClick = (colId: string, multi: boolean) => {
    setPage(1);
    setSorts((prev) => {
      const idx = prev.findIndex((s) => s.id === colId);
      if (!multi) {
        if (idx === -1) return [{ id: colId, dir: 'asc' }];
        if (prev[idx].dir === 'asc') return [{ id: colId, dir: 'desc' }];
        return [];
      }
      if (idx === -1) return [...prev, { id: colId, dir: 'asc' }];
      if (prev[idx].dir === 'asc') {
        return prev.map((s, i) => (i === idx ? { ...s, dir: 'desc' } : s));
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  // Drag-to-reorder handlers
  const handleColDrop = (targetId: string) => {
    const srcId = dragColId.current;
    dragColId.current = null;
    setDragOverColId(null);
    if (!srcId || srcId === targetId) return;
    setColumnOrder((prev) => {
      const next = prev.filter((id) => id !== srcId);
      const tIdx = next.indexOf(targetId);
      if (tIdx === -1) return prev;
      next.splice(tIdx, 0, srcId);
      return next;
    });
  };

  // Selection helpers
  const allPageSelected = pageData.length > 0 && pageData.every((r) => selectedIds.has(r.id));
  const selectedRows = useMemo(() => sortedData.filter((r) => selectedIds.has(r.id)), [sortedData, selectedIds]);

  const toggleSelectAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        for (const r of pageData) next.delete(r.id);
      } else {
        for (const r of pageData) next.add(r.id);
      }
      return next;
    });
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Saved Views
  const handleSaveView = () => {
    const name = newViewName.trim();
    if (!name) return;
    const view: SavedView = {
      id: `${Date.now()}`,
      name,
      search,
      filters,
      sorts,
      visibleIds,
      columnOrder,
      density,
    };
    const next = [view, ...savedViews.filter((v) => v.name.toLowerCase() !== name.toLowerCase())].slice(0, 12);
    setSavedViews(next);
    saveViews(tableId, next);
    setNewViewName('');
    toast.success(`Saved view "${name}"`);
  };

  const applyView = (v: SavedView) => {
    setSearch(v.search);
    setFilters(v.filters);
    setSorts(v.sorts);
    setVisibleIds(v.visibleIds);
    setColumnOrder(v.columnOrder);
    setDensity(v.density);
    setPage(1);
    setViewsMenuOpen(false);
    toast.success(`Applied view "${v.name}"`);
  };

  const deleteView = (id: string) => {
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    saveViews(tableId, next);
  };

  // Exports (CSV, Excel, PDF of filtered rows)
  const getExportMatrix = () => {
    const cols = activeColumns.filter((c) => c.id !== 'actions');
    const headers = cols.map((c) => c.label);
    const rows = sortedData.map((row) =>
      cols.map((c) => {
        if (c.exportValue) return c.exportValue(row);
        const val = c.accessor(row);
        if (val instanceof Date) return val.toISOString().slice(0, 10);
        return val ?? '';
      }),
    );
    return { headers, rows };
  };

  const baseName = exportFilename || `${tableId}-export`;

  const handleExportCsv = () => {
    const { headers, rows } = getExportMatrix();
    downloadCsvFile(`${baseName}.csv`, headers, rows);
    setExportMenuOpen(false);
    toast.success(`Exported ${fmtPlural(rows.length, itemLabel[0], itemLabel[1])} to CSV`);
  };

  const handleExportServer = async (format: 'excel' | 'pdf') => {
    setExporting(format);
    setExportMenuOpen(false);
    try {
      const { headers, rows } = getExportMatrix();
      const token = useAuthStore.getState().accessToken;
      const body =
        format === 'excel'
          ? {
              filename: baseName,
              rows: rows.map((r) => {
                const obj: Record<string, unknown> = {};
                headers.forEach((h, i) => {
                  obj[h] = r[i];
                });
                return obj;
              }),
            }
          : {
              filename: baseName,
              title: title || `${baseName.replace(/-/g, ' ')} Report`,
              headers,
              rows,
            };
      const res = await fetch(`/api/search/export/${format}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
      const blob = await res.blob();
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${fmtPlural(rows.length, itemLabel[0], itemLabel[1])} to ${ext.toUpperCase()}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(null);
    }
  };

  const openRowDrawer = (row: T) => {
    if (renderDrawer) setDrawerRow(row);
    else if (onRowClick) onRowClick(row);
  };

  const handleRowAction = (action: MasterRowAction<T>, row: T) => {
    if (action.confirmTitle || action.confirmMessage) {
      setConfirmState({
        title: action.confirmTitle ?? action.label,
        message: action.confirmMessage ? action.confirmMessage(row) : 'Are you sure you want to continue?',
        confirmLabel: action.confirmLabel ?? action.label,
        onConfirm: () => action.onClick(row),
      });
      return;
    }
    action.onClick(row);
  };

  // RBAC No-Permission state
  if (requiredRoles && !hasRole(...requiredRoles)) {
    return (
      <div className="rounded-[20px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#FFFFFF] dark:bg-[#1D2334] p-10 text-center space-y-2">
        <span className="h-12 w-12 rounded-full bg-[#FBEBB5] text-[#232A3F] inline-flex items-center justify-center mx-auto">
          <Lock className="h-5 w-5" />
        </span>
        <h3 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">Permission Required</h3>
        <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 max-w-md mx-auto">
          Your active role does not have permission to view this data table.
        </p>
      </div>
    );
  }

  const cellPad = density === 'compact' ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2.5 text-sm';
  const headerPad = density === 'compact' ? 'px-3 py-2' : 'px-3.5 py-3';
  const hasSelectionCol = visibleBulkActions.length > 0;
  const stickyFirstLeft = hasSelectionCol ? 'left-[44px]' : 'left-0';

  const mobilePrimaryCol = activeColumns.find((c) => c.mobilePrimary) ?? activeColumns[0];
  const mobileSecondaryCol = activeColumns.find((c) => c.mobileSecondary) ?? activeColumns[1];
  const mobileDetailCols = activeColumns.filter(
    (c) =>
      c.id !== mobilePrimaryCol?.id &&
      c.id !== mobileSecondaryCol?.id &&
      !c.hideOnMobileCard,
  );

  return (
    <div className="space-y-4 min-w-0">
      {/* Optional Page Header */}
      {(title || headerActions) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">
                {title}
              </h1>
            )}
            {subtitle && (
              <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">{subtitle}</p>
            )}
          </div>
          {headerActions && <div className="flex flex-wrap items-center gap-2 shrink-0">{headerActions}</div>}
        </div>
      )}

      {/* Main Card Shell */}
      <div className="rounded-[20px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#FFFFFF] dark:bg-[#1D2334] shadow-[0_4px_24px_rgba(35,42,63,0.04)] overflow-hidden min-w-0">
        {/* Toolbar */}
        <div
          ref={toolbarRef}
          className="p-3 sm:p-4 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="h-4 w-4 text-[#232A3F]/50 dark:text-[#EEF0F6]/50 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full min-h-[42px] rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC]/60 dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6] placeholder:text-[#232A3F]/45 dark:placeholder:text-[#EEF0F6]/45 pl-10 pr-8 text-sm outline-none focus:border-[#7FD1C3] focus:ring-2 focus:ring-[#7FD1C3]/35 transition"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                  aria-label="Clear table search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full flex items-center justify-center text-[#232A3F]/50 hover:text-[#232A3F] dark:hover:text-[#EEF0F6]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Right Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {filterableColumns.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3.5 min-h-[40px] text-xs font-semibold transition-colors whitespace-nowrap',
                    activeChips.length > 0
                      ? 'bg-[#232A3F] text-[#FFFFFF] border-[#232A3F] dark:bg-[#7FD1C3] dark:text-[#232A3F] dark:border-[#7FD1C3]'
                      : 'border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6] hover:border-[#7FD1C3]',
                  )}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  <span>Filters</span>
                  {activeChips.length > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#7FD1C3] text-[#232A3F] dark:bg-[#232A3F] dark:text-[#7FD1C3] text-[10px] font-bold tabular-nums flex items-center justify-center">
                      {activeChips.length}
                    </span>
                  )}
                </button>
              )}

              {/* Saved Views */}
              <div className="relative hidden sm:block">
                <button
                  type="button"
                  onClick={() => {
                    setViewsMenuOpen((v) => !v);
                    setColsMenuOpen(false);
                    setExportMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] px-3.5 min-h-[40px] text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6] hover:border-[#7FD1C3] transition-colors whitespace-nowrap"
                >
                  <Bookmark className="h-4 w-4" />
                  <span>Views</span>
                </button>
                {viewsMenuOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-[20px] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] shadow-xl p-3 z-40 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                      Saved Views
                    </p>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newViewName}
                        onChange={(e) => setNewViewName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSaveView()}
                        placeholder="Name current view…"
                        className="flex-1 min-w-0 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC] dark:bg-[#141824] px-3 py-1.5 text-xs outline-none focus:border-[#7FD1C3]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveView}
                        className="h-8 w-8 rounded-full bg-[#7FD1C3] text-[#232A3F] flex items-center justify-center shrink-0 hover:bg-[#6BC4B5]"
                        aria-label="Save view"
                      >
                        <BookmarkPlus className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="max-h-48 overflow-y-auto hms-scroll space-y-1">
                      {savedViews.length === 0 ? (
                        <p className="text-xs text-[#232A3F]/50 dark:text-[#EEF0F6]/50 py-2 text-center">
                          No saved views yet.
                        </p>
                      ) : (
                        savedViews.map((v) => (
                          <div key={v.id} className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-[#F6F3EC] dark:hover:bg-[#141824]">
                            <button
                              type="button"
                              onClick={() => applyView(v)}
                              className="flex-1 min-w-0 text-left text-xs font-semibold truncate text-[#232A3F] dark:text-[#EEF0F6]"
                            >
                              {v.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteView(v.id)}
                              aria-label={`Delete view ${v.name}`}
                              className="text-[#232A3F]/45 hover:text-rose-600 p-1"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Show / Hide Columns */}
              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => {
                    setColsMenuOpen((v) => !v);
                    setViewsMenuOpen(false);
                    setExportMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] px-3.5 min-h-[40px] text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6] hover:border-[#7FD1C3] transition-colors whitespace-nowrap"
                >
                  <Columns3 className="h-4 w-4" />
                  <span>Columns</span>
                </button>
                {colsMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 rounded-[20px] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] shadow-xl p-3 z-40 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                        Visible Columns
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setColumnOrder(columns.map((c) => c.id));
                          setVisibleIds(columns.filter((c) => !c.defaultHidden).map((c) => c.id));
                        }}
                        className="text-[11px] font-semibold text-[#232A3F]/70 dark:text-[#7FD1C3] hover:underline"
                      >
                        Reset
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto hms-scroll space-y-1">
                      {columnOrder.map((id) => {
                        const col = colMap.get(id);
                        if (!col) return null;
                        const checked = visibleIds.includes(id);
                        return (
                          <label
                            key={id}
                            className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-medium hover:bg-[#F6F3EC] dark:hover:bg-[#141824] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={checked && visibleIds.length === 1}
                              onChange={() => {
                                setVisibleIds((prev) =>
                                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                                );
                              }}
                              className="rounded accent-[#232A3F] dark:accent-[#7FD1C3]"
                            />
                            <span className="truncate">{col.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Density Toggle */}
              <button
                type="button"
                onClick={() => setDensity((d) => (d === 'comfortable' ? 'compact' : 'comfortable'))}
                aria-label={`Switch to ${density === 'comfortable' ? 'compact' : 'comfortable'} density`}
                title={`Density: ${density === 'comfortable' ? 'Comfortable' : 'Compact'}`}
                className="hidden md:inline-flex items-center justify-center h-10 w-10 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6] hover:border-[#7FD1C3] transition-colors"
              >
                {density === 'comfortable' ? <Rows3 className="h-4 w-4" /> : <Rows4 className="h-4 w-4" />}
              </button>

              {/* Export Menu */}
              <div className="relative">
                <button
                  type="button"
                  disabled={Boolean(exporting)}
                  onClick={() => {
                    setExportMenuOpen((v) => !v);
                    setColsMenuOpen(false);
                    setViewsMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] px-3.5 min-h-[40px] text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6] hover:border-[#7FD1C3] transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  <span>{exporting ? `Exporting…` : 'Export'}</span>
                </button>
                {exportMenuOpen && (
                  <div className="absolute right-0 mt-2 w-48 rounded-[20px] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] shadow-xl p-2 z-40 space-y-1">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[#F6F3EC] dark:hover:bg-[#141824] text-left"
                    >
                      <FileText className="h-4 w-4 text-[#232A3F]/65 dark:text-[#EEF0F6]/65" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportServer('excel')}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[#F6F3EC] dark:hover:bg-[#141824] text-left"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                      Export Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportServer('pdf')}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[#F6F3EC] dark:hover:bg-[#141824] text-left"
                    >
                      <FileText className="h-4 w-4 text-rose-600" />
                      Export PDF
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Active Filter Chips */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1 rounded-full bg-[#CFE5F8] text-[#232A3F] px-3 py-1 text-xs font-medium"
                >
                  <span>{chip.label}</span>
                  <button
                    type="button"
                    onClick={chip.remove}
                    aria-label={`Remove filter ${chip.label}`}
                    className="h-4 w-4 rounded-full hover:bg-[#232A3F]/15 flex items-center justify-center"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline px-2 py-1"
              >
                Clear all
              </button>
            </div>
          )}

          {/* Bulk Action Bar */}
          {selectedRows.length > 0 && visibleBulkActions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#232A3F] text-[#EEF0F6] px-4 py-2.5">
              <span className="text-xs font-semibold">
                {fmtPlural(selectedRows.length, itemLabel[0], itemLabel[1])} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {visibleBulkActions.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      const clear = () => setSelectedIds(new Set());
                      if (act.confirmTitle || act.confirmMessage) {
                        setConfirmState({
                          title: act.confirmTitle ?? act.label,
                          message: act.confirmMessage
                            ? act.confirmMessage(selectedRows)
                            : `Apply "${act.label}" to ${fmtPlural(selectedRows.length, itemLabel[0], itemLabel[1])}?`,
                          confirmLabel: act.label,
                          onConfirm: () => act.onClick(selectedRows, clear),
                        });
                      } else {
                        act.onClick(selectedRows, clear);
                      }
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                      act.variant === 'danger'
                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                        : 'bg-[#7FD1C3] text-[#232A3F] hover:bg-[#6BC4B5]',
                    )}
                  >
                    {act.icon}
                    {act.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-xs text-[#EEF0F6]/75 hover:text-white px-2 py-1"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Loading State */}
        {loading ? (
          <>
            {/* Desktop Skeleton */}
            <div className="hidden md:block p-4 space-y-2.5" aria-label="Loading table">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="grid grid-cols-6 gap-3">
                  <Skeleton className="h-9 col-span-2" />
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                </div>
              ))}
            </div>
            {/* Mobile Skeleton Cards */}
            <div className="md:hidden p-3 space-y-3" aria-label="Loading cards">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-[20px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-4 space-y-2.5">
                  <Skeleton className="h-5 w-1/2" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ))}
            </div>
          </>
        ) : error ? (
          /* Error State with Retry */
          <div className="p-10 text-center space-y-3">
            <span className="h-12 w-12 rounded-full bg-rose-100 text-rose-700 inline-flex items-center justify-center mx-auto">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">Unable to load data</h3>
            <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 max-w-md mx-auto">{error}</p>
            {onRetry && (
              <Button type="button" variant="secondary" onClick={onRetry}>
                <RefreshCw className="h-4 w-4" />
                Retry
              </Button>
            )}
          </div>
        ) : pageData.length === 0 ? (
          /* Empty State */
          <div className="p-12 text-center space-y-3">
            <span className="h-12 w-12 rounded-full bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F]/50 dark:text-[#EEF0F6]/50 inline-flex items-center justify-center mx-auto">
              <Filter className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">{emptyTitle}</h3>
            <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 max-w-md mx-auto">
              {emptyDescription}
            </p>
            {activeChips.length > 0 && (
              <Button type="button" variant="secondary" onClick={clearAllFilters}>
                Clear all filters
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table View (sticky header + sticky first column + drag reorder + resize) */}
            <div className="hidden md:block overflow-x-auto max-h-[68vh] hms-scroll relative">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-20 bg-[#F6F3EC] dark:bg-[#141824] border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                  <tr>
                    {hasSelectionCol && (
                      <th className="sticky left-0 z-30 w-[44px] min-w-[44px] bg-[#F6F3EC] dark:bg-[#141824] px-3 py-3 border-r border-[#232A3F]/6 dark:border-[#EEF0F6]/6">
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={toggleSelectAllPage}
                          aria-label="Select all rows on page"
                          className="rounded accent-[#232A3F] dark:accent-[#7FD1C3]"
                        />
                      </th>
                    )}

                    {activeColumns.map((col, idx) => {
                      const sortIdx = sorts.findIndex((s) => s.id === col.id);
                      const sortRule = sortIdx >= 0 ? sorts[sortIdx] : null;
                      const isFirst = idx === 0;
                      const isDragOver = dragOverColId === col.id;
                      const widthStyle = colWidths[col.id] ? { width: colWidths[col.id], minWidth: colWidths[col.id] } : { minWidth: col.minWidth ?? 100 };

                      return (
                        <th
                          key={col.id}
                          draggable
                          onDragStart={() => {
                            dragColId.current = col.id;
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverColId(col.id);
                          }}
                          onDragLeave={() => setDragOverColId((c) => (c === col.id ? null : c))}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleColDrop(col.id);
                          }}
                          style={widthStyle}
                          className={cn(
                            headerPad,
                            'group relative select-none text-[11px] font-bold uppercase tracking-wider text-[#232A3F]/70 dark:text-[#EEF0F6]/70 whitespace-nowrap bg-[#F6F3EC] dark:bg-[#141824]',
                            isFirst && `sticky ${stickyFirstLeft} z-30 border-r border-[#232A3F]/8 dark:border-[#EEF0F6]/8`,
                            isDragOver && 'ring-2 ring-inset ring-[#7FD1C3]',
                            col.align === 'right' && 'text-right',
                            col.align === 'center' && 'text-center',
                          )}
                        >
                          <div
                            className={cn(
                              'flex items-center gap-1',
                              col.align === 'right' && 'justify-end',
                              col.align === 'center' && 'justify-center',
                            )}
                          >
                            <GripVertical
                              className="h-3 w-3 opacity-0 group-hover:opacity-45 cursor-grab shrink-0"
                              aria-hidden="true"
                            />
                            {col.sortable !== false ? (
                              <button
                                type="button"
                                onClick={(e) => handleSortClick(col.id, e.shiftKey)}
                                title="Click to sort · Shift+Click for multi-column sort"
                                className="inline-flex items-center gap-1 hover:text-[#232A3F] dark:hover:text-[#EEF0F6] transition-colors"
                              >
                                <span>{col.label}</span>
                                {sortRule ? (
                                  <span className="inline-flex items-center gap-0.5 text-[#232A3F] dark:text-[#7FD1C3]">
                                    {sortRule.dir === 'asc' ? (
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    )}
                                    {sorts.length > 1 && (
                                      <span className="text-[9px] font-bold tabular-nums">{sortIdx + 1}</span>
                                    )}
                                  </span>
                                ) : (
                                  <ArrowUpDown className="h-3 w-3 opacity-35" />
                                )}
                              </button>
                            ) : (
                              <span>{col.label}</span>
                            )}
                          </div>

                          {/* Column Resize Handle */}
                          <span
                            role="separator"
                            aria-orientation="vertical"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const th = (e.currentTarget as HTMLElement).parentElement;
                              const startW = colWidths[col.id] ?? th?.offsetWidth ?? 140;
                              resizingRef.current = { id: col.id, startX: e.clientX, startW };
                              document.body.style.cursor = 'col-resize';
                            }}
                            className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#7FD1C3]/60 transition-colors"
                          />
                        </th>
                      );
                    })}

                    {visibleRowActions.length > 0 && (
                      <th className={cn(headerPad, 'text-right text-[11px] font-bold uppercase tracking-wider text-[#232A3F]/70 dark:text-[#EEF0F6]/70 whitespace-nowrap bg-[#F6F3EC] dark:bg-[#141824]')}>
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                  {pageData.map((row) => {
                    const isSelected = selectedIds.has(row.id);
                    return (
                      <tr
                        key={row.id}
                        onClick={() => openRowDrawer(row)}
                        className={cn(
                          'group transition-colors',
                          (renderDrawer || onRowClick) && 'cursor-pointer',
                          isSelected
                            ? 'bg-[#CDEFE8]/50 dark:bg-[#7FD1C3]/10'
                            : 'hover:bg-[#F6F3EC]/70 dark:hover:bg-[#141824]/60',
                        )}
                      >
                        {hasSelectionCol && (
                          <td
                            onClick={(e) => e.stopPropagation()}
                            className={cn(
                              'sticky left-0 z-10 w-[44px] min-w-[44px] px-3 border-r border-[#232A3F]/6 dark:border-[#EEF0F6]/6',
                              isSelected
                                ? 'bg-[#CDEFE8]/90 dark:bg-[#1D2D34]'
                                : 'bg-[#FFFFFF] dark:bg-[#1D2334] group-hover:bg-[#F6F3EC] dark:group-hover:bg-[#181E2D]',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectRow(row.id)}
                              aria-label="Select row"
                              className="rounded accent-[#232A3F] dark:accent-[#7FD1C3]"
                            />
                          </td>
                        )}

                        {activeColumns.map((col, idx) => {
                          const isFirst = idx === 0;
                          return (
                            <td
                              key={col.id}
                              className={cn(
                                cellPad,
                                'text-[#232A3F] dark:text-[#EEF0F6] whitespace-nowrap',
                                isFirst &&
                                  cn(
                                    'sticky z-10 border-r border-[#232A3F]/8 dark:border-[#EEF0F6]/8 font-medium',
                                    stickyFirstLeft,
                                    isSelected
                                      ? 'bg-[#CDEFE8]/90 dark:bg-[#1D2D34]'
                                      : 'bg-[#FFFFFF] dark:bg-[#1D2334] group-hover:bg-[#F6F3EC] dark:group-hover:bg-[#181E2D]',
                                  ),
                                col.align === 'right' && 'text-right tabular-nums',
                                col.align === 'center' && 'text-center',
                              )}
                            >
                              {col.render ? col.render(row) : (String(col.accessor(row) ?? '—') || '—')}
                            </td>
                          );
                        })}

                        {visibleRowActions.length > 0 && (
                          <td
                            onClick={(e) => e.stopPropagation()}
                            className={cn(cellPad, 'text-right whitespace-nowrap')}
                          >
                            <div className="inline-flex items-center gap-1 justify-end">
                              {visibleRowActions
                                .filter((a) => !a.hidden || !a.hidden(row))
                                .map((action) => (
                                  <button
                                    key={action.id}
                                    type="button"
                                    onClick={() => handleRowAction(action, row)}
                                    title={action.label}
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap',
                                      action.variant === 'danger'
                                        ? 'border border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40'
                                        : action.variant === 'primary'
                                          ? 'bg-[#7FD1C3] text-[#232A3F] hover:bg-[#6BC4B5]'
                                          : 'border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#F6F3EC] dark:hover:bg-[#141824]',
                                    )}
                                  >
                                    {action.icon}
                                    <span>{action.label}</span>
                                  </button>
                                ))}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View (<768px) — zero horizontal page scroll at 375px */}
            <div className="md:hidden divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
              {pageData.map((row) =>
                renderMobileCard ? (
                  <div key={row.id} className="p-3">
                    {renderMobileCard(row, () => openRowDrawer(row))}
                  </div>
                ) : (
                  <div
                    key={row.id}
                    onClick={() => openRowDrawer(row)}
                    className="p-4 space-y-2.5 active:bg-[#F6F3EC] dark:active:bg-[#141824] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#232A3F] dark:text-[#EEF0F6]">
                          {mobilePrimaryCol?.render
                            ? mobilePrimaryCol.render(row)
                            : String(mobilePrimaryCol?.accessor(row) ?? '—')}
                        </div>
                        {mobileSecondaryCol && (
                          <div className="text-xs text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
                            {mobileSecondaryCol.render
                              ? mobileSecondaryCol.render(row)
                              : String(mobileSecondaryCol.accessor(row) ?? '—')}
                          </div>
                        )}
                      </div>
                      {hasSelectionCol && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(row.id)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSelectRow(row.id)}
                          aria-label="Select item"
                          className="h-5 w-5 rounded accent-[#232A3F] dark:accent-[#7FD1C3]"
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                      {mobileDetailCols.slice(0, 6).map((col) => (
                        <div key={col.id} className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#232A3F]/50 dark:text-[#EEF0F6]/50 block">
                            {col.label}
                          </span>
                          <span className="text-[#232A3F] dark:text-[#EEF0F6] truncate block">
                            {col.render ? col.render(row) : (String(col.accessor(row) ?? '—') || '—')}
                          </span>
                        </div>
                      ))}
                    </div>

                    {visibleRowActions.length > 0 && (
                      <div
                        className="flex flex-wrap gap-2 pt-2 border-t border-[#232A3F]/8 dark:border-[#EEF0F6]/8"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {visibleRowActions
                          .filter((a) => !a.hidden || !a.hidden(row))
                          .map((action) => (
                            <button
                              key={action.id}
                              type="button"
                              onClick={() => handleRowAction(action, row)}
                              className={cn(
                                'min-h-[40px] inline-flex items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors',
                                action.variant === 'danger'
                                  ? 'border border-rose-200 text-rose-700 dark:border-rose-900 dark:text-rose-300'
                                  : action.variant === 'primary'
                                    ? 'bg-[#7FD1C3] text-[#232A3F]'
                                    : 'border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 text-[#232A3F] dark:text-[#EEF0F6]',
                              )}
                            >
                              {action.icon}
                              {action.label}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                ),
              )}
            </div>
          </>
        )}

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/45 dark:bg-[#141824]/45 text-xs text-[#232A3F]/70 dark:text-[#EEF0F6]/70">
          <div className="flex flex-wrap items-center gap-3">
            <span className="tabular-nums">
              Showing{' '}
              <strong className="text-[#232A3F] dark:text-[#EEF0F6]">
                {sortedData.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, sortedData.length)}
              </strong>{' '}
              of{' '}
              <strong className="text-[#232A3F] dark:text-[#EEF0F6]">
                {fmtPlural(sortedData.length, itemLabel[0], itemLabel[1])}
              </strong>
              {sortedData.length !== data.length && ` (filtered from ${data.length})`}
            </span>

            <label className="inline-flex items-center gap-1.5">
              <span>Rows</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Rows per page"
                className="rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] px-2.5 py-1 text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6] outline-none focus:border-[#7FD1C3]"
              >
                {pageSizeOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] px-3 font-semibold text-[#232A3F] dark:text-[#EEF0F6] disabled:opacity-40 hover:border-[#7FD1C3] transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <span className="font-semibold tabular-nums text-[#232A3F] dark:text-[#EEF0F6]">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] px-3 font-semibold text-[#232A3F] dark:text-[#EEF0F6] disabled:opacity-40 hover:border-[#7FD1C3] transition-colors"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Column Filters Slide-Over Drawer */}
      {filtersOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#141824]/55 backdrop-blur-[2px]"
          onClick={() => setFiltersOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Column filters"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm h-full bg-[#FFFFFF] dark:bg-[#1D2334] border-l border-[#232A3F]/15 dark:border-[#EEF0F6]/15 shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-5 w-5 text-[#232A3F] dark:text-[#7FD1C3]" />
                <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">Filters</h2>
              </div>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="Close filters"
                className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-[#F6F3EC] dark:hover:bg-[#141824]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto hms-scroll p-5 space-y-4">
              {filterableColumns.map((col) => (
                <div key={col.id} className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
                    {col.label}
                  </label>
                  {col.filterType === 'text' && (
                    <input
                      type="text"
                      value={filters[col.id] ?? ''}
                      onChange={(e) => {
                        setFilters((f) => ({ ...f, [col.id]: e.target.value }));
                        setPage(1);
                      }}
                      placeholder={col.filterPlaceholder ?? `Filter by ${col.label.toLowerCase()}…`}
                      className="w-full min-h-[42px] rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC]/60 dark:bg-[#141824] px-3.5 text-sm outline-none focus:border-[#7FD1C3]"
                    />
                  )}
                  {col.filterType === 'select' && (
                    <select
                      value={filters[col.id] ?? ''}
                      onChange={(e) => {
                        setFilters((f) => ({ ...f, [col.id]: e.target.value }));
                        setPage(1);
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC]/60 dark:bg-[#141824] px-3.5 text-sm outline-none focus:border-[#7FD1C3]"
                    >
                      <option value="">All {col.label}</option>
                      {(col.filterOptions ?? []).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {col.filterType === 'numberRange' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={filters[`${col.id}_min`] ?? ''}
                        onChange={(e) => {
                          setFilters((f) => ({ ...f, [`${col.id}_min`]: e.target.value }));
                          setPage(1);
                        }}
                        placeholder="Min"
                        className="w-full min-h-[42px] rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC]/60 dark:bg-[#141824] px-3 text-sm outline-none focus:border-[#7FD1C3]"
                      />
                      <input
                        type="number"
                        value={filters[`${col.id}_max`] ?? ''}
                        onChange={(e) => {
                          setFilters((f) => ({ ...f, [`${col.id}_max`]: e.target.value }));
                          setPage(1);
                        }}
                        placeholder="Max"
                        className="w-full min-h-[42px] rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC]/60 dark:bg-[#141824] px-3 text-sm outline-none focus:border-[#7FD1C3]"
                      />
                    </div>
                  )}
                  {col.filterType === 'dateRange' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={filters[`${col.id}_from`] ?? ''}
                        onChange={(e) => {
                          setFilters((f) => ({ ...f, [`${col.id}_from`]: e.target.value }));
                          setPage(1);
                        }}
                        aria-label={`${col.label} from`}
                        className="w-full min-h-[42px] rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC]/60 dark:bg-[#141824] px-2.5 text-xs outline-none focus:border-[#7FD1C3]"
                      />
                      <input
                        type="date"
                        value={filters[`${col.id}_to`] ?? ''}
                        onChange={(e) => {
                          setFilters((f) => ({ ...f, [`${col.id}_to`]: e.target.value }));
                          setPage(1);
                        }}
                        aria-label={`${col.label} to`}
                        className="w-full min-h-[42px] rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC]/60 dark:bg-[#141824] px-2.5 text-xs outline-none focus:border-[#7FD1C3]"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-between gap-2">
              <Button type="button" variant="secondary" onClick={clearAllFilters}>
                Clear All
              </Button>
              <Button type="button" onClick={() => setFiltersOpen(false)}>
                Apply Filters ({sortedData.length})
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Row Detail Slide-Over Drawer */}
      {drawerRow && renderDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#141824]/55 backdrop-blur-[2px]"
          onClick={() => setDrawerRow(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={drawerTitle ? drawerTitle(drawerRow) : 'Record details'}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl h-full bg-[#FFFFFF] dark:bg-[#1D2334] border-l border-[#232A3F]/15 dark:border-[#EEF0F6]/15 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-between gap-2 shrink-0">
              <h2 className="text-lg font-bold text-[#232A3F] dark:text-[#EEF0F6] truncate">
                {drawerTitle ? drawerTitle(drawerRow) : 'Record Details'}
              </h2>
              <button
                type="button"
                onClick={() => setDrawerRow(null)}
                aria-label="Close drawer"
                className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-[#F6F3EC] dark:hover:bg-[#141824] shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto hms-scroll p-5">
              {renderDrawer(drawerRow, () => setDrawerRow(null))}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#141824]/60 backdrop-blur-[2px] p-4"
          onClick={() => setConfirmState(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[20px] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <span className="h-10 w-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">{confirmState.title}</h3>
                <p className="text-sm text-[#232A3F]/70 dark:text-[#EEF0F6]/70 mt-1">{confirmState.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setConfirmState(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={async () => {
                  await confirmState.onConfirm();
                  setConfirmState(null);
                }}
              >
                {confirmState.confirmLabel}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
