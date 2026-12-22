import React, { useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import { Badge, Button, Card, Skeleton } from './Primitives';
import { useLanguage } from '../../i18n/LanguageContext';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtNumber, isEnumLikeString, isRawCuid } from '../../lib/utils';
import { MasterColumn, MasterTable } from './MasterTable';

const MONEY_KEY_RE = /(price|cost|amount|budget|salary|fee|balance|revenue|allocated|spent|paid|dailyRate|unitPrice|netWorth|nbv)$/i;

function humanize(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
}

function formatScalar(val: unknown, key?: string): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') {
    if (key && MONEY_KEY_RE.test(key)) return fmtCurrency(val);
    return Number.isInteger(val) ? fmtNumber(val) : fmtNumber(val, 2);
  }
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val) || /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return fmtDateOnly(val);
    }
    if (isRawCuid(val)) return '—';
    if (isEnumLikeString(val)) return fmtEnum(val);
    return val;
  }
  if (Array.isArray(val)) return `${val.length} item${val.length === 1 ? '' : 's'}`;
  return 'Details';
}

function statusTone(val: string): 'emerald' | 'blue' | 'amber' | 'rose' | 'neutral' {
  const u = val.toUpperCase();
  if (['ACTIVE', 'COMPLETED', 'APPROVED', 'PAID', 'ONLINE', 'SYNCED', 'READY', 'OK', 'NORMAL', 'LOW', 'AVAILABLE', 'VERIFIED', 'PASS', 'TRUE', 'YES'].includes(u)) return 'emerald';
  if (['PENDING', 'WAITING', 'SCHEDULED', 'PROCESSING', 'IN_PROGRESS', 'PARTIAL', 'MEDIUM', 'WARNING', 'DRAFT', 'OPEN', 'RESERVED'].includes(u)) return 'amber';
  if (['CRITICAL', 'HIGH', 'EXPIRED', 'FAILED', 'ERROR', 'OVERDUE', 'CANCELLED', 'REJECTED', 'DENIED', 'OFFLINE', 'FALSE', 'NO'].includes(u)) return 'rose';
  if (['INFO', 'OPD', 'IPD', 'TELEHEALTH'].includes(u)) return 'blue';
  return 'neutral';
}

function isStatusKey(key: string): boolean {
  return /status|state|severity|priority|risk|level|compatible|enabled|active|synced|online/i.test(key);
}

function SmartMasterSection({ title, rows }: { title: string; rows: Record<string, unknown>[] }) {
  const { t } = useLanguage();

  const normalized = useMemo(
    () =>
      rows.map((r, idx) => ({
        ...r,
        id: String(r.id ?? `${title}-${idx}`),
      })),
    [rows, title],
  );

  const columns = useMemo<MasterColumn<Record<string, unknown> & { id: string }>[]>(() => {
    const seen = new Set<string>();
    for (const r of rows.slice(0, 20)) {
      for (const k of Object.keys(r)) {
        if (k === 'id' || k === 'updatedAt' || (k.endsWith('Id') && `${k.slice(0, -2)}Name` in r)) continue;
        const v = r[k];
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) continue;
        if (typeof v === 'string' && isRawCuid(v)) continue;
        seen.add(k);
        if (seen.size >= 10) break;
      }
      if (seen.size >= 10) break;
    }

    return Array.from(seen).map((key, idx) => {
      const sampleVals = Array.from(
        new Set(rows.map((r) => r[key]).filter((v) => v !== null && v !== undefined && v !== '').map((v) => String(v))),
      );
      const isEnumSelect = (isStatusKey(key) || sampleVals.length <= 8) && sampleVals.length >= 2 && sampleVals.every((s) => s.length <= 32);
      const isMoney = MONEY_KEY_RE.test(key);
      const isDate = sampleVals.some((s) => /^\d{4}-\d{2}-\d{2}/.test(s));

      return {
        id: key,
        label: t(humanize(key)),
        accessor: (row) => {
          const v = row[key];
          if (typeof v === 'number' || typeof v === 'string') return v;
          if (typeof v === 'boolean') return v ? 'Yes' : 'No';
          return formatScalar(v, key);
        },
        exportValue: (row) => formatScalar(row[key], key),
        render: (row) => {
          const raw = row[key];
          const text = formatScalar(raw, key);
          if (isStatusKey(key) && text !== '—') {
            return <Badge tone={statusTone(String(raw ?? text))}>{fmtEnum(text)}</Badge>;
          }
          return (
            <span className={isMoney ? 'font-mono text-xs font-semibold tabular-nums' : 'text-xs tabular-nums'}>
              {text}
            </span>
          );
        },
        filterType: isDate ? 'dateRange' : isMoney ? 'numberRange' : isEnumSelect ? 'select' : 'text',
        filterOptions: isEnumSelect
          ? sampleVals.slice(0, 15).map((v) => ({ value: v, label: formatScalar(v, key) }))
          : undefined,
        align: isMoney ? 'right' : 'left',
        defaultHidden: idx >= 7,
        mobilePrimary: idx === 0,
        mobileSecondary: idx === 1,
      };
    });
  }, [rows, t]);

  return (
    <MasterTable
      tableId={`smart-${title.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
      title={t(humanize(title))}
      data={normalized}
      columns={columns}
      persistInUrl={false}
      defaultPageSize={25}
      pageSizeOptions={[15, 25, 50, 100]}
      exportFilename={title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}
      drawerTitle={(row) => `${t(humanize(title))} Details`}
      renderDrawer={(row) => (
        <div className="space-y-2.5 text-xs">
          {Object.entries(row)
            .filter(([k]) => k !== 'id')
            .map(([k, v]) => (
              <div key={k} className="border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8 pb-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                  {t(humanize(k))}
                </p>
                <p className="text-sm font-medium text-[#232A3F] dark:text-[#EEF0F6] mt-0.5 break-words tabular-nums">
                  {formatScalar(v, k)}
                </p>
              </div>
            ))}
        </div>
      )}
    />
  );
}

export function SmartDataView({
  title,
  subtitle,
  data,
  isLoading,
  isError,
  onRefresh,
  badgeLabel = 'Live Data',
}: {
  title: string;
  subtitle: string;
  data: unknown;
  isLoading?: boolean;
  isError?: boolean;
  onRefresh?: () => void;
  badgeLabel?: string;
}) {
  const { t } = useLanguage();
  const { scalars, tables, nestedObjects, stringLists } = useMemo(() => {
    const scalars: Array<[string, unknown]> = [];
    const tables: Array<[string, Record<string, unknown>[]]> = [];
    const nestedObjects: Array<[string, Record<string, unknown>]> = [];
    const stringLists: Array<[string, string[]]> = [];

    if (Array.isArray(data)) {
      if (data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
        tables.push([title, data as Record<string, unknown>[]]);
      } else {
        stringLists.push([title, data.map((v) => formatScalar(v))]);
      }
      return { scalars, tables, nestedObjects, stringLists };
    }

    if (data && typeof data === 'object') {
      for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
        if (Array.isArray(v)) {
          if (v.length === 0 || (typeof v[0] === 'object' && v[0] !== null)) {
            tables.push([k, v as Record<string, unknown>[]]);
          } else {
            stringLists.push([k, v.map((x) => formatScalar(x))]);
          }
        } else if (v !== null && typeof v === 'object') {
          nestedObjects.push([k, v as Record<string, unknown>]);
        } else {
          scalars.push([k, v]);
        }
      }
    }
    return { scalars, tables, nestedObjects, stringLists };
  }, [data, title]);

  const PASTELS = [
    'bg-[#FBEBB5] text-[#232A3F]',
    'bg-[#CFE5F8] text-[#232A3F]',
    'bg-[#CDEFE8] text-[#232A3F]',
    'bg-[#E3F1BC] text-[#232A3F]',
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">{t(title)}</h1>
            <Badge tone="teal">{badgeLabel}</Badge>
          </div>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">{t(subtitle)}</p>
        </div>
        {onRefresh && (
          <Button type="button" variant="secondary" onClick={onRefresh}>
            <RefreshCw className="h-4 w-4" />
            {t('Refresh')}
          </Button>
        )}
      </div>

      {isLoading && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-24 rounded-[20px]" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-[20px]" />
        </div>
      )}

      {isError && (
        <Card className="p-6 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-700 bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900">
          <span>{t('Failed to load module data. Please try refreshing.')}</span>
          {onRefresh && (
            <Button type="button" variant="secondary" onClick={onRefresh}>
              {t('Retry')}
            </Button>
          )}
        </Card>
      )}

      {!isLoading && !isError && scalars.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {scalars.map(([k, v], idx) => {
            const text = formatScalar(v, k);
            return (
              <div key={k} className={`rounded-[20px] p-4 ${PASTELS[idx % PASTELS.length]}`}>
                <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">{t(humanize(k))}</p>
                <div className="mt-1.5">
                  {isStatusKey(k) && text !== '—' ? (
                    <Badge tone={statusTone(String(v ?? text))}>{fmtEnum(text)}</Badge>
                  ) : (
                    <p className="text-xl font-bold break-words tabular-nums">{t(text)}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!isLoading && !isError && nestedObjects.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {nestedObjects.map(([k, obj]) => (
            <Card key={k} className="p-4 space-y-2">
              <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">{t(humanize(k))}</h2>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {Object.entries(obj).map(([subK, subV]) => {
                  const text = formatScalar(subV, subK);
                  return (
                    <div key={subK} className="bg-[#F6F3EC] dark:bg-[#141824] rounded-xl px-3 py-2">
                      <p className="text-[11px] text-[#232A3F]/60 dark:text-[#EEF0F6]/60">{t(humanize(subK))}</p>
                      <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate tabular-nums" title={text}>{t(text)}</p>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      )}

      {!isLoading && !isError && stringLists.map(([k, items]) => (
        <Card key={k} className="p-4 space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[#232A3F] dark:text-[#EEF0F6]">{t(humanize(k))}</h2>
            <Badge tone="neutral">{items.length}</Badge>
          </div>
          <ul className="flex flex-wrap gap-2">
            {items.map((item, i) => (
              <li key={i} className="px-3 py-1 text-xs rounded-full bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                {t(item)}
              </li>
            ))}
          </ul>
        </Card>
      ))}

      {!isLoading && !isError && tables.map(([k, rows]) => (
        <SmartMasterSection key={k} title={k} rows={rows} />
      ))}

      {!isLoading && !isError && scalars.length === 0 && tables.length === 0 && nestedObjects.length === 0 && stringLists.length === 0 && (
        <Card className="p-8 text-sm text-[#232A3F]/50 dark:text-[#EEF0F6]/50 text-center">
          {t('No data available for this module yet.')}
        </Card>
      )}
    </div>
  );
}
