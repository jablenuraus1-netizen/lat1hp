import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { useLanguage } from '../../i18n/LanguageContext';
import { fmtCurrency, fmtDateOnly, fmtEnum, fmtNumber, isEnumLikeString, isRawCuid } from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from './Primitives';
import { Avatar } from './Avatar';
import { PhotoUploader, UploadCategory } from './PhotoUploader';
import { MasterColumn, MasterRowAction, MasterTable } from './MasterTable';

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea' | 'photo';
  category?: UploadCategory;
  options?: string[];
  required?: boolean;
  defaultValue?: string | number | boolean;
}

export interface CrudResourceConfig {
  key: string;
  label: string;
  fields: FieldDef[];
  pdfAction?: { path: (id: string) => string; filename: (id: string) => string; label: string };
}

function singularize(label: string): string {
  const trimmed = label.trim();
  if (trimmed.endsWith('Entries')) return trimmed.slice(0, -7) + 'Entry';
  if (trimmed.endsWith('ies')) return trimmed.slice(0, -3) + 'y';
  if (/(?:ches|shes|xes|zes|sses|statuses|buses|aliases|campuses)$/i.test(trimmed)) return trimmed.slice(0, -2);
  if (trimmed.endsWith('s') && !trimmed.endsWith('ss')) return trimmed.slice(0, -1);
  return trimmed;
}

const STATUS_FIELD_RE = /^(status|zone|priority|severity|screening|result|studyType|component|bloodGroup|compatible|passed|indicatorOk)$/i;
const MONEY_FIELD_RE = /(price|cost|amount|budget|salary|fee|balance|revenue|allocated|spent|paid|dailyRate|unitPrice|discount|tax)$/i;

function badgeToneFor(val: string): 'emerald' | 'rose' | 'amber' | 'blue' | 'indigo' | 'teal' | 'neutral' {
  const u = val.toUpperCase();
  if (['ACTIVE', 'COMPLETED', 'PASSED', 'AVAILABLE', 'STERILE', 'OPERATIONAL', 'NEGATIVE', 'NORMAL', 'YES', 'COMPATIBLE', 'TRUE', 'HEALTHY'].includes(u)) return 'emerald';
  if (['POSITIVE', 'CRITICAL', 'HIGH', 'EXPIRED', 'INCOMPATIBLE', 'DIRTY', 'FAILED', 'FALSE', 'NO', 'CANCELLED', 'RETIRED', 'HOLD', 'OVERDUE'].includes(u)) return 'rose';
  if (['PENDING', 'WARNING', 'MAINTENANCE', 'IN_PROGRESS', 'IN_USE', 'RESERVED', 'MODERATE', 'SCHEDULED'].includes(u)) return 'amber';
  if (['ECG', 'ECHO', 'PRBC', 'FFP', 'PLATELET'].includes(u)) return 'blue';
  return 'indigo';
}

function isIsoDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z?)?$/.test(val);
}

type CrudRow = Record<string, unknown> & { id: string };

function CrudSection({ config }: { config: CrudResourceConfig }) {
  const qc = useQueryClient();
  const { t } = useLanguage();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CrudRow | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [patientFilter, setPatientFilter] = useState('');

  const hasPatientField = config.fields.some((f) => f.name === 'patientId');
  const hasPregField = config.fields.some((f) => f.name === 'pregnancyRecordId');
  const hasUnitField = config.fields.some((f) => f.name === 'unitId');

  const { data: rawRows = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['crud', config.key],
    queryFn: () => apiFetch<Record<string, unknown>[]>(`/crud/${config.key}`),
  });

  const rows = useMemo<CrudRow[]>(
    () => (Array.isArray(rawRows) ? rawRows.map((r, i) => ({ ...r, id: String(r.id ?? `${config.key}-${i}`) })) : []),
    [rawRows, config.key],
  );

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    enabled: hasPatientField,
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=200');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const { data: pregRows = [] } = useQuery<any[]>({
    queryKey: ['crud', 'pregnancyRecords'],
    enabled: hasPregField,
    queryFn: () => apiFetch<any[]>('/crud/pregnancyRecords'),
  });

  const { data: unitRows = [] } = useQuery<any[]>({
    queryKey: ['crud', 'bloodUnits'],
    enabled: hasUnitField,
    queryFn: () => apiFetch<any[]>('/crud/bloodUnits'),
  });

  const singularLabel = singularize(config.label);

  const openCreate = () => {
    const initial: Record<string, string | boolean> = {};
    config.fields.forEach((f) => {
      if (f.type === 'checkbox') initial[f.name] = Boolean(f.defaultValue ?? false);
      else initial[f.name] = f.defaultValue !== undefined ? String(f.defaultValue) : '';
    });
    setEditing(null);
    setForm(initial);
    setPatientFilter('');
    setModalOpen(true);
  };

  const openEdit = (row: CrudRow) => {
    const initial: Record<string, string | boolean> = {};
    config.fields.forEach((f) => {
      const val = row[f.name];
      if (f.type === 'checkbox') initial[f.name] = Boolean(val);
      else if (f.type === 'date' && typeof val === 'string') initial[f.name] = val.slice(0, 10);
      else initial[f.name] = val !== null && val !== undefined ? String(val) : '';
    });
    setEditing(row);
    setForm(initial);
    setPatientFilter('');
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const path = editing ? `/crud/${config.key}/${String(editing.id)}` : `/crud/${config.key}`;
      const method = editing ? 'PATCH' : 'POST';
      const payload: Record<string, unknown> = { ...form };
      config.fields.forEach((f) => {
        if (f.type === 'photo' && payload[f.name] === '') {
          payload[f.name] = editing ? null : undefined;
        }
      });
      return apiFetch(path, { method, body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['crud', config.key] });
      toast.success(editing ? `${singularLabel} updated` : `${singularLabel} created`);
      setModalOpen(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/crud/${config.key}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['crud', config.key] });
      toast.success(`${singularLabel} deleted`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const filteredPatients = useMemo(() => {
    const q = patientFilter.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) => `${p.firstName} ${p.lastName} ${p.patientCode}`.toLowerCase().includes(q));
  }, [patients, patientFilter]);

  const columns = useMemo<MasterColumn<CrudRow>[]>(() => {
    return config.fields.map((c, idx) => {
      const isMoney = MONEY_FIELD_RE.test(c.name);
      const isSelect = c.type === 'select' && (c.options?.length ?? 0) > 0;
      return {
        id: c.name,
        label: t(c.label.replace(/\s*ID$/, '')),
        accessor: (row) => {
          if (c.name === 'patientId' && row.patientName) return String(row.patientName);
          if (c.name === 'pregnancyRecordId' && row.patientName) return String(row.patientName);
          if (c.name === 'unitId' && row.unitLabel) return String(row.unitLabel);
          const val = row[c.name];
          if (typeof val === 'number' || typeof val === 'string') return val;
          if (typeof val === 'boolean') return val ? 'Yes' : 'No';
          return '';
        },
        exportValue: (row) => {
          if (c.name === 'patientId' && row.patientName) return String(row.patientName);
          const val = row[c.name];
          if (typeof val === 'boolean') return val ? 'Yes' : 'No';
          if (isIsoDateString(val)) return fmtDateOnly(val);
          if (typeof val === 'number' && isMoney) return val.toFixed(2);
          return String(val ?? '');
        },
        render: (row) => {
          const val = row[c.name];
          if (c.name === 'patientId' && row.patientName) {
            return (
              <div>
                <div className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{String(row.patientName)}</div>
                <div className="text-[11px] font-mono opacity-60">{String(row.patientMeta ?? row.patientCode ?? '')}</div>
              </div>
            );
          }
          if (c.name === 'pregnancyRecordId' && row.patientName) {
            return (
              <div>
                <div className="font-semibold">{String(row.patientName)}</div>
                <div className="text-[11px] font-mono opacity-60">{String(row.patientCode ?? '')}</div>
              </div>
            );
          }
          if (c.name === 'unitId' && row.unitLabel) {
            return <span className="font-mono text-xs">{String(row.unitLabel)}</span>;
          }
          if (c.type === 'photo') {
            return (
              <Avatar
                src={val ? String(val) : null}
                name={String(row.visitorName ?? row.name ?? 'Photo')}
                size="sm"
                shape="rounded"
              />
            );
          }
          if (typeof val === 'boolean') return <Badge tone={val ? 'emerald' : 'rose'}>{val ? 'Yes' : 'No'}</Badge>;
          if (isIsoDateString(val)) return <span className="whitespace-nowrap text-xs tabular-nums">{fmtDateOnly(val)}</span>;
          if (typeof val === 'number' && c.name === 'fio2') {
            const r = Math.round(val * 100) / 100;
            return <span className="font-mono text-xs">{r} ({Math.round(r * 100)}%)</span>;
          }
          if (STATUS_FIELD_RE.test(c.name) && val !== null && val !== undefined && val !== '') {
            return <Badge tone={badgeToneFor(String(val))}>{fmtEnum(String(val))}</Badge>;
          }
          if (typeof val === 'number' && isMoney) {
            return <span className="font-mono text-xs font-semibold tabular-nums">{fmtCurrency(val)}</span>;
          }
          if (typeof val === 'string' && isRawCuid(val)) return <span className="opacity-40">—</span>;
          if (typeof val === 'string' && isEnumLikeString(val)) return <Badge tone={badgeToneFor(val)}>{fmtEnum(val)}</Badge>;
          const text = val !== null && val !== undefined && val !== '' ? String(val) : '—';
          return <span className="text-xs max-w-[240px] truncate block" title={text}>{text}</span>;
        },
        filterType: c.type === 'date' ? 'dateRange' : isMoney || c.type === 'number' ? 'numberRange' : isSelect ? 'select' : 'text',
        filterOptions: isSelect ? (c.options ?? []).map((opt) => ({ value: opt, label: fmtEnum(opt) })) : undefined,
        align: isMoney || c.type === 'number' ? 'right' : 'left',
        defaultHidden: idx >= 6,
        mobilePrimary: idx === 0,
        mobileSecondary: idx === 1,
      };
    });
  }, [config.fields, t]);

  const rowActions = useMemo<MasterRowAction<CrudRow>[]>(() => {
    const acts: MasterRowAction<CrudRow>[] = [];
    if (config.pdfAction) {
      acts.push({
        id: 'pdf',
        label: config.pdfAction.label,
        icon: <FileText className="h-3.5 w-3.5" />,
        onClick: (row) => downloadAuthedFile(config.pdfAction!.path(row.id), config.pdfAction!.filename(row.id)),
      });
    }
    acts.push({
      id: 'edit',
      label: 'Edit',
      icon: <Pencil className="h-3.5 w-3.5" />,
      onClick: (row) => openEdit(row),
    });
    acts.push({
      id: 'delete',
      label: 'Delete',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      variant: 'danger',
      confirmTitle: `Delete ${singularLabel}?`,
      confirmMessage: () => 'This action permanently removes the selected record.',
      confirmLabel: 'Delete',
      onClick: (row) => deleteMut.mutate(row.id),
    });
    return acts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.pdfAction, singularLabel, deleteMut]);

  return (
    <div className="space-y-4">
      <MasterTable<CrudRow>
        tableId={`crud-${config.key}`}
        title={t(config.label)}
        data={rows}
        columns={columns}
        loading={isLoading}
        error={isError ? (error instanceof Error ? error.message : 'Failed to load module data') : null}
        onRetry={() => refetch()}
        rowActions={rowActions}
        persistInUrl={false}
        defaultPageSize={25}
        pageSizeOptions={[15, 25, 50, 100]}
        exportFilename={config.key}
        itemLabel={[singularLabel.toLowerCase(), config.label.toLowerCase()]}
        headerActions={
          <Button type="button" onClick={openCreate} className="min-h-[40px]">
            <Plus className="h-4 w-4" />
            {t(`Add ${singularLabel}`)}
          </Button>
        }
        drawerTitle={() => `${singularLabel} Details`}
        renderDrawer={(detailRow) => (
          <div className="space-y-3 text-xs">
            {Boolean(detailRow.patientName) && (
              <div className="rounded-2xl bg-[#F6F3EC] dark:bg-[#141824] p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">Patient</div>
                <div className="font-bold text-sm mt-0.5">
                  {String(detailRow.patientName)}{' '}
                  <span className="font-mono text-xs opacity-60">({String(detailRow.patientMeta ?? detailRow.patientCode ?? '')})</span>
                </div>
              </div>
            )}
            {config.fields
              .filter((f) => f.name !== 'patientId')
              .map((f) => {
                const v = detailRow[f.name];
                return (
                  <div key={f.name} className="border-b border-[#232A3F]/8 dark:border-[#EEF0F6]/8 pb-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-55 mb-0.5">{t(f.label)}</div>
                    {f.type === 'photo' ? (
                      v ? (
                        <img
                          src={String(v)}
                          alt={f.label}
                          referrerPolicy="no-referrer"
                          className="mt-1 max-h-48 rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 object-contain"
                        />
                      ) : (
                        <div className="text-sm opacity-50">No photo uploaded</div>
                      )
                    ) : (
                      <div className="text-sm text-[#232A3F] dark:text-[#EEF0F6] whitespace-pre-wrap tabular-nums">
                        {typeof v === 'boolean'
                          ? v
                            ? 'Yes'
                            : 'No'
                          : isIsoDateString(v)
                            ? fmtDateOnly(v)
                            : typeof v === 'number' && MONEY_FIELD_RE.test(f.name)
                              ? fmtCurrency(v)
                              : typeof v === 'number'
                                ? fmtNumber(v)
                                : typeof v === 'string' && isRawCuid(v)
                                  ? '—'
                                  : typeof v === 'string' && isEnumLikeString(v)
                                    ? fmtEnum(v)
                                    : String(v ?? '—')}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      />

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141824]/60 backdrop-blur-[2px] p-4">
          <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 pb-3">
              <h3 className="text-base font-bold">{editing ? t(`Edit ${singularLabel}`) : t(`New ${singularLabel}`)}</h3>
              <Button variant="ghost" className="p-1" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMut.mutate();
              }}
              className="space-y-3"
            >
              {config.fields.map((f) => (
                <div key={f.name}>
                  {f.type === 'checkbox' ? (
                    <label className="flex items-center gap-2 text-sm font-medium pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(form[f.name])}
                        onChange={(e) => setForm({ ...form, [f.name]: e.target.checked })}
                        className="accent-[#232A3F] dark:accent-[#7FD1C3]"
                      />
                      {f.label}
                    </label>
                  ) : f.name === 'patientId' ? (
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold">
                        Patient {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      <Input
                        placeholder="Filter patients by name or code…"
                        value={patientFilter}
                        onChange={(e) => setPatientFilter(e.target.value)}
                        className="text-xs py-1.5"
                      />
                      <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                        <option value="">Select patient…</option>
                        {filteredPatients.map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.firstName} {p.lastName} ({p.patientCode}) — {p.gender}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : f.name === 'pregnancyRecordId' ? (
                    <>
                      <label className="block text-xs font-semibold mb-1">
                        Pregnancy Record {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                        <option value="">Select patient pregnancy…</option>
                        {pregRows.map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.patientName ?? 'Linked Patient'} — EDD {fmtDateOnly(p.eddDate)}
                          </option>
                        ))}
                      </Select>
                    </>
                  ) : f.name === 'unitId' ? (
                    <>
                      <label className="block text-xs font-semibold mb-1">
                        Blood Unit {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                        <option value="">Select blood unit…</option>
                        {unitRows.map((u: any) => (
                          <option key={u.id} value={u.id}>
                            {u.bagCode} — {u.bloodGroup} {u.component} ({fmtEnum(u.status)})
                          </option>
                        ))}
                      </Select>
                    </>
                  ) : f.type === 'photo' ? (
                    <PhotoUploader
                      category={f.category ?? 'visitors'}
                      label={`${f.label} (optional)`}
                      shape="rounded"
                      compact
                      enableCamera
                      fallbackName={String(form.visitorName ?? form.name ?? 'Visitor')}
                      value={String(form[f.name] ?? '')}
                      onChange={(url) => setForm({ ...form, [f.name]: url ?? '' })}
                    />
                  ) : (
                    <>
                      <label className="block text-xs font-semibold mb-1">
                        {f.label} {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      {f.type === 'select' ? (
                        <Select required={f.required} value={String(form[f.name] ?? '')} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                          <option value="">Select {f.label}…</option>
                          {(f.options ?? []).map((opt) => (
                            <option key={opt} value={opt}>
                              {fmtEnum(opt)}
                            </option>
                          ))}
                        </Select>
                      ) : f.type === 'textarea' ? (
                        <textarea
                          required={f.required}
                          rows={3}
                          value={String(form[f.name] ?? '')}
                          onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                          className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#7FD1C3]"
                        />
                      ) : (
                        <Input
                          type={f.type ?? 'text'}
                          step={f.type === 'number' ? 'any' : undefined}
                          required={f.required}
                          value={String(form[f.name] ?? '')}
                          onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                        />
                      )}
                    </>
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-3 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saveMut.isPending}>
                  {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : `Create ${singularLabel}`}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

export function CrudModulePage({
  title,
  subtitle,
  resources,
}: {
  title: string;
  subtitle: string;
  resources: CrudResourceConfig[];
}) {
  const { t } = useLanguage();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">{t(title)}</h1>
        <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65">{t(subtitle)}</p>
      </div>
      {resources.map((r) => (
        <CrudSection key={r.key} config={r} />
      ))}
    </div>
  );
}
