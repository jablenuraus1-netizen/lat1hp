import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  GitMerge,
  History,
  Search,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select, TableSkeleton } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtDateTime, fmtEnum } from '../../lib/utils';

const STATUS_TONE: Record<string, 'amber' | 'emerald' | 'neutral'> = {
  PENDING: 'amber',
  MERGED: 'emerald',
  DISMISSED: 'neutral',
};

const MATCH_TONE: Record<string, 'emerald' | 'amber' | 'neutral'> = {
  MATCH: 'emerald',
  PARTIAL: 'amber',
  DIFF: 'neutral',
};

export function MpiPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'candidates' | 'audit'>('candidates');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState<any | null>(null);
  const [survivorId, setSurvivorId] = useState<string>('');
  const [decisionNote, setDecisionNote] = useState('');

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'mpi'],
    queryFn: () => apiFetch('/enterprise/mpi'),
  });

  const candidates: any[] = data?.candidates ?? [];
  const auditTrail: any[] = data?.auditTrail ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'mpi'] });

  const mergeMut = useMutation({
    mutationFn: ({ id, chosenSurvivorId, note }: { id: string; chosenSurvivorId: string; note: string }) =>
      apiFetch(`/enterprise/mpi/${id}/merge`, {
        method: 'POST',
        body: JSON.stringify({ survivorId: chosenSurvivorId, note }),
      }),
    onSuccess: (res: any) => {
      invalidate();
      setSelected(null);
      toast.success(`Merged ${res?.duplicateCode ?? 'duplicate'} into master ${res?.survivorCode ?? 'record'}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Merge failed'),
  });

  const dismissMut = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      apiFetch(`/enterprise/mpi/${id}/dismiss`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }),
    onSuccess: () => {
      invalidate();
      setSelected(null);
      toast.success('Candidate pair dismissed as distinct patients.');
    },
    onError: (e: any) => toast.error(e?.message || 'Dismiss failed'),
  });

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return [
        c.caseCode,
        c.patientA?.fullName,
        c.patientA?.patientCode,
        c.patientA?.phone,
        c.patientB?.fullName,
        c.patientB?.patientCode,
        c.patientB?.phone,
      ].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [candidates, search, statusFilter]);

  const openCompare = (c: any) => {
    setSelected(c);
    setSurvivorId(c.patientA.id);
    setDecisionNote('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">Master Patient Index (MPI)</h1>
        <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
          Duplicate identity candidate matching, side-by-side demographic comparison, safe non-destructive merge workflow, and merge audit trail.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          title="Pending Review"
          value={summary.pending ?? 0}
          icon={AlertTriangle}
          tone="butter"
          subtitle={`Of ${summary.totalCandidates ?? 0} candidate ${summary.totalCandidates === 1 ? 'pair' : 'pairs'}`}
          badge={
            (summary.pending ?? 0) > 0
              ? { tone: 'warning', label: 'Review' }
              : { tone: 'ok', label: 'Clear' }
          }
          onClick={() => { setTab('candidates'); setStatusFilter('PENDING'); }}
          loading={isLoading}
        />
        <KpiCard
          title="High Confidence (≥80%)"
          value={summary.highConfidence ?? 0}
          icon={UserCheck}
          tone="sky"
          subtitle="Priority steward review"
          onClick={() => { setTab('candidates'); setStatusFilter('ALL'); }}
          loading={isLoading}
        />
        <KpiCard
          title="Safely Merged"
          value={summary.merged ?? 0}
          icon={GitMerge}
          tone="aqua"
          subtitle="Linked with no silent deletes"
          onClick={() => { setTab('candidates'); setStatusFilter('MERGED'); }}
          loading={isLoading}
        />
        <KpiCard
          title="Dismissed Pairs"
          value={summary.dismissed ?? 0}
          icon={XCircle}
          tone="lime"
          subtitle="Confirmed distinct patients"
          onClick={() => { setTab('candidates'); setStatusFilter('DISMISSED'); }}
          loading={isLoading}
        />
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F6F3EC] dark:bg-[#141824] border border-[#232A3F]/8 dark:border-[#EEF0F6]/8">
          <button
            type="button"
            onClick={() => setTab('candidates')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-full transition whitespace-nowrap shrink-0 ${
              tab === 'candidates' ? 'bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6] shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Duplicate Candidates ({candidates.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-full transition whitespace-nowrap shrink-0 ${
              tab === 'audit' ? 'bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6] shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Merge Audit Trail ({auditTrail.length})
          </button>
        </div>

        {tab === 'candidates' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, MRN, phone..."
                className="pl-8 py-1.5 text-xs"
              />
            </div>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="DISMISSED">Dismissed</option>
              <option value="MERGED">Merged</option>
              <option value="PENDING">Pending</option>
            </Select>
          </div>
        )}
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load MPI candidates.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="overflow-hidden"><TableSkeleton rows={5} cols={5} /></Card>
      ) : tab === 'candidates' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-[#F6F3EC]/70 dark:bg-[#141824]/70 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Case</th>
                  <th className="px-3 py-3 text-left font-medium">Record A</th>
                  <th className="px-3 py-3 text-left font-medium">Record B</th>
                  <th className="px-3 py-3 text-left font-medium">Confidence Score</th>
                  <th className="px-3 py-3 text-left font-medium">Matched Fields</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No duplicate patient candidates match your filters.</td>
                  </tr>
                ) : filteredCandidates.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F6F3EC]/50 dark:hover:bg-[#252D42]/50">
                    <td className="px-4 py-3 whitespace-nowrap font-semibold tabular-nums text-[#232A3F] dark:text-[#EEF0F6]">
                      {c.caseCode}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">{c.patientA.fullName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">DOB {c.patientA.dateOfBirth}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">{c.patientB.fullName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">DOB {c.patientB.dateOfBirth}</p>
                    </td>
                    <td className="px-3 py-3 min-w-[130px]">
                      <div className="flex items-center justify-between text-xs tabular-nums mb-1">
                        <span className={`font-semibold ${c.confidencePct >= 80 ? 'text-rose-600' : c.confidencePct >= 65 ? 'text-amber-600' : 'text-slate-600'}`}>
                          {c.confidencePct}%
                        </span>
                        <span className="text-slate-400">{c.confidencePct >= 80 ? 'High' : c.confidencePct >= 65 ? 'Medium' : 'Low'}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F6F3EC] dark:bg-[#141824] overflow-hidden">
                        <div
                          className={c.confidencePct >= 80 ? 'bg-rose-500 h-full' : c.confidencePct >= 65 ? 'bg-amber-500 h-full' : 'bg-slate-400 h-full'}
                          style={{ width: `${Math.min(100, c.confidencePct)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {(c.matchedFields ?? []).length > 0 ? c.matchedFields.join(', ') : 'Partial demographic'}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[c.status] ?? 'amber'}>{fmtEnum(c.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button
                        variant={c.status === 'PENDING' ? 'primary' : 'secondary'}
                        onClick={() => openCompare(c)}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        {c.status === 'PENDING' ? 'Compare' : 'View'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-[#F6F3EC]/70 dark:bg-[#141824]/70 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Case &amp; Action</th>
                  <th className="px-3 py-3 text-left font-medium">Master / Record A</th>
                  <th className="px-3 py-3 text-left font-medium">Archived / Record B</th>
                  <th className="px-3 py-3 text-left font-medium">Reviewer &amp; Time</th>
                  <th className="px-4 py-3 text-left font-medium">Decision Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                {auditTrail.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No merge or dismissal decisions recorded yet.
                    </td>
                  </tr>
                ) : auditTrail.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F6F3EC]/50 dark:hover:bg-[#252D42]/50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <History className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="font-semibold tabular-nums text-[#232A3F] dark:text-[#EEF0F6]">{entry.caseCode}</span>
                        <Badge tone={entry.action === 'MERGED' ? 'emerald' : 'neutral'}>{fmtEnum(entry.action)}</Badge>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">{entry.survivorName}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">{entry.duplicateName}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs">
                      <p className="text-slate-800 dark:text-slate-200">{entry.performedBy}</p>
                      <p className="text-slate-500 tabular-nums">{fmtDateTime(entry.performedAt)}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{entry.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Side-by-Side Comparison & Safe Merge Modal */}
      {selected && (
        <QuickModal title={`Identity Comparison — ${selected.caseCode} (${selected.confidencePct}% match)`} onClose={() => setSelected(null)} size="lg">
          <div className="space-y-4 text-sm">
            {selected.status === 'PENDING' && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                Select which patient record should remain the <strong>Master Record</strong>. Merging is non-destructive: the secondary record is archived and linked to the surviving master record, never silently deleted.
              </div>
            )}

            <div className="overflow-x-auto border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium w-32">Field</th>
                    <th className="px-3 py-2 text-left font-medium">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#232A3F] dark:text-[#EEF0F6]">
                        {selected.status === 'PENDING' && (
                          <input
                            type="radio"
                            name="survivor"
                            checked={survivorId === selected.patientA.id}
                            onChange={() => setSurvivorId(selected.patientA.id)}
                          />
                        )}
                        <span>{selected.patientA.fullName} (Master A)</span>
                      </label>
                    </th>
                    <th className="px-3 py-2 text-left font-medium">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#232A3F] dark:text-[#EEF0F6]">
                        {selected.status === 'PENDING' && (
                          <input
                            type="radio"
                            name="survivor"
                            checked={survivorId === selected.patientB.id}
                            onChange={() => setSurvivorId(selected.patientB.id)}
                          />
                        )}
                        <span>{selected.patientB.fullName} (Candidate B)</span>
                      </label>
                    </th>
                    <th className="px-3 py-2 text-left font-medium w-24">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                  {(selected.fieldComparisons ?? []).map((row: any) => (
                    <tr key={row.field}>
                      <td className="px-3 py-2 font-medium text-slate-500">{row.field}</td>
                      <td className="px-3 py-2 text-[#232A3F] dark:text-[#EEF0F6] tabular-nums">{row.valueA}</td>
                      <td className="px-3 py-2 text-[#232A3F] dark:text-[#EEF0F6] tabular-nums">{row.valueB}</td>
                      <td className="px-3 py-2">
                        <Badge tone={MATCH_TONE[row.match] ?? 'neutral'}>{fmtEnum(row.match)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selected.status === 'PENDING' ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Steward Verification Note</label>
                  <Input
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder="Record verification evidence (e.g., ID check, phone confirmation)..."
                  />
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
                  <Button
                    variant="secondary"
                    disabled={dismissMut.isPending}
                    onClick={() => dismissMut.mutate({ id: selected.id, note: decisionNote })}
                    className="whitespace-nowrap shrink-0"
                  >
                    <XCircle className="h-4 w-4" /> Dismiss as Distinct
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" onClick={() => setSelected(null)}>Cancel</Button>
                    <Button
                      disabled={mergeMut.isPending}
                      onClick={() => mergeMut.mutate({ id: selected.id, chosenSurvivorId: survivorId, note: decisionNote })}
                      className="whitespace-nowrap shrink-0"
                    >
                      <GitMerge className="h-4 w-4" /> {mergeMut.isPending ? 'Merging...' : 'Confirm Safe Merge'}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-slate-500">
                <div className="flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-emerald-600" />
                  <span>{selected.decisionNote ?? `Reviewed by ${selected.reviewedBy ?? 'MPI Steward'}`}</span>
                </div>
                <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
              </div>
            )}
          </div>
        </QuickModal>
      )}
    </div>
  );
}
