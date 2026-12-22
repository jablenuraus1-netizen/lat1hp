import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Plus,
  Thermometer,
  Wind,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, Select } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { MasterColumn, MasterTable } from '../../components/ui/MasterTable';
import { QuickModal } from '../../components/ui/QuickModal';

interface VitalSampleRecord {
  id: string;
  patientCode: string;
  patientName: string;
  wardBed: string;
  bpSystolic: number;
  bpDiastolic: number;
  heartRate: number;
  spo2: number;
  temperatureC: number;
  respRate: number;
  news2: number;
  status: 'NORMAL' | 'WARNING' | 'CRITICAL';
  recordedBy: string;
  recordedAt: string;
}

const INITIAL_VITALS: VitalSampleRecord[] = [
  {
    id: 'vit-1',
    patientCode: 'PAT-0001',
    patientName: 'Amina Islam',
    wardBed: 'ICU Wing · B-11',
    bpSystolic: 94,
    bpDiastolic: 58,
    heartRate: 118,
    spo2: 91,
    temperatureC: 38.6,
    respRate: 24,
    news2: 8,
    status: 'CRITICAL',
    recordedBy: 'Nurse Tasnim Akter',
    recordedAt: '10 mins ago',
  },
  {
    id: 'vit-2',
    patientCode: 'PAT-0003',
    patientName: 'Farhana Akter',
    wardBed: 'ICU Wing · B-15',
    bpSystolic: 116,
    bpDiastolic: 74,
    heartRate: 88,
    spo2: 96,
    temperatureC: 37.1,
    respRate: 18,
    news2: 2,
    status: 'NORMAL',
    recordedBy: 'Nurse Daniel Brooks',
    recordedAt: '22 mins ago',
  },
  {
    id: 'vit-3',
    patientCode: 'PAT-0004',
    patientName: 'Imran Ahmed',
    wardBed: 'ICU Wing · B-12',
    bpSystolic: 142,
    bpDiastolic: 90,
    heartRate: 102,
    spo2: 93,
    temperatureC: 38.1,
    respRate: 21,
    news2: 5,
    status: 'WARNING',
    recordedBy: 'Nurse Tasnim Akter',
    recordedAt: '35 mins ago',
  },
  {
    id: 'vit-4',
    patientCode: 'PAT-0005',
    patientName: 'Zoya Chowdhury',
    wardBed: 'ICU Wing · B-14',
    bpSystolic: 120,
    bpDiastolic: 78,
    heartRate: 76,
    spo2: 98,
    temperatureC: 36.8,
    respRate: 16,
    news2: 0,
    status: 'NORMAL',
    recordedBy: 'Nurse Nusrat Sarker',
    recordedAt: '48 mins ago',
  },
  {
    id: 'vit-5',
    patientCode: 'PAT-0006',
    patientName: 'Arif Sarker',
    wardBed: 'ICU Wing · B-13',
    bpSystolic: 104,
    bpDiastolic: 66,
    heartRate: 108,
    spo2: 93,
    temperatureC: 37.7,
    respRate: 22,
    news2: 6,
    status: 'WARNING',
    recordedBy: 'Nurse Daniel Brooks',
    recordedAt: '1 hour ago',
  },
  {
    id: 'vit-6',
    patientCode: 'PAT-0007',
    patientName: 'Maliha Talukder',
    wardBed: 'General Ward A · B-05',
    bpSystolic: 118,
    bpDiastolic: 76,
    heartRate: 72,
    spo2: 99,
    temperatureC: 36.7,
    respRate: 15,
    news2: 0,
    status: 'NORMAL',
    recordedBy: 'Nurse Sabrina Talukder',
    recordedAt: '1 hour ago',
  },
];

function computeNewsStatus(
  bpSys: number,
  hr: number,
  spo2: number,
  temp: number,
): { news2: number; status: 'NORMAL' | 'WARNING' | 'CRITICAL' } {
  let score = 0;
  if (bpSys <= 90 || bpSys >= 220) score += 3;
  else if (bpSys <= 100) score += 2;
  if (hr >= 111 || hr <= 40) score += 2;
  else if (hr >= 91) score += 1;
  if (spo2 <= 91) score += 3;
  else if (spo2 <= 93) score += 2;
  if (temp >= 38.5 || temp <= 35.0) score += 2;
  else if (temp >= 38.0) score += 1;
  const status = score >= 7 ? 'CRITICAL' : score >= 4 ? 'WARNING' : 'NORMAL';
  return { news2: score, status };
}

function StatusChip({ status }: { status: VitalSampleRecord['status'] }) {
  if (status === 'CRITICAL') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 px-2.5 py-1 text-xs font-semibold">
        <AlertTriangle className="h-3.5 w-3.5" /> Critical
      </span>
    );
  }
  if (status === 'WARNING') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FBEBB5] text-[#232A3F] px-2.5 py-1 text-xs font-semibold">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-700" /> Warning
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#CDEFE8] text-[#232A3F] px-2.5 py-1 text-xs font-semibold">
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" /> Normal
    </span>
  );
}

export function VitalsPage() {
  const [records, setRecords] = useState<VitalSampleRecord[]>(INITIAL_VITALS);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    patientName: '',
    wardBed: 'General Ward A · B-02',
    bpSystolic: '120',
    bpDiastolic: '78',
    heartRate: '76',
    spo2: '98',
    temperatureC: '36.8',
    respRate: '16',
    recordedBy: 'Nurse Tasnim Akter',
  });

  const counts = useMemo(
    () => ({
      total: records.length,
      critical: records.filter((r) => r.status === 'CRITICAL').length,
      warning: records.filter((r) => r.status === 'WARNING').length,
      normal: records.filter((r) => r.status === 'NORMAL').length,
    }),
    [records],
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.patientName.trim()) {
      toast.error('Please enter a patient name.');
      return;
    }
    const bpSystolic = Number(form.bpSystolic) || 120;
    const bpDiastolic = Number(form.bpDiastolic) || 78;
    const heartRate = Number(form.heartRate) || 76;
    const spo2 = Number(form.spo2) || 98;
    const temperatureC = Number(form.temperatureC) || 36.8;
    const respRate = Number(form.respRate) || 16;
    const { news2, status } = computeNewsStatus(bpSystolic, heartRate, spo2, temperatureC);

    const next: VitalSampleRecord = {
      id: `vit-${Date.now()}`,
      patientCode: `PAT-${String(records.length + 11).padStart(4, '0')}`,
      patientName: form.patientName.trim(),
      wardBed: form.wardBed.trim() || 'OPD Triage',
      bpSystolic,
      bpDiastolic,
      heartRate,
      spo2,
      temperatureC,
      respRate,
      news2,
      status,
      recordedBy: form.recordedBy.trim() || 'Triage Nurse',
      recordedAt: 'Just now',
    };
    setRecords((prev) => [next, ...prev]);
    setModalOpen(false);
    setForm({ ...form, patientName: '' });
    toast.success(`Vitals charted for ${next.patientName} (NEWS2 ${news2})`);
  };

  const columns: MasterColumn<VitalSampleRecord>[] = useMemo(
    () => [
      {
        id: 'patientName',
        label: 'Patient',
        mobilePrimary: true,
        accessor: (r) => r.patientName,
        sortable: true,
        filterType: 'text',
        minWidth: 170,
        render: (r) => (
          <div>
            <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{r.patientName}</p>
            <p className="text-[11px] font-mono opacity-60">{r.patientCode}</p>
          </div>
        ),
      },
      {
        id: 'wardBed',
        label: 'Location',
        mobileSecondary: true,
        accessor: (r) => r.wardBed,
        sortable: true,
        filterType: 'text',
        minWidth: 160,
      },
      {
        id: 'bp',
        label: 'BP (mmHg)',
        accessor: (r) => `${r.bpSystolic}/${r.bpDiastolic}`,
        sortValue: (r) => r.bpSystolic,
        sortable: true,
        align: 'right',
        width: 110,
        render: (r) => <span className="font-mono font-medium">{r.bpSystolic}/{r.bpDiastolic}</span>,
      },
      {
        id: 'heartRate',
        label: 'HR (bpm)',
        accessor: (r) => r.heartRate,
        sortValue: (r) => r.heartRate,
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 95,
        render: (r) => <span className="font-mono">{r.heartRate}</span>,
      },
      {
        id: 'spo2',
        label: 'SpO₂',
        accessor: (r) => r.spo2,
        sortValue: (r) => r.spo2,
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 95,
        render: (r) => (
          <span className="inline-flex items-center gap-1 font-mono">
            <Wind className="h-3.5 w-3.5 opacity-60" />
            {r.spo2}%
          </span>
        ),
      },
      {
        id: 'temperatureC',
        label: 'Temp',
        accessor: (r) => r.temperatureC,
        sortValue: (r) => r.temperatureC,
        sortable: true,
        align: 'right',
        width: 95,
        render: (r) => (
          <span className="inline-flex items-center gap-1 font-mono">
            <Thermometer className="h-3.5 w-3.5 opacity-60" />
            {r.temperatureC.toFixed(1)}°C
          </span>
        ),
      },
      {
        id: 'respRate',
        label: 'RR',
        accessor: (r) => r.respRate,
        sortValue: (r) => r.respRate,
        sortable: true,
        align: 'right',
        width: 75,
        render: (r) => <span className="font-mono">{r.respRate}</span>,
      },
      {
        id: 'news2',
        label: 'NEWS2',
        accessor: (r) => r.news2,
        sortValue: (r) => r.news2,
        sortable: true,
        filterType: 'numberRange',
        align: 'right',
        width: 90,
        render: (r) => <span className="font-mono font-bold">{r.news2}</span>,
      },
      {
        id: 'status',
        label: 'Status',
        accessor: (r) => (r.status === 'CRITICAL' ? 'Critical' : r.status === 'WARNING' ? 'Warning' : 'Normal'),
        sortable: true,
        filterType: 'select',
        filterOptions: [
          { value: 'Critical', label: 'Critical' },
          { value: 'Warning', label: 'Warning' },
          { value: 'Normal', label: 'Normal' },
        ],
        width: 130,
        render: (r) => <StatusChip status={r.status} />,
      },
      {
        id: 'recordedAt',
        label: 'Recorded',
        accessor: (r) => `${r.recordedAt} · ${r.recordedBy}`,
        minWidth: 160,
        render: (r) => (
          <div className="text-xs">
            <div>{r.recordedAt}</div>
            <div className="opacity-60">{r.recordedBy}</div>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">
            Clinical Vitals Monitor
          </h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Real-time bedside observations, NEWS2 early-warning triage, and nursing shift checks (sample telemetry).
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> Record Vitals
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Readings"
          value={counts.total}
          icon={Activity}
          tone="sky"
          sparkData={records.map((r) => r.news2)}
          meta="NEWS2 trend (latest)"
          subtitle="Active ward & ICU charts"
        />
        <KpiCard
          title="Stable (NEWS2 0–3)"
          value={counts.normal}
          icon={CheckCircle2}
          tone="aqua"
          progress={counts.total > 0 ? Math.round((counts.normal / counts.total) * 100) : 0}
          progressLabel={`${counts.total > 0 ? Math.round((counts.normal / counts.total) * 100) : 0}% nominal`}
          subtitle="Routine q4h observation"
          badge={{ tone: 'ok', label: 'Stable' }}
        />
        <KpiCard
          title="Watch (NEWS2 4–6)"
          value={counts.warning}
          icon={AlertTriangle}
          tone="butter"
          progress={counts.total > 0 ? Math.round((counts.warning / counts.total) * 100) : 0}
          progressLabel="Repeat check q1h"
          subtitle="Clinical review recommended"
          badge={counts.warning > 0 ? { tone: 'warning', label: 'Monitor' } : null}
          trendIcon="activity"
        />
        <KpiCard
          title="Critical (NEWS2 ≥7)"
          value={counts.critical}
          icon={HeartPulse}
          tone="lime"
          subtitle="Immediate clinician escalation"
          meta={counts.critical > 0 ? 'Rapid response required' : 'No critical patients'}
          badge={counts.critical > 0 ? { tone: 'critical', label: 'Escalate' } : { tone: 'ok', label: 'Clear' }}
          trendIcon="activity"
        />
      </div>

      <MasterTable
        tableId="vitals"
        data={records}
        columns={columns}
        searchPlaceholder="Search patient, ward, bed, nurse..."
        searchFields={(r) => `${r.patientCode} ${r.patientName} ${r.wardBed} ${r.recordedBy} ${r.status}`}
        initialSort={[{ id: 'news2', dir: 'desc' }]}
        itemLabel={['reading', 'readings']}
        exportFilename="evercare-vitals"
        drawerTitle={(r) => `Vitals — ${r.patientName}`}
        renderDrawer={(r) => (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <StatusChip status={r.status} />
              <span className="font-mono text-xs opacity-65">{r.patientCode}</span>
            </div>
            <div className="rounded-[16px] bg-[#F6F3EC] dark:bg-[#141824] p-4 grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div>
                <p className="text-[11px] uppercase opacity-60">Blood Pressure</p>
                <p className="font-mono font-bold text-lg">{r.bpSystolic}/{r.bpDiastolic}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase opacity-60">Heart Rate</p>
                <p className="font-mono font-bold text-lg">{r.heartRate} bpm</p>
              </div>
              <div>
                <p className="text-[11px] uppercase opacity-60">SpO₂</p>
                <p className="font-mono font-bold text-lg">{r.spo2}%</p>
              </div>
              <div>
                <p className="text-[11px] uppercase opacity-60">Temperature</p>
                <p className="font-mono font-bold text-lg">{r.temperatureC.toFixed(1)}°C</p>
              </div>
              <div>
                <p className="text-[11px] uppercase opacity-60">Resp Rate</p>
                <p className="font-mono font-bold text-lg">{r.respRate}/min</p>
              </div>
              <div>
                <p className="text-[11px] uppercase opacity-60">NEWS2 Score</p>
                <p className="font-mono font-bold text-lg">{r.news2}</p>
              </div>
            </div>
            <div className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="opacity-60">Location</span>
                <span className="font-semibold">{r.wardBed}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Recorded By</span>
                <span className="font-medium">{r.recordedBy}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Recorded</span>
                <span className="font-medium">{r.recordedAt}</span>
              </div>
            </div>
          </div>
        )}
      />

      {modalOpen && (
        <QuickModal title="Record Patient Vitals" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Patient Name</label>
                <Input
                  required
                  value={form.patientName}
                  onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                  placeholder="e.g. Samiul Rahman"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Ward / Bed</label>
                <Input value={form.wardBed} onChange={(e) => setForm({ ...form, wardBed: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Systolic BP</label>
                <Input type="number" value={form.bpSystolic} onChange={(e) => setForm({ ...form, bpSystolic: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Diastolic BP</label>
                <Input type="number" value={form.bpDiastolic} onChange={(e) => setForm({ ...form, bpDiastolic: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Heart Rate</label>
                <Input type="number" value={form.heartRate} onChange={(e) => setForm({ ...form, heartRate: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">SpO₂ (%)</label>
                <Input type="number" value={form.spo2} onChange={(e) => setForm({ ...form, spo2: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Temp (°C)</label>
                <Input type="number" step="0.1" value={form.temperatureC} onChange={(e) => setForm({ ...form, temperatureC: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Resp Rate</label>
                <Input type="number" value={form.respRate} onChange={(e) => setForm({ ...form, respRate: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Recorded By</label>
              <Select value={form.recordedBy} onChange={(e) => setForm({ ...form, recordedBy: e.target.value })}>
                <option value="Nurse Tasnim Akter">Nurse Tasnim Akter</option>
                <option value="Nurse Daniel Brooks">Nurse Daniel Brooks</option>
                <option value="Nurse Nusrat Sarker">Nurse Nusrat Sarker</option>
                <option value="Nurse Sabrina Talukder">Nurse Sabrina Talukder</option>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Reading</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
