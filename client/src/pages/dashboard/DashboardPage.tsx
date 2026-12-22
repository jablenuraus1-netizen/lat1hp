import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BedDouble,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  HeartPulse,
  Info,
  RefreshCw,
  Siren,
  Stethoscope,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../../lib/api';
import { useAuthStore } from '../../store/auth.store';
import { useUiStore } from '../../store/ui.store';
import { usePermission } from '../../hooks/usePermission';
import {
  fmtCurrency,
  fmtDateTime,
  fmtDoctorName,
  fmtEnum,
  fmtNumber,
} from '../../lib/utils';
import { Button, Card, Skeleton } from '../../components/ui/Primitives';
import { KpiCard, type KpiBadge, type KpiTone } from '../../components/ui/KpiCard';

interface DashboardSummary {
  lastUpdated?: string;
  kpis: {
    totalPatients: number;
    todayPatients?: number;
    activeStaff: number;
    availableDoctors?: number;
    todayAppointments: number;
    totalAppointments: number;
    activeAdmissions: number;
    admissionsToday?: number;
    dischargesToday?: number;
    totalBeds?: number;
    freeBeds?: number;
    occupiedBeds?: number;
    occupancyRate: number;
    icuOccupied?: number;
    icuTotal?: number;
    icuOccupancyPct?: number;
    grossRevenue?: number;
    refundedAmount?: number;
    totalRevenue: number;
    todayRevenue?: number;
    todayGrossRevenue?: number;
    todayRefunds?: number;
    pendingLabs: number;
    pendingRadiology?: number;
    pendingReports?: number;
    activeEmergency: number;
    erCritical?: number;
  };
  alerts: {
    id: string;
    label: string;
    count: number;
    severity: string;
    to?: string;
  }[];
  pendingTasks?: {
    id: string;
    title: string;
    count: number;
    category: string;
    to: string;
  }[];
  wardBreakdown?: {
    id: string;
    name: string;
    wardType: string;
    floor: string | null;
    totalBeds: number;
    occupied: number;
    available: number;
    turnover: number;
    occupancyPct: number;
  }[];
  flowSeries?: {
    date: string;
    label: string;
    appointments: number;
    admissions: number;
    emergency: number;
    total: number;
  }[];
  todayAppointmentsList?: {
    id: string;
    scheduledAt: string;
    status: string;
    patient: { firstName: string; lastName: string; patientCode: string };
    doctor: { firstName: string; lastName: string; department?: { name: string } | null };
  }[];
  upcomingAppointments: {
    id: string;
    scheduledAt: string;
    status: string;
    patient: { firstName: string; lastName: string; patientCode: string };
    doctor: { firstName: string; lastName: string; department?: { name: string } | null };
  }[];
}

function getTimeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

// Sparkline rendered via shared KpiCard component

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const darkMode = useUiStore((s) => s.darkMode);
  const { hasRole } = usePermission();

  const [flowRange, setFlowRange] = useState<7 | 30 | 90>(7);

  const { data, isLoading, isFetching, error, refetch } = useQuery<DashboardSummary>({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiFetch<DashboardSummary>('/dashboard/summary'),
  });

  const canViewRevenue = hasRole('ADMIN', 'ACCOUNTANT', 'RECEPTIONIST');

  const roleActions = useMemo(() => {
    if (hasRole('ACCOUNTANT')) {
      return {
        secondary: [
          { label: 'Accounts Receivable & Payable', to: '/ar-ap' },
          { label: 'Payments & Cash Register', to: '/payments' },
        ],
        primary: { label: 'Billing & Invoices', to: '/billing' },
      };
    }
    if (hasRole('HR')) {
      return {
        secondary: [
          { label: 'Leave Requests', to: '/leaves' },
          { label: 'Shift Roster', to: '/shifts' },
        ],
        primary: { label: 'Employees', to: '/employees' },
      };
    }
    if (hasRole('DOCTOR')) {
      return {
        secondary: [
          { label: 'Medical Records (EMR)', to: '/emr' },
          { label: 'Laboratory (LIS)', to: '/lab' },
        ],
        primary: { label: 'Doctor Portal', to: '/portal/doctor' },
      };
    }
    if (hasRole('NURSE')) {
      return {
        secondary: [
          { label: 'Vitals', to: '/vitals' },
          { label: 'Wards & Beds', to: '/wards' },
        ],
        primary: { label: 'Nurse Portal', to: '/portal/nurse' },
      };
    }
    return {
      secondary: [
        { label: 'Reports & Analytics', to: '/reports' },
        { label: 'Patient Directory', to: '/patients' },
      ],
      primary: { label: 'Operations Overview', to: '/dashboard' },
    };
  }, [hasRole]);

  const flowData = useMemo(() => {
    const raw = data?.flowSeries ?? [];
    if (raw.length === 0) return [];
    const sliced = raw.slice(-flowRange);
    if (flowRange === 90) {
      // Group 90 days into 15-point 6-day buckets for clean readability
      const buckets: typeof sliced = [];
      for (let i = 0; i < sliced.length; i += 6) {
        const chunk = sliced.slice(i, i + 6);
        buckets.push({
          date: chunk[0].date,
          label: chunk[0].label,
          appointments: chunk.reduce((s, c) => s + c.appointments, 0),
          admissions: chunk.reduce((s, c) => s + c.admissions, 0),
          emergency: chunk.reduce((s, c) => s + c.emergency, 0),
          total: chunk.reduce((s, c) => s + c.total, 0),
        });
      }
      return buckets;
    }
    return sliced;
  }, [data?.flowSeries, flowRange]);

  const recentSparkPoints = useMemo(() => {
    const raw = (data?.flowSeries ?? []).slice(-10);
    if (raw.length < 2) return [3, 4, 4, 6, 5, 7, 8];
    return raw.map((d) => d.total + 1);
  }, [data?.flowSeries]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-[20px]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-[20px]" />
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <Skeleton className="xl:col-span-8 h-80 rounded-[20px]" />
          <Skeleton className="xl:col-span-4 h-80 rounded-[20px]" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-8 text-center space-y-3">
        <AlertTriangle className="h-6 w-6 text-rose-600 mx-auto" />
        <p className="text-base font-semibold text-rose-600">Unable to load dashboard telemetry.</p>
        <Button variant="secondary" onClick={() => refetch()}>
          <RefreshCw className="h-4 w-4" /> Retry
        </Button>
      </Card>
    );
  }

  const k = data.kpis;
  const freeBeds = k.freeBeds ?? Math.max(0, (k.totalBeds ?? 15) - (k.occupiedBeds ?? 0));
  const totalBeds = k.totalBeds ?? 15;
  const icuPct = k.icuOccupancyPct ?? 0;
  const icuOcc = k.icuOccupied ?? 0;
  const icuTot = k.icuTotal ?? 5;
  const pendingReports = k.pendingReports ?? k.pendingLabs + (k.pendingRadiology ?? 0);

  const occBeds = Math.max(0, totalBeds - freeBeds);
  const occPct = totalBeds > 0 ? Math.round((occBeds / totalBeds) * 100) : 0;
  const refundedAmt = k.refundedAmount ?? 0;
  const grossRev = k.grossRevenue ?? k.totalRevenue;

  const kpiTiles: {
    key: string;
    title: string;
    value: React.ReactNode;
    subtitle: string;
    meta?: string;
    spark?: number[];
    progress?: number;
    progressLabel?: string;
    tone: KpiTone;
    icon: typeof UserRound;
    to: string;
    badge?: KpiBadge | null;
    trendIcon?: 'up' | 'down' | 'activity' | 'none';
  }[] = [
    {
      key: 'patients',
      title: "Today's Patients",
      value: fmtNumber(k.todayPatients ?? k.todayAppointments),
      subtitle: `${fmtNumber(k.totalPatients)} total registered`,
      meta: `${fmtNumber(k.activeAdmissions)} currently admitted`,
      spark: recentSparkPoints,
      tone: 'butter',
      icon: UserRound,
      to: '/patients',
      badge: null,
    },
    {
      key: 'appointments',
      title: "Today's Appointments",
      value: fmtNumber(k.todayAppointments),
      subtitle: `${fmtNumber(k.totalAppointments)} total scheduled`,
      meta: `${fmtNumber(k.availableDoctors ?? k.activeStaff)} doctors available`,
      spark: (data.flowSeries ?? []).slice(-7).map((d) => d.appointments),
      tone: 'sky',
      icon: CalendarCheck,
      to: '/appointments',
      badge: null,
    },
    {
      key: 'beds',
      title: 'Available Beds',
      value: `${fmtNumber(freeBeds)} / ${fmtNumber(totalBeds)}`,
      subtitle: `${occBeds} occupied · ${occPct}% utilization`,
      progress: occPct,
      progressLabel: `${occPct}% occupied`,
      tone: 'aqua',
      icon: BedDouble,
      to: '/wards',
      badge: occPct >= 90 ? { tone: 'warning', label: 'Near Full' } : null,
      trendIcon: 'activity',
    },
    {
      key: 'icu',
      title: 'ICU Occupancy',
      value: `${icuPct}%`,
      subtitle: `${icuOcc} of ${icuTot} ICU beds in use`,
      progress: icuPct,
      progressLabel: `${Math.max(0, icuTot - icuOcc)} ICU free`,
      tone: 'lime',
      icon: HeartPulse,
      to: '/icu',
      badge:
        icuPct >= 85
          ? { tone: 'critical', label: 'High Load' }
          : { tone: 'ok', label: 'Stable' },
      trendIcon: 'activity',
    },
    {
      key: 'emergency',
      title: 'Emergency Cases',
      value: fmtNumber(k.activeEmergency),
      subtitle: `${k.erCritical ?? 0} high-acuity (Red/Orange)`,
      meta: `${Math.max(0, k.activeEmergency - (k.erCritical ?? 0))} standard priority`,
      spark: (data.flowSeries ?? []).slice(-7).map((d) => d.emergency),
      tone: 'butter',
      icon: Siren,
      to: '/emergency',
      badge:
        (k.erCritical ?? 0) > 0
          ? { tone: 'critical', label: 'Critical ER' }
          : k.activeEmergency > 0
            ? { tone: 'warning', label: 'Active Queue' }
            : { tone: 'ok', label: 'Clear' },
    },
    {
      key: 'adm-dis',
      title: 'Admissions & Discharges',
      value: `${k.admissionsToday ?? 0} / ${k.dischargesToday ?? 0}`,
      subtitle: `${fmtNumber(k.activeAdmissions)} active inpatients`,
      meta: 'In / Out today',
      spark: (data.flowSeries ?? []).slice(-7).map((d) => d.admissions),
      tone: 'sky',
      icon: Activity,
      to: '/admissions',
      badge: null,
    },
    {
      key: 'reports',
      title: 'Pending Diagnostics',
      value: fmtNumber(pendingReports),
      subtitle: `${k.pendingLabs} lab · ${k.pendingRadiology ?? 0} radiology`,
      meta: 'Awaiting result sign-off',
      spark: [5, 7, 6, 8, 6, 5, pendingReports],
      tone: 'aqua',
      icon: FlaskConical,
      to: '/lab',
      badge: pendingReports > 6 ? { tone: 'warning', label: 'Backlog' } : null,
      trendIcon: 'activity',
    },
    canViewRevenue
      ? {
          key: 'revenue',
          title: "Today's Net Revenue",
          value: fmtCurrency(k.todayRevenue ?? 0),
          subtitle: `All-time net ${fmtCurrency(k.totalRevenue)}`,
          meta:
            refundedAmt > 0
              ? `Gross ${fmtCurrency(grossRev, 0)} · -${fmtCurrency(refundedAmt, 0)} ref.`
              : `Gross ${fmtCurrency(grossRev, 0)}`,
          spark: [42, 48, 51, 56, 61, 64, Math.max(10, Math.round((k.todayRevenue ?? 0) / 100))],
          tone: 'lime',
          icon: Banknote,
          to: '/billing',
          badge: null,
        }
      : {
          key: 'doctors',
          title: 'Available Doctors',
          value: fmtNumber(k.availableDoctors ?? k.activeStaff),
          subtitle: `${fmtNumber(k.activeStaff)} total active staff`,
          spark: [6, 7, 7, 8, 8, 8, k.availableDoctors ?? 8],
          tone: 'lime',
          icon: Stethoscope,
          to: '/doctors',
          badge: null,
        },
  ];

  const appointmentsList = (data.todayAppointmentsList ?? data.upcomingAppointments ?? []).slice(0, 7);
  const wards = data.wardBreakdown ?? [];
  const tasks = data.pendingTasks ?? [];

  const gridLineColor = darkMode ? 'rgba(238,240,246,0.08)' : 'rgba(35,42,63,0.08)';
  const tickTextColor = darkMode ? '#EEF0F6' : '#232A3F';

  return (
    <div className="space-y-6">
      {/* Greeting Bar & Role Actions */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">
              {getTimeGreeting()}, {user?.firstName || 'Doctor'}
            </h1>
            <p className="text-sm text-[#232A3F]/70 dark:text-[#EEF0F6]/70">
              {fmtNumber(k.activeAdmissions)} active inpatients · {fmtNumber(freeBeds)} beds available ·{' '}
              {fmtNumber(k.activeEmergency)} ER cases in queue · {fmtNumber(pendingReports)} pending diagnostic reports
            </p>
            <div className="flex items-center gap-3 pt-1 text-xs text-[#232A3F]/55 dark:text-[#EEF0F6]/55 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Last updated: {data.lastUpdated ? fmtDateTime(data.lastUpdated) : 'Just now'}
              </span>
              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3] hover:text-[#232A3F] font-medium transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {roleActions.secondary.map((act) => (
              <Button key={act.to} variant="secondary" onClick={() => navigate(act.to)}>
                {act.label}
              </Button>
            ))}
            <Button onClick={() => navigate(roleActions.primary.to)}>
              {roleActions.primary.label}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Eight Clickable Pastel KPI Tiles (2 rows of 4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiTiles.map((tile) => (
          <KpiCard
            key={tile.key}
            title={tile.title}
            value={tile.value}
            icon={tile.icon}
            tone={tile.tone}
            subtitle={tile.subtitle}
            meta={tile.meta}
            sparkData={tile.spark}
            progress={tile.progress}
            progressLabel={tile.progressLabel}
            badge={tile.badge}
            trendIcon={tile.trendIcon}
            onClick={() => navigate(tile.to)}
          />
        ))}
      </div>

      {/* Main Split Grid: Left Two-Thirds + Right One-Third */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Two-Thirds */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {/* Patient Flow Chart (7 / 30 / 90 days) */}
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">
                  Patient Flow
                </h2>
                <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                  Daily outpatient appointments, inpatient admissions, and emergency arrivals.
                </p>
              </div>
              <div
                role="group"
                aria-label="Patient flow timeframe"
                className="inline-flex items-center gap-1 rounded-full bg-[#F6F3EC] dark:bg-[#141824] p-1"
              >
                {([7, 30, 90] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setFlowRange(days)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      flowRange === days
                        ? 'bg-[#7FD1C3] text-[#232A3F]'
                        : 'text-[#232A3F]/70 dark:text-[#EEF0F6]/70 hover:text-[#232A3F] dark:hover:text-[#EEF0F6]'
                    }`}
                  >
                    {days} Days
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs mb-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#7FD1C3]" /> Appointments
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#38BDF8]" /> Admissions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Emergency
              </span>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={flowData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridLineColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickTextColor }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickTextColor }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#232A3F',
                      borderColor: 'rgba(238,240,246,0.15)',
                      borderRadius: '14px',
                      color: '#EEF0F6',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="appointments"
                    name="Appointments"
                    stroke="#2BB39E"
                    strokeWidth={2.5}
                    fill="#7FD1C3"
                    fillOpacity={0.35}
                  />
                  <Area
                    type="monotone"
                    dataKey="admissions"
                    name="Admissions"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    fill="#CFE5F8"
                    fillOpacity={0.28}
                  />
                  <Area
                    type="monotone"
                    dataKey="emergency"
                    name="Emergency"
                    stroke="#D97706"
                    strokeWidth={2}
                    fill="#FBEBB5"
                    fillOpacity={0.25}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Bed Occupancy by Ward */}
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">
                  Bed Occupancy by Ward
                </h2>
                <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                  Real-time ward capacity synced with Admissions &amp; ICU.
                </p>
              </div>
              <Button variant="secondary" onClick={() => navigate('/wards')}>
                Manage Wards
              </Button>
            </div>

            {wards.length === 0 ? (
              <p className="text-sm text-[#232A3F]/55 dark:text-[#EEF0F6]/55 py-6 text-center">
                No wards configured.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {wards.map((w) => {
                  const isHigh = w.occupancyPct >= 85;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => navigate(w.wardType === 'ICU' ? '/icu' : '/wards')}
                      className="text-left rounded-[16px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/55 dark:bg-[#141824]/70 p-4 hover:border-[#7FD1C3] transition-colors space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm truncate">{w.name}</p>
                          <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                            {w.floor || 'Main Wing'} · {fmtEnum(w.wardType)}
                          </p>
                        </div>
                        {isHigh ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 px-2.5 py-0.5 text-xs font-semibold shrink-0">
                            <AlertTriangle className="h-3.5 w-3.5" /> {w.occupancyPct}%
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#CDEFE8] text-[#232A3F] px-2.5 py-0.5 text-xs font-semibold shrink-0 tabular-nums">
                            {w.occupancyPct}%
                          </span>
                        )}
                      </div>

                      <div className="h-2.5 w-full rounded-full bg-[#232A3F]/10 dark:bg-[#EEF0F6]/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${isHigh ? 'bg-rose-500' : 'bg-[#7FD1C3]'}`}
                          style={{ width: `${Math.min(100, w.occupancyPct)}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs text-[#232A3F]/70 dark:text-[#EEF0F6]/70 tabular-nums">
                        <span>{w.occupied} occupied</span>
                        <span>{w.available} free of {w.totalBeds}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Today's Appointments */}
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">
                  Today&apos;s Appointments
                </h2>
                <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                  Upcoming and in-progress patient consultations.
                </p>
              </div>
              <Button variant="secondary" onClick={() => navigate('/appointments')}>
                Full Schedule
              </Button>
            </div>

            {appointmentsList.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                No appointments scheduled for today.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 text-xs font-semibold text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                      <th className="py-2.5 pr-3">Patient</th>
                      <th className="py-2.5 pr-3">Doctor</th>
                      <th className="py-2.5 pr-3">Scheduled</th>
                      <th className="py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8 tabular-nums">
                    {appointmentsList.map((a) => {
                      const isCritical = a.status === 'CANCELLED' || a.status === 'NO_SHOW';
                      const isWarning = a.status === 'CHECKED_IN';
                      return (
                        <tr
                          key={a.id}
                          onClick={() => navigate('/appointments')}
                          className="cursor-pointer hover:bg-[#F6F3EC]/60 dark:hover:bg-[#141824]/50 transition-colors"
                        >
                          <td className="py-3 pr-3">
                            <div className="font-semibold">
                              {a.patient.firstName} {a.patient.lastName}
                            </div>
                            <div className="text-xs font-mono text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                              {a.patient.patientCode}
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="font-medium">{fmtDoctorName(a.doctor)}</div>
                            {a.doctor.department?.name && (
                              <div className="text-xs text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                                {a.doctor.department.name}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap text-xs">
                            {fmtDateTime(a.scheduledAt)}
                          </td>
                          <td className="py-3 text-right">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                                isCritical
                                  ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                                  : isWarning
                                    ? 'bg-[#FBEBB5] text-[#232A3F]'
                                    : 'bg-[#CDEFE8] text-[#232A3F]'
                              }`}
                            >
                              {isCritical ? (
                                <AlertTriangle className="h-3.5 w-3.5" />
                              ) : isWarning ? (
                                <Clock className="h-3.5 w-3.5" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              {fmtEnum(a.status)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        {/* Right One-Third: Urgent Alerts + Pending Tasks */}
        <div className="xl:col-span-4 space-y-5 min-w-0">
          {/* Urgent Alerts */}
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">
                Urgent Alerts
              </h2>
              <Button variant="ghost" className="text-xs px-3 py-1.5" onClick={() => navigate('/notifications')}>
                View All
              </Button>
            </div>

            <div className="space-y-3">
              {data.alerts.map((alert) => {
                const isCritical = alert.severity === 'critical';
                const isWarning = alert.severity === 'warning';
                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => navigate(alert.to || '/notifications')}
                    className={`w-full text-left rounded-[16px] p-3.5 border transition-colors flex items-start justify-between gap-3 ${
                      isCritical
                        ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800 hover:border-rose-400'
                        : isWarning
                          ? 'bg-[#FBEBB5]/55 dark:bg-amber-950/30 border-amber-300/70 dark:border-amber-800 hover:border-amber-500'
                          : 'bg-[#CFE5F8]/45 dark:bg-sky-950/30 border-sky-300/60 dark:border-sky-800 hover:border-sky-400'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isCritical ? (
                        <Siren className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      ) : isWarning ? (
                        <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="h-5 w-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <span
                          className={`inline-block text-[10px] font-bold uppercase tracking-wider mb-0.5 ${
                            isCritical
                              ? 'text-rose-700 dark:text-rose-300'
                              : isWarning
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-sky-800 dark:text-sky-300'
                          }`}
                        >
                          {isCritical ? 'Critical' : isWarning ? 'Warning' : 'Notice'}
                        </span>
                        <p className="text-sm font-medium text-[#232A3F] dark:text-[#EEF0F6] leading-snug">
                          {alert.label}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums shrink-0 ${
                        isCritical
                          ? 'bg-rose-600 text-white'
                          : isWarning
                            ? 'bg-amber-600 text-white'
                            : 'bg-[#232A3F] text-[#EEF0F6]'
                      }`}
                    >
                      {alert.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Pending Tasks */}
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">
                Pending Tasks
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F6F3EC] dark:bg-[#141824] px-2.5 py-1 text-xs font-semibold tabular-nums">
                <ClipboardCheck className="h-4 w-4 text-[#2BB39E]" />
                {tasks.reduce((s, t) => s + t.count, 0)} open
              </span>
            </div>

            <div className="space-y-2.5">
              {tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => navigate(task.to)}
                  className="w-full text-left rounded-[16px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/50 dark:bg-[#141824]/60 hover:border-[#7FD1C3] p-3.5 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                      {task.category}
                    </p>
                    <p className="text-sm font-medium text-[#232A3F] dark:text-[#EEF0F6] truncate mt-0.5">
                      {task.title}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums shrink-0 ${
                      task.count > 0
                        ? 'bg-[#7FD1C3] text-[#232A3F]'
                        : 'bg-[#232A3F]/10 dark:bg-[#EEF0F6]/10 text-[#232A3F]/60 dark:text-[#EEF0F6]/60'
                    }`}
                  >
                    {task.count}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
