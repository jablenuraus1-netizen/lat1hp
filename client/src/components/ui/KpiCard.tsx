import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Skeleton } from './Primitives';

export type KpiTone = 'butter' | 'sky' | 'aqua' | 'lime';

export interface KpiBadge {
  tone: 'critical' | 'warning' | 'ok' | 'info';
  label: string;
}

export interface KpiCardProps {
  title: string;
  value: React.ReactNode;
  icon: LucideIcon;
  tone?: KpiTone;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  trendIcon?: 'up' | 'down' | 'activity' | 'none';
  sparkData?: number[];
  progress?: number;
  progressLabel?: string;
  badge?: KpiBadge | null;
  loading?: boolean;
  onClick?: () => void;
  className?: string;
}

const TONE_BG: Record<KpiTone, string> = {
  butter: 'bg-[#FBEBB5]',
  sky: 'bg-[#CFE5F8]',
  aqua: 'bg-[#CDEFE8]',
  lime: 'bg-[#E3F1BC]',
};

const BADGE_STYLE: Record<KpiBadge['tone'], string> = {
  critical: 'bg-rose-600 text-white',
  warning: 'bg-amber-600 text-white',
  ok: 'bg-[#232A3F] text-[#7FD1C3]',
  info: 'bg-[#232A3F]/12 text-[#232A3F]',
};

function MiniSparkline({ data, id }: { data: number[]; id: string }) {
  const safe = data.filter((n) => Number.isFinite(n));
  const points = safe.length >= 2 ? safe : safe.length === 1 ? [safe[0], safe[0]] : [];
  if (points.length < 2) return null;

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const width = 76;
  const height = 28;
  const padX = 2;
  const padY = 4;

  const coords = points.map((v, idx) => {
    const x = padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((v - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const linePath = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${height} L${coords[0].x.toFixed(1)},${height} Z`;
  const last = coords[coords.length - 1];
  const gradId = `kpi-grad-${id}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#232A3F" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#232A3F" stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke="#232A3F"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="2.75" fill="#232A3F" />
    </svg>
  );
}

/**
 * Compute a real 7-bucket series from records having date fields.
 * Never fabricates data when there are no matching dates.
 */
export function buildSeriesFromDates<T>(
  items: T[],
  getDate: (item: T) => string | Date | null | undefined,
  buckets = 7,
  getValue?: (item: T) => number,
): number[] {
  if (!items || items.length === 0) return [];
  const counts = new Array<number>(buckets).fill(0);
  const now = new Date();
  now.setHours(23, 59, 59, 999);
  const dayMs = 86_400_000;

  let anyPlaced = false;
  for (const item of items) {
    const raw = getDate(item);
    if (!raw) continue;
    const d = typeof raw === 'string' ? new Date(raw) : raw;
    if (Number.isNaN(d.getTime())) continue;
    const diffDays = Math.floor((now.getTime() - d.getTime()) / dayMs);
    if (diffDays >= 0 && diffDays < buckets) {
      counts[buckets - 1 - diffDays] += getValue ? Number(getValue(item) || 0) : 1;
      anyPlaced = true;
    }
  }

  if (anyPlaced) return counts;

  // Fallback: evenly distribute records by timestamp order so trend reflects actual dates
  const dated = items
    .map((item) => {
      const raw = getDate(item);
      const t = raw ? new Date(raw).getTime() : NaN;
      return { t, v: getValue ? Number(getValue(item) || 0) : 1 };
    })
    .filter((x) => Number.isFinite(x.t))
    .sort((a, b) => a.t - b.t);

  if (dated.length < 2) return [];
  const minT = dated[0].t;
  const maxT = dated[dated.length - 1].t;
  const span = maxT - minT || 1;
  const out = new Array<number>(buckets).fill(0);
  for (const d of dated) {
    const idx = Math.min(buckets - 1, Math.floor(((d.t - minT) / span) * buckets));
    out[idx] += d.v;
  }
  return out;
}

export function KpiCard({
  title,
  value,
  icon: Icon,
  tone = 'sky',
  subtitle,
  meta,
  trendIcon = 'up',
  sparkData,
  progress,
  progressLabel,
  badge,
  loading = false,
  onClick,
  className,
}: KpiCardProps) {
  const reactId = React.useId().replace(/:/g, '');
  const TrendIcon =
    trendIcon === 'down'
      ? TrendingDown
      : trendIcon === 'activity'
        ? Activity
        : trendIcon === 'none'
          ? null
          : TrendingUp;

  const BadgeIcon =
    badge?.tone === 'ok'
      ? CheckCircle2
      : badge?.tone === 'info'
        ? Info
        : AlertTriangle;

  const clampedProgress =
    typeof progress === 'number' && Number.isFinite(progress)
      ? Math.max(0, Math.min(100, progress))
      : undefined;

  const content = (
    <>
      {/* Top row: clear non-truncated label + circular navy-tinted icon badge */}
      <div className="flex items-start justify-between gap-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#232A3F]/75 leading-snug">
          {title}
        </p>
        <span className="h-9 w-9 rounded-full bg-[#232A3F]/10 text-[#232A3F] flex items-center justify-center shrink-0">
          <Icon className="h-4.5 w-4.5" />
        </span>
      </div>

      {/* Middle row: prominent value + sparkline */}
      <div className="mt-2.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          {loading ? (
            <Skeleton className="h-8 w-24 bg-[#232A3F]/12" />
          ) : (
            <div className="text-2xl xl:text-[26px] font-extrabold font-mono tracking-tight tabular-nums leading-none text-[#232A3F] break-words">
              {value}
            </div>
          )}
          {meta && !loading && (
            <p className="mt-1.5 text-[11px] font-medium font-mono tabular-nums text-[#232A3F]/65 leading-snug">
              {meta}
            </p>
          )}
        </div>
        {!loading && sparkData && sparkData.length >= 2 && (
          <MiniSparkline data={sparkData} id={reactId} />
        )}
      </div>

      {/* Optional compact progress bar for ratios / occupancy / completion */}
      {clampedProgress !== undefined && !loading && (
        <div className="mt-3 space-y-1">
          <div className="h-1.5 w-full rounded-full bg-[#232A3F]/12 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#232A3F] transition-all duration-300"
              style={{ width: `${clampedProgress}%` }}
            />
          </div>
          {progressLabel && (
            <p className="text-[10px] font-semibold text-[#232A3F]/65 tabular-nums text-right">
              {progressLabel}
            </p>
          )}
        </div>
      )}

      {/* Bottom row: informative subtitle + semantic status pill or drilldown arrow */}
      {(subtitle || badge || onClick) && (
        <div className="mt-3 pt-2 border-t border-[#232A3F]/8 flex items-center justify-between gap-2">
          <div className="inline-flex items-start gap-1.5 text-xs font-medium text-[#232A3F]/80 leading-snug min-w-0">
            {TrendIcon && <TrendIcon className="h-3.5 w-3.5 shrink-0 mt-0.5 opacity-75" />}
            {loading ? (
              <Skeleton className="h-3.5 w-28 bg-[#232A3F]/12" />
            ) : (
              <span>{subtitle}</span>
            )}
          </div>
          {badge && !loading ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 whitespace-nowrap',
                BADGE_STYLE[badge.tone],
              )}
            >
              <BadgeIcon className="h-3 w-3 shrink-0" />
              {badge.label}
            </span>
          ) : onClick ? (
            <ArrowUpRight className="h-4 w-4 text-[#232A3F]/50 group-hover:text-[#232A3F] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
          ) : null}
        </div>
      )}
    </>
  );

  const baseClass = cn(
    'rounded-[20px] p-4 sm:p-5 text-left text-[#232A3F] flex flex-col justify-between shadow-sm h-full transition-all duration-150',
    TONE_BG[tone],
    onClick &&
      'group cursor-pointer hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#232A3F]',
    className,
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        {content}
      </button>
    );
  }

  return <div className={baseClass}>{content}</div>;
}
