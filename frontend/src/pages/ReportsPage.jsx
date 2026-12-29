import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, Clock, FileBarChart2, FileDown, MinusCircle, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { analyticsApi, doseApi, medApi } from '../services/api';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DashboardSkeleton,
  EmptyState,
  StatCard,
  useToast,
} from '../components/ui';

export default function ReportsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [period, setPeriod] = useState('weekly');
  const [startDate, setStartDate] = useState(new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [adherence, setAdherence] = useState(null);
  const [meds, setMeds] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    Promise.all([analyticsApi.adherence(), medApi.list(), doseApi.history({ days: 90 })])
      .then(([aRes, mRes, hRes]) => {
        setAdherence(aRes.data);
        setMeds(mRes.data.medications || []);
        setHistory(hRes.data.history || []);
      })
      .catch(() => showToast('Failed to load report data.', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const handlePeriodPreset = (p) => {
    setPeriod(p);
    const today = new Date();
    const offset = p === 'weekly' ? 6 : 29;
    setEndDate(today.toISOString().slice(0, 10));
    setStartDate(new Date(today.getTime() - offset * 86400000).toISOString().slice(0, 10));
  };

  const handleDownload = async (p) => {
    setDownloading(true);
    try {
      await analyticsApi.downloadPdf(p);
      showToast(`Downloaded ${p} doctor visit PDF summary.`);
    } catch {
      showToast('Failed to generate PDF report.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) return <DashboardSkeleton />;

  const filteredLogs = history.filter((h) => h.local_date >= startDate && h.local_date <= endDate);
  const taken = filteredLogs.filter((h) => h.status === 'TAKEN').length;
  const missed = filteredLogs.filter((h) => h.status === 'MISSED').length;
  const skipped = filteredLogs.filter((h) => h.status === 'SKIPPED').length;
  const eligible = taken + missed;
  const rangePct = eligible > 0 ? Math.round((taken / eligible) * 1000) / 10 : null;

  const chartTrend = (adherence?.daily_trend || []).filter((d) => d.date >= startDate && d.date <= endDate);

  return (
    <div className="mt-page-stack">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Medication Reports Center</h1>
          <p className="page-subtitle">
            Generate doctor-ready PDF summaries and inspect weekly, monthly, or custom date-range adherence.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button variant="navy" icon={FileDown} loading={downloading} onClick={() => handleDownload('weekly')}>
            Download Weekly PDF
          </Button>
          <Button variant="primary" icon={FileDown} loading={downloading} onClick={() => handleDownload('monthly')}>
            Download Monthly PDF
          </Button>
        </div>
      </div>

      <Card padding="p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="mt-segmented w-fit">
            {[
              { id: 'weekly', label: 'Weekly (7d)' },
              { id: 'monthly', label: 'Monthly (30d)' },
              { id: 'custom', label: 'Custom Range' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => (tab.id === 'custom' ? setPeriod('custom') : handlePeriodPreset(tab.id))}
                className={`mt-segmented-btn ${period === tab.id ? 'is-active-navy' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs flex-wrap">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPeriod('custom');
                setStartDate(e.target.value);
              }}
              className="mt-input w-auto min-h-[36px] py-1.5 text-xs"
            />
            <span className="meta-label">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPeriod('custom');
                setEndDate(e.target.value);
              }}
              className="mt-input w-auto min-h-[36px] py-1.5 text-xs"
            />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Range Adherence"
          value={rangePct !== null ? `${rangePct}%` : '—'}
          description={`${startDate} to ${endDate}`}
          icon={Clock}
          tone="teal"
        />
        <StatCard
          title="Taken Doses"
          value={taken}
          description="Confirmed within schedule"
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          title="Missed Doses"
          value={missed}
          description="Unconfirmed past grace period"
          icon={AlertCircle}
          tone="danger"
        />
        <StatCard
          title="Skipped Doses"
          value={skipped}
          description="Excluded from adherence denominator"
          icon={MinusCircle}
          tone="warning"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader icon={FileBarChart2} title="Chart Preview" subtitle="Daily adherence within selected range" />
          {chartTrend.some((c) => c.adherence_percentage !== null) ? (
            <div className="h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} stroke="var(--color-muted)" />
                  <YAxis domain={[0, 100]} fontSize={11} stroke="var(--color-muted)" />
                  <Tooltip />
                  <Bar dataKey="adherence_percentage" name="Adherence %" fill="#0D9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={FileBarChart2}
              title="No chart entries in range"
              description="Expand the date range or log doses to preview your adherence chart."
            />
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="Doctor Visit Preview" subtitle={`${user?.full_name} · ${meds.length} medications`} />
          <div className="space-y-2.5 text-xs">
            {(adherence?.medication_breakdown || []).length === 0 ? (
              <p className="meta-label">No medication breakdown available yet.</p>
            ) : (
              adherence.medication_breakdown.map((m) => (
                <div
                  key={m.medication_id}
                  className="p-3 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--color-navy)] truncate">{m.name}</div>
                    <div className="meta-label tabular-nums">
                      {m.taken_doses} taken · {m.missed_doses} missed
                    </div>
                  </div>
                  <Badge
                    tone={
                      m.adherence_percentage >= 80
                        ? 'taken'
                        : m.adherence_percentage === null
                        ? 'pending'
                        : 'moderate'
                    }
                    showIcon={false}
                  >
                    {m.adherence_percentage !== null ? `${m.adherence_percentage}%` : 'No data'}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
