import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarCheck,
  CalendarPlus,
  Clock,
  FileText,
  FlaskConical,
  Pill,
  Receipt,
  Search,
  Star,
  Stethoscope,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { NAV_ITEMS } from '../../lib/constants';
import { getNavIcon } from '../../lib/navIcons';
import { fmtCurrency, fmtDateOnly, fmtEnum } from '../../lib/utils';
import { useFavoritesStore } from '../../store/favorites.store';
import { usePermission } from '../../hooks/usePermission';
import { Skeleton } from '../ui/Primitives';

const RECENT_KEY = 'evercare_recent_searches_v1';

const ROUTE_SYNONYMS: Record<string, string> = {
  '/': 'home executive kpi summary dashboard overview',
  '/emergency': 'er ed trauma triage urgent casualty siren',
  '/dashboard': 'ops floor live capacity bottlenecks overview',
  '/patients': 'directory mrn pat opd registration demographics blood',
  '/appointments': 'booking schedule slot queue token visit',
  '/emr': 'medical records soap diagnosis notes allergies history chart',
  '/prescriptions': 'rx medication drugs dosage pharmacy order',
  '/doctors': 'physicians consultants specialists surgeons fees',
  '/vitals': 'bp spo2 temperature pulse heart rate news2 acuity',
  '/admissions': 'ipd inpatient admit discharge transfer bed',
  '/wards': 'beds room occupancy floor cabin general',
  '/icu': 'critical care ventilator sofa news2 intensive',
  '/surgery': 'ot operation theater operating room anesthesia',
  '/ambulances': 'fleet dispatch ems transport vehicle',
  '/pharmacy': 'medicine drug stock fefo batch dispense',
  '/lab': 'lis laboratory pathology test sample result',
  '/radiology': 'ris x-ray xray ct mri ultrasound imaging scan',
  '/inventory': 'low stock out of stock reorder alerts supply',
  '/suppliers': 'vendors procurement purchase order po',
  '/billing': 'invoice bill charge refund net collected receipt',
  '/payments': 'cash register drawer collection pos bKash card',
  '/insurance': 'claims tpa pre-auth policy payer',
  '/rcm': 'revenue cycle charge capture ar aging',
  '/ar-ap': 'accounts receivable payable ledger open balance',
  '/employees': 'staff hr personnel directory salary',
  '/shifts': 'roster schedule duty rotation',
  '/attendance': 'checkin check-in biometric absence',
  '/leaves': 'vacation time off sick leave approval',
  '/payroll': 'salary payslip disbursement wage',
  '/reports': 'analytics export charts revenue occupancy',
  '/audit': 'logs trail security compliance history',
  '/settings': 'rbac roles permissions admin config',
  '/profile': 'account password 2fa security',
  '/quality': 'nabh jci accreditation capa incident',
  '/crm': 'campaigns leads outreach camp',
  '/interop': 'hl7 fhir integration endpoints api',
};

interface SearchResponse {
  query: string;
  patients: Array<{
    id: string;
    patientCode: string;
    firstName: string;
    lastName: string;
    phone: string;
    bloodGroup: string | null;
    gender?: string | null;
    city?: string | null;
  }>;
  doctors: Array<{
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    designation: string;
    specialization: string | null;
    status?: string | null;
    department?: { name: string } | null;
  }>;
  appointments: Array<{
    id: string;
    scheduledAt: string;
    status: string;
    visitType: string;
    reason: string | null;
    patient: { id: string; firstName: string; lastName: string; patientCode: string };
    doctor: { id: string; firstName: string; lastName: string };
  }>;
  invoices: Array<{
    id: string;
    invoiceCode: string;
    totalAmount: number;
    paidAmount: number;
    status: string;
    createdAt: string;
    patient: { id: string; firstName: string; lastName: string; patientCode: string };
  }>;
  prescriptions: Array<{
    id: string;
    status: string;
    createdAt: string;
    notes: string | null;
    patient: { id: string; firstName: string; lastName: string; patientCode: string };
    doctor: { firstName: string; lastName: string };
    items: Array<{ medicineName: string }>;
  }>;
  labOrders: Array<{
    id: string;
    orderCode: string;
    status: string;
    priority: string;
    orderedAt: string;
    patient: { id: string; firstName: string; lastName: string; patientCode: string };
    items: Array<{ labTest: { name: string } }>;
  }>;
  inventory: Array<{
    id: string;
    code: string;
    name: string;
    genericName: string;
    category: string;
    strength: string;
    unitPrice: number;
    reorderLevel: number;
    totalQty: number;
  }>;
}

interface SearchResultItem {
  id: string;
  category:
    | 'Actions'
    | 'Pinned Favorites'
    | 'Recent Searches'
    | 'Pages & Modules'
    | 'Patients'
    | 'Doctors & Staff'
    | 'Appointments'
    | 'Billing & Invoices'
    | 'Prescriptions'
    | 'Lab Orders'
    | 'Pharmacy & Inventory';
  label: string;
  sublabel: string;
  actionLabel: string;
  to?: string;
  searchQuery?: string;
  iconName?: string;
  iconKind: 'nav' | 'patient' | 'doctor' | 'appointment' | 'invoice' | 'rx' | 'lab' | 'inventory' | 'recent' | 'action' | 'star';
  badge?: string;
}

function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecent(q: string): string[] {
  const clean = q.trim();
  if (!clean) return loadRecent();
  const next = [clean, ...loadRecent().filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'ig'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={i}
            className="rounded px-0.5 bg-[#FBEBB5] text-[#232A3F] font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

interface UniversalSearchModalProps {
  open: boolean;
  initialQuery?: string;
  onClose: () => void;
  restoreFocusRef?: React.RefObject<HTMLElement | null>;
}

export function UniversalSearchModal({
  open,
  initialQuery = '',
  onClose,
  restoreFocusRef,
}: UniversalSearchModalProps) {
  const navigate = useNavigate();
  const { hasRole } = usePermission();
  const { pinned } = useFavoritesStore();

  const [inputValue, setInputValue] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [activeIdx, setActiveIdx] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecent());

  const inputRef = useRef<HTMLInputElement | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setInputValue(initialQuery);
    setDebouncedQuery(initialQuery.trim());
    setRecentSearches(loadRecent());
    setActiveIdx(0);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 15);
    return () => window.clearTimeout(id);
  }, [open, initialQuery]);

  // Debounce backend query
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      setDebouncedQuery(inputValue.trim());
    }, 180);
    return () => window.clearTimeout(t);
  }, [inputValue, open]);

  // Close on Escape globally while open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        window.setTimeout(() => restoreFocusRef?.current?.focus(), 10);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, restoreFocusRef]);

  const { data: searchData, isFetching, isError } = useQuery<SearchResponse>({
    queryKey: ['universal-search', debouncedQuery],
    queryFn: () => apiFetch<SearchResponse>(`/search?q=${encodeURIComponent(debouncedQuery)}&limit=5`),
    enabled: open,
    staleTime: 15_000,
  });

  const isTyping = inputValue.trim() !== debouncedQuery;
  const q = inputValue.trim().toLowerCase();

  const groupedResults = useMemo(() => {
    const groups: Array<{ category: SearchResultItem['category']; items: SearchResultItem[] }> = [];

    if (!q) {
      // Quick actions
      groups.push({
        category: 'Actions',
        items: [
          {
            id: 'act-new-appt',
            category: 'Actions',
            label: 'New Appointment',
            sublabel: 'Schedule an outpatient consultation or follow-up',
            actionLabel: 'Create',
            to: '/appointments?new=1',
            iconKind: 'action',
          },
          {
            id: 'act-patients',
            category: 'Actions',
            label: 'Open Patient Directory',
            sublabel: 'Search, filter, export, and register patients',
            actionLabel: 'Open',
            to: '/patients',
            iconKind: 'patient',
          },
          {
            id: 'act-billing',
            category: 'Actions',
            label: 'Go to Billing & Invoices',
            sublabel: 'View Net Collected, open invoices, and refunds',
            actionLabel: 'Go to Billing',
            to: '/billing',
            iconKind: 'invoice',
          },
        ],
      });

      // Recent searches
      if (recentSearches.length > 0) {
        groups.push({
          category: 'Recent Searches',
          items: recentSearches.map((term, idx) => ({
            id: `recent-${idx}-${term}`,
            category: 'Recent Searches',
            label: term,
            sublabel: 'Repeat recent universal search',
            actionLabel: 'Search',
            searchQuery: term,
            iconKind: 'recent',
          })),
        });
      }

      // Pinned ★ Favorites
      const favItems = NAV_ITEMS.filter(
        (item) => pinned.includes(item.to) && (!item.roles || hasRole(...item.roles)),
      ).slice(0, 8);
      if (favItems.length > 0) {
        groups.push({
          category: 'Pinned Favorites',
          items: favItems.map((item) => ({
            id: `fav-${item.to}`,
            category: 'Pinned Favorites',
            label: item.label,
            sublabel: `${item.group} · ${item.description}`,
            actionLabel: 'Open',
            to: item.to,
            iconName: item.icon,
            iconKind: 'star',
          })),
        });
      }

      return groups;
    }

    // 1. Pages & Modules (all 93 routes, RBAC filtered, synonyms included)
    const matchedPages: SearchResultItem[] = NAV_ITEMS.filter((item) => {
      if (item.roles && !hasRole(...item.roles)) return false;
      const syn = ROUTE_SYNONYMS[item.to] ?? '';
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.subGroup ?? '').toLowerCase().includes(q) ||
        item.to.toLowerCase().includes(q) ||
        syn.includes(q)
      );
    })
      .slice(0, 8)
      .map((item) => ({
        id: `page-${item.to}`,
        category: 'Pages & Modules',
        label: item.label,
        sublabel: `${item.group} · ${item.description}`,
        actionLabel: 'Open Page',
        to: item.to,
        iconName: item.icon,
        iconKind: 'nav',
      }));

    if (matchedPages.length > 0) {
      groups.push({ category: 'Pages & Modules', items: matchedPages });
    }

    // 2. Patients
    const patients = (searchData?.patients ?? []).map<SearchResultItem>((p) => ({
      id: `pat-${p.id}`,
      category: 'Patients',
      label: `${p.firstName} ${p.lastName}`,
      sublabel: `${p.patientCode}${p.phone ? ` · ${p.phone}` : ''}${p.bloodGroup ? ` · Blood ${p.bloodGroup}` : ''}${p.city ? ` · ${p.city}` : ''}`,
      actionLabel: 'Open Patient',
      to: `/patients?search=${encodeURIComponent(p.patientCode || `${p.firstName} ${p.lastName}`)}`,
      iconKind: 'patient',
      badge: p.bloodGroup ?? undefined,
    }));
    if (patients.length > 0) groups.push({ category: 'Patients', items: patients });

    // 3. Doctors & Staff
    const doctors = (searchData?.doctors ?? []).map<SearchResultItem>((d) => {
      const full = `${d.firstName} ${d.lastName}`;
      const isDoc = /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|orthop|gynecol|radiolog|anesthes/i.test(
        `${d.designation ?? ''} ${d.specialization ?? ''}`,
      );
      const displayName = isDoc && !/^dr\.?\s/i.test(full) ? `Dr. ${full}` : full;
      return {
        id: `doc-${d.id}`,
        category: 'Doctors & Staff',
        label: displayName,
        sublabel: `${d.employeeCode} · ${d.designation}${d.specialization ? ` (${d.specialization})` : ''}${d.department?.name ? ` · ${d.department.name}` : ''}`,
        actionLabel: isDoc ? 'New Appointment' : 'Open Profile',
        to: isDoc
          ? `/appointments?doctorId=${encodeURIComponent(d.id)}`
          : `/employees?search=${encodeURIComponent(d.employeeCode)}`,
        iconKind: 'doctor',
        badge: d.department?.name ?? undefined,
      };
    });
    if (doctors.length > 0) groups.push({ category: 'Doctors & Staff', items: doctors });

    // 4. Appointments
    const appts = (searchData?.appointments ?? []).map<SearchResultItem>((a) => ({
      id: `appt-${a.id}`,
      category: 'Appointments',
      label: `${a.patient.firstName} ${a.patient.lastName} · ${fmtEnum(a.visitType)}`,
      sublabel: `${fmtDateOnly(a.scheduledAt)} · Dr. ${a.doctor.firstName} ${a.doctor.lastName}${a.reason ? ` · ${a.reason}` : ''}`,
      actionLabel: 'View Slot',
      to: `/appointments?search=${encodeURIComponent(a.patient.patientCode || a.patient.firstName)}`,
      iconKind: 'appointment',
      badge: fmtEnum(a.status),
    }));
    if (appts.length > 0) groups.push({ category: 'Appointments', items: appts });

    // 5. Invoices
    const invs = (searchData?.invoices ?? []).map<SearchResultItem>((inv) => ({
      id: `inv-${inv.id}`,
      category: 'Billing & Invoices',
      label: `${inv.invoiceCode} — ${inv.patient.firstName} ${inv.patient.lastName}`,
      sublabel: `Total ${fmtCurrency(inv.totalAmount)} · Paid ${fmtCurrency(inv.paidAmount)} · ${fmtDateOnly(inv.createdAt)}`,
      actionLabel: 'Go to Billing',
      to: `/billing?search=${encodeURIComponent(inv.invoiceCode)}`,
      iconKind: 'invoice',
      badge: fmtEnum(inv.status),
    }));
    if (invs.length > 0) groups.push({ category: 'Billing & Invoices', items: invs });

    // 6. Prescriptions
    const rxs = (searchData?.prescriptions ?? []).map<SearchResultItem>((rx) => ({
      id: `rx-${rx.id}`,
      category: 'Prescriptions',
      label: `Rx · ${rx.patient.firstName} ${rx.patient.lastName}`,
      sublabel: `By Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}${rx.items.length > 0 ? ` · ${rx.items.map((i) => i.medicineName).join(', ')}` : ''}`,
      actionLabel: 'Open Rx',
      to: `/prescriptions?search=${encodeURIComponent(rx.patient.firstName)}`,
      iconKind: 'rx',
      badge: fmtEnum(rx.status),
    }));
    if (rxs.length > 0) groups.push({ category: 'Prescriptions', items: rxs });

    // 7. Lab Orders
    const labs = (searchData?.labOrders ?? []).map<SearchResultItem>((lo) => ({
      id: `lab-${lo.id}`,
      category: 'Lab Orders',
      label: `${lo.orderCode} — ${lo.patient.firstName} ${lo.patient.lastName}`,
      sublabel: `${lo.items.map((i) => i.labTest.name).join(', ') || 'Laboratory panel'} · ${fmtEnum(lo.priority)}`,
      actionLabel: 'Open Lab',
      to: `/lab?search=${encodeURIComponent(lo.orderCode)}`,
      iconKind: 'lab',
      badge: fmtEnum(lo.status),
    }));
    if (labs.length > 0) groups.push({ category: 'Lab Orders', items: labs });

    // 8. Inventory & Pharmacy
    const meds = (searchData?.inventory ?? []).map<SearchResultItem>((m) => ({
      id: `med-${m.id}`,
      category: 'Pharmacy & Inventory',
      label: `${m.name} (${m.strength})`,
      sublabel: `${m.code} · ${m.genericName} · ${m.category} · Stock: ${m.totalQty}`,
      actionLabel: 'View Stock',
      to: `/pharmacy?search=${encodeURIComponent(m.name)}`,
      iconKind: 'inventory',
      badge: m.totalQty === 0 ? 'Out of Stock' : m.totalQty <= m.reorderLevel ? 'Low Stock' : 'In Stock',
    }));
    if (meds.length > 0) groups.push({ category: 'Pharmacy & Inventory', items: meds });

    return groups;
  }, [q, searchData, hasRole, pinned, recentSearches]);

  const flatItems = useMemo(() => groupedResults.flatMap((g) => g.items), [groupedResults]);

  useEffect(() => {
    setActiveIdx(0);
  }, [debouncedQuery, flatItems.length]);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  if (!open) return null;

  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
  const showLoading = Boolean(q) && (isFetching || isTyping) && flatItems.filter((i) => i.category !== 'Pages & Modules').length === 0;

  const selectItem = (item: SearchResultItem) => {
    if (item.searchQuery) {
      setInputValue(item.searchQuery);
      setDebouncedQuery(item.searchQuery);
      setRecentSearches(saveRecent(item.searchQuery));
      inputRef.current?.focus();
      return;
    }
    if (inputValue.trim()) {
      setRecentSearches(saveRecent(inputValue.trim()));
    }
    onClose();
    if (item.to) navigate(item.to);
    window.setTimeout(() => restoreFocusRef?.current?.focus(), 20);
  };

  const clearRecent = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatItems[activeIdx];
      if (target) selectItem(target);
    }
  };

  const renderIcon = (item: SearchResultItem) => {
    switch (item.iconKind) {
      case 'patient':
        return UserRound;
      case 'doctor':
        return Stethoscope;
      case 'appointment':
        return CalendarCheck;
      case 'invoice':
        return Receipt;
      case 'rx':
        return FileText;
      case 'lab':
        return FlaskConical;
      case 'inventory':
        return Pill;
      case 'recent':
        return Clock;
      case 'action':
        return CalendarPlus;
      case 'star':
        return Star;
      default:
        return getNavIcon(item.iconName ?? 'LayoutDashboard');
    }
  };

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#141824]/60 backdrop-blur-[3px] p-3 sm:p-4 pt-6 sm:pt-16"
      onClick={() => {
        onClose();
        window.setTimeout(() => restoreFocusRef?.current?.focus(), 10);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Universal search"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-[20px] bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 shrink-0">
          <Search className="h-5 w-5 text-[#232A3F]/55 dark:text-[#EEF0F6]/55 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search patients, doctors, modules, IDs…"
            className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-[#232A3F] dark:text-[#EEF0F6] placeholder:text-[#232A3F]/45 dark:placeholder:text-[#EEF0F6]/45 outline-none min-h-[40px]"
            aria-label="Search patients, doctors, modules, IDs"
          />
          {inputValue && (
            <button
              type="button"
              onClick={() => {
                setInputValue('');
                setDebouncedQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="h-8 w-8 rounded-full flex items-center justify-center text-[#232A3F]/55 dark:text-[#EEF0F6]/55 hover:bg-[#F6F3EC] dark:hover:bg-[#141824] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center rounded-full bg-[#F6F3EC] dark:bg-[#141824] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#232A3F]/70 dark:text-[#EEF0F6]/70 shrink-0">
            Esc
          </kbd>
          <button
            type="button"
            onClick={() => {
              onClose();
              window.setTimeout(() => restoreFocusRef?.current?.focus(), 10);
            }}
            aria-label="Close universal search"
            className="sm:hidden h-11 w-11 rounded-full flex items-center justify-center text-[#232A3F]/70 dark:text-[#EEF0F6]/70 hover:bg-[#F6F3EC] dark:hover:bg-[#141824] shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Grouped Results */}
        <div className="flex-1 overflow-y-auto hms-scroll p-2 sm:p-3 space-y-3">
          {showLoading ? (
            <div className="space-y-2 p-1" aria-label="Searching records">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="flex items-center gap-3 p-2.5">
                  <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-2/5" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : isError && flatItems.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-rose-600">Unable to load live records right now.</p>
              <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                Try searching for a module name or check your connection.
              </p>
            </div>
          ) : flatItems.length === 0 ? (
            <div className="py-10 text-center space-y-2 px-4">
              <Search className="h-8 w-8 mx-auto text-[#232A3F]/30 dark:text-[#EEF0F6]/30" />
              <p className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                No matches found for &ldquo;{inputValue.trim()}&rdquo;
              </p>
              <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60 max-w-sm mx-auto">
                Try searching by patient name or ID (PAT-), doctor name or specialty, invoice code (INV-), lab order (LAB-), medicine, or module name.
              </p>
            </div>
          ) : (
            groupedResults.map((group) => (
              <div key={group.category} className="space-y-1">
                <div className="flex items-center justify-between px-3 pt-1 pb-0.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                    {group.category}
                  </p>
                  {group.category === 'Recent Searches' && (
                    <button
                      type="button"
                      onClick={clearRecent}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#232A3F]/55 dark:text-[#EEF0F6]/55 hover:text-rose-600 transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear
                    </button>
                  )}
                </div>

                {group.items.map((item) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const isActive = idx === activeIdx;
                  const Icon = renderIcon(item);
                  return (
                    <button
                      key={item.id}
                      ref={isActive ? activeRowRef : undefined}
                      type="button"
                      onClick={() => selectItem(item)}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`w-full min-h-[48px] flex items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left transition-colors ${
                        isActive
                          ? 'bg-[#7FD1C3] text-[#232A3F]'
                          : 'text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#F6F3EC] dark:hover:bg-[#141824]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-[#232A3F] text-[#7FD1C3]'
                              : item.iconKind === 'star'
                                ? 'bg-[#FBEBB5] text-[#232A3F]'
                                : 'bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6]'
                          }`}
                        >
                          <Icon className={`h-4 w-4 ${item.iconKind === 'star' ? 'fill-current' : ''}`} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-sm font-semibold truncate">
                              <HighlightMatch text={item.label} query={inputValue} />
                            </p>
                            {item.badge && (
                              <span
                                className={`hidden sm:inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                                  isActive
                                    ? 'bg-[#232A3F]/15 text-[#232A3F]'
                                    : item.badge === 'Out of Stock'
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                      : item.badge === 'Low Stock'
                                        ? 'bg-[#FBEBB5] text-[#232A3F]'
                                        : 'bg-[#232A3F]/8 dark:bg-[#EEF0F6]/10 text-[#232A3F]/75 dark:text-[#EEF0F6]/75'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-xs truncate ${
                              isActive ? 'text-[#232A3F]/80' : 'text-[#232A3F]/60 dark:text-[#EEF0F6]/60'
                            }`}
                          >
                            <HighlightMatch text={item.sublabel} query={inputValue} />
                          </p>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-[#232A3F] text-[#7FD1C3]'
                            : 'bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F]/70 dark:text-[#EEF0F6]/70'
                        }`}
                      >
                        <span className="hidden sm:inline">{item.actionLabel}</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}

          {Boolean(q) && (isFetching || isTyping) && flatItems.length > 0 && (
            <div className="px-3 py-1 text-[11px] text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
              Searching live hospital records…
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2.5 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/70 dark:bg-[#141824]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#232A3F]/65 dark:text-[#EEF0F6]/65 shrink-0">
          <span className="font-mono">↑↓ Navigate · Enter Open · Esc Close</span>
          <span>
            Shortcut: <kbd className="font-mono font-semibold">{isMac ? '⌘K' : 'Ctrl+K'}</kbd> · Modules · Patients · Staff · Records
          </span>
        </div>
      </div>
    </div>
  );
}
