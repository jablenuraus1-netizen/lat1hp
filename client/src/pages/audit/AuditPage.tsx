import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Download, FileEdit, KeyRound, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Badge, Button } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { MasterColumn, MasterTable } from '../../components/ui/MasterTable';
import { downloadCsvFile, fmtDateTime, fmtPlural } from '../../lib/utils';

const ACTION_TONE: Record<string, 'emerald' | 'blue' | 'rose' | 'indigo' | 'teal' | 'amber' | 'neutral'> = {
  CREATE: 'emerald',
  UPDATE: 'blue',
  DELETE: 'rose',
  LOGIN: 'neutral',
  LOGOUT: 'neutral',
  EXPORT: 'amber',
  MERGE: 'indigo',
  APPROVE: 'teal',
  VIEW_PHI: 'amber',
};

const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'EXPORT', 'MERGE', 'APPROVE'] as const;

const ACTION_DISPLAY: Record<string, string> = {
  CREATE: 'Create',
  UPDATE: 'Update',
  DELETE: 'Delete',
  LOGIN: 'Login',
  LOGOUT: 'Logout',
  EXPORT: 'Export',
  MERGE: 'Merge',
  APPROVE: 'Approve',
};

function computeDiffKeys(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string[] {
  const keys = new Set<string>([
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
  ]);
  return Array.from(keys);
}

function fmtVal(v: unknown): string {
  if (v === undefined || v === null) return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function AuditPage() {
  const { data, isLoading, error, refetch } = useQuery<any>({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch('/system/audit'),
  });

  const logs: any[] = data?.logs ?? (Array.isArray(data) ? data : []);
  const summary = data?.summary ?? {};

  const modules = useMemo(
    () => Array.from(new Set(logs.map((l) => l.moduleLabel).filter(Boolean))).sort(),
    [logs],
  );
  const auditSpark = useMemo(() => buildSeriesFromDates(logs, (l) => l.createdAt), [logs]);
  const totalEvents = summary.total ?? logs.length;
  const sharePct = (n: number) => (totalEvents > 0 ? Math.round((n / totalEvents) * 100) : 0);
  const uniqueActors = useMemo(() => new Set(logs.map((l) => l.actorName).filter(Boolean)).size, [logs]);

  const handleExport = () => {
    downloadCsvFile(
      'audit-logs.csv',
      ['Timestamp', 'Actor', 'Role', 'Action', 'Module', 'Record Ref', 'IP Address', 'Device'],
      logs.map((l) => [fmtDateTime(l.createdAt), l.actorName, l.actorRole, l.actionLabel, l.moduleLabel, l.recordRef, l.ipAddress, l.deviceSummary]),
    );
  };

  const columns: MasterColumn<any>[] = useMemo(() => [
    {
      id: 'createdAt',
      label: 'Timestamp',
      accessor: (r) => r.createdAt,
      sortable: true,
      filterType: 'dateRange',
      minWidth: 155,
      mobileSecondary: true,
      render: (r) => (
        <span className="text-xs font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
          {fmtDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      id: 'actorName',
      label: 'Actor / Role',
      accessor: (r) => `${r.actorName ?? ''} ${r.actorRole ?? ''}`.trim(),
      sortable: true,
      minWidth: 160,
      mobilePrimary: true,
      render: (r) => (
        <div className="leading-tight whitespace-nowrap">
          <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{r.actorName}</p>
          <p className="text-[11px] text-slate-500">{r.actorRole}</p>
        </div>
      ),
    },
    {
      id: 'action',
      label: 'Action',
      accessor: (r) => r.action,
      sortable: true,
      filterType: 'select',
      filterOptions: ACTIONS.map((a) => ({ value: a, label: ACTION_DISPLAY[a] })),
      render: (r) => <Badge tone={ACTION_TONE[r.action] ?? 'neutral'}>{r.actionLabel}</Badge>,
    },
    {
      id: 'moduleLabel',
      label: 'Module / Ref',
      accessor: (r) => r.moduleLabel ?? '',
      sortable: true,
      filterType: 'select',
      filterOptions: modules.map((m) => ({ value: m, label: m })),
      minWidth: 185,
      render: (r) => (
        <div className="max-w-[200px] leading-tight">
          <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{r.moduleLabel}</p>
          <p className="text-[11px] font-mono text-slate-500 truncate">{r.recordRef}</p>
        </div>
      ),
    },
    {
      id: 'ipAddress',
      label: 'IP / Device',
      accessor: (r) => `${r.ipAddress ?? ''} ${r.deviceSummary ?? ''}`.trim(),
      minWidth: 155,
      render: (r) => (
        <div className="leading-tight whitespace-nowrap text-xs">
          <p className="font-mono tabular-nums text-slate-700 dark:text-slate-300">{r.ipAddress}</p>
          <p className="text-[11px] text-slate-500">{r.deviceSummary}</p>
        </div>
      ),
    },
  ], [modules]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">
            Audit Logs &amp; Security Trail
          </h1>
          <p className="text-sm text-slate-500">
            Tamper-evident record of clinical changes, logins, exports, merges, and approvals with field-level before/after diffs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="secondary" onClick={handleExport}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <KpiCard
          tone="sky"
          title="Total Events"
          value={totalEvents}
          icon={Activity}
          sparkData={auditSpark}
          meta={`${fmtPlural(uniqueActors, 'active actor')}`}
          subtitle={`${fmtPlural(modules.length, 'module')} tracked`}
          loading={isLoading}
        />

        <KpiCard
          tone="aqua"
          title="Creates & Updates"
          value={summary.createsUpdates ?? 0}
          icon={FileEdit}
          progress={sharePct(summary.createsUpdates ?? 0)}
          progressLabel={`${sharePct(summary.createsUpdates ?? 0)}% of audit trail`}
          subtitle="Record modifications"
          loading={isLoading}
        />

        <KpiCard
          tone="butter"
          title="Deletes & Merges"
          value={summary.deletesMerges ?? 0}
          icon={ShieldAlert}
          subtitle="High-sensitivity operations"
          badge={
            (summary.deletesMerges ?? 0) > 0
              ? { tone: 'warning', label: 'Review Ops' }
              : { tone: 'ok', label: 'None Logged' }
          }
          trendIcon="none"
          loading={isLoading}
        />

        <KpiCard
          tone="lime"
          title="Exports & Approvals"
          value={summary.exportsApprovals ?? 0}
          icon={ShieldCheck}
          progress={sharePct(summary.exportsApprovals ?? 0)}
          progressLabel={`${sharePct(summary.exportsApprovals ?? 0)}% of audit trail`}
          subtitle="Governance & PHI access"
          loading={isLoading}
        />

        <KpiCard
          tone="sky"
          title="Auth Events"
          value={summary.authEvents ?? 0}
          icon={KeyRound}
          progress={sharePct(summary.authEvents ?? 0)}
          progressLabel={`${sharePct(summary.authEvents ?? 0)}% of audit trail`}
          subtitle="Sign-ins & sign-outs"
          trendIcon="activity"
          loading={isLoading}
        />
      </div>

      <MasterTable
        tableId="audit-logs"
        data={logs}
        columns={columns}
        loading={isLoading}
        error={error ? 'Unable to load audit logs.' : null}
        onRetry={() => refetch()}
        searchPlaceholder="Search actor, role, module, ref, IP, device..."
        searchFields={(l) =>
          [l.actorName, l.actorRole, l.actionLabel, l.moduleLabel, l.recordRef, l.ipAddress, l.deviceSummary]
            .filter(Boolean).join(' ')
        }
        pageSizeOptions={[15, 25, 50, 100]}
        defaultPageSize={15}
        initialSort={[{ id: 'createdAt', dir: 'desc' }]}
        itemLabel={['log', 'logs']}
        exportFilename="evercare-audit-logs"
        emptyTitle="No audit events found"
        emptyDescription="No security trail events match your active filters."
        drawerTitle={(l) => `${l.actionLabel} — ${l.moduleLabel}`}
        renderDrawer={(l) => (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">Actor</p>
                <p className="font-semibold mt-0.5">{l.actorName}</p>
                <p className="text-[11px] text-slate-500">{l.actorRole}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">Action</p>
                <div className="mt-1"><Badge tone={ACTION_TONE[l.action] ?? 'neutral'}>{l.actionLabel}</Badge></div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">Record Ref</p>
                <p className="font-mono font-medium mt-0.5 break-all">{l.recordRef}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="text-slate-500">Origin</p>
                <p className="font-mono tabular-nums mt-0.5">{l.ipAddress}</p>
                <p className="text-[11px] text-slate-500">{l.deviceSummary}</p>
              </div>
            </div>

            {l.hasDiff ? (
              <div className="space-y-2.5">
                <p className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> Field Changes (Before vs. After)
                </p>
                <div className="overflow-x-auto rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Field</th>
                        <th className="px-3 py-2 text-left font-medium">Before</th>
                        <th className="px-3 py-2 text-left font-medium">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                      {computeDiffKeys(l.beforeObj, l.afterObj).map((k) => {
                        const b = fmtVal(l.beforeObj?.[k]);
                        const a = fmtVal(l.afterObj?.[k]);
                        const changed = b !== a;
                        return (
                          <tr key={k} className={changed ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''}>
                            <td className="px-3 py-2 font-mono font-medium text-slate-700 dark:text-slate-300">{k}</td>
                            <td className="px-3 py-2 text-rose-700 dark:text-rose-300 break-all">{b}</td>
                            <td className="px-3 py-2 text-emerald-700 dark:text-emerald-300 font-medium break-all">{a}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/60 dark:bg-[#141824]/60 p-4 text-slate-600 dark:text-slate-300">
                Session event recorded without field mutations ({fmtDateTime(l.createdAt)}).
              </div>
            )}
          </div>
        )}
      />
    </div>
  );
}
