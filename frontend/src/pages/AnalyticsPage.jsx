import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Brain, FileDown, ShieldAlert, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { analyticsApi } from '../services/api';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DashboardSkeleton,
  EmptyState,
} from '../components/ui';

function RiskMeter({ score = 0, category = 'Low' }) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const strokeColor =
    category === 'High'
      ? 'var(--color-danger)'
      : category === 'Moderate'
      ? 'var(--color-warning)'
      : 'var(--color-success)';
  const radius = 54;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="flex flex-col items-center">
      <svg
        width="144"
        height="86"
        viewBox="0 0 144 86"
        role="img"
        aria-label={`Risk score ${clamped} out of 100 (${category})`}
      >
        <path
          d="M 18 74 A 54 54 0 0 1 126 74"
          fill="none"
          stroke="var(--color-border)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M 18 74 A 54 54 0 0 1 126 74"
          fill="none"
          stroke={strokeColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 450ms ease' }}
        />
        <text x="72" y="64" textAnchor="middle" className="fill-[var(--color-heading)] font-extrabold text-2xl tabular-nums">
          {clamped}
        </text>
        <text x="72" y="80" textAnchor="middle" className="fill-[var(--color-muted)] text-[10px] font-semibold">
          OUT OF 100
        </text>
      </svg>
    </div>
  );
}

export default function AnalyticsPage() {
  const { user } = useAuth();
  const [adherence, setAdherence] = useState(null);
  const [risk, setRisk] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([analyticsApi.adherence(), analyticsApi.risk()])
      .then(([aRes, rRes]) => {
        setAdherence(aRes.data);
        setRisk(rRes.data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <DashboardSkeleton />;

  const trendAll = adherence?.daily_trend || [];
  const weeklyLine = trendAll.slice(-7);
  const hasTrendData = trendAll.some((d) => d.adherence_percentage !== null);

  const slotChartData = ['morning', 'afternoon', 'evening', 'night'].map((slot) => ({
    slot: slot.charAt(0).toUpperCase() + slot.slice(1),
    adherence: adherence?.slot_breakdown?.[slot]?.adherence_percentage ?? 0,
    hasData: adherence?.slot_breakdown?.[slot]?.has_data ?? false,
  }));

  const overall = adherence?.overall || {};
  const distData = [
    { name: 'Taken', value: overall.taken_doses || 0, color: '#15803D' },
    { name: 'Missed', value: overall.missed_doses || 0, color: '#C83E3E' },
    { name: 'Skipped', value: overall.skipped_doses || 0, color: '#B45309' },
  ].filter((x) => x.value > 0);

  const heatmap = risk?.behaviour_profile?.slot_heatmap || [];

  const heatColor = (val) => {
    if (val === null || val === undefined) {
      return 'bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border border-[var(--color-border)]';
    }
    if (val >= 85) {
      return 'bg-[var(--color-success-bg)] text-[var(--color-success)] border border-[var(--color-success-border)]';
    }
    if (val >= 60) {
      return 'bg-[var(--color-warning-bg)] text-[var(--color-warning)] border border-[var(--color-warning-border)]';
    }
    return 'bg-[var(--color-danger-bg)] text-[var(--color-danger)] border border-[var(--color-danger-border)]';
  };

  return (
    <div className="mt-page-stack">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="page-title">Medication Intelligence</h1>
            <Badge tone={user?.is_demo ? 'moderate' : 'mint'} showIcon={false}>
              {user?.is_demo ? 'Synthetic Demo Dataset' : 'Live Patient Dataset'}
            </Badge>
          </div>
          <p className="page-subtitle">
            Understand your adherence patterns and identify opportunities to improve consistency.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={FileDown} onClick={() => analyticsApi.downloadPdf('weekly')}>
            Weekly Doctor PDF
          </Button>
          <Button variant="primary" size="sm" icon={FileDown} onClick={() => analyticsApi.downloadPdf('monthly')}>
            Monthly Doctor PDF
          </Button>
        </div>
      </div>

      {/* AI RISK CARD */}
      {risk && (
        <Card className="mt-ai-panel space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-5 border-b border-[var(--color-border)]">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-[var(--radius-md)] bg-[var(--color-navy)] text-[#5EEAD4] flex items-center justify-center shrink-0">
                <Brain className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="section-title">Explainable Missed-Dose Risk Assessment</h2>
                  <Badge tone={(risk.risk_category || 'Low').toLowerCase()}>
                    {risk.risk_category} Risk
                  </Badge>
                </div>
                <p className="meta-label mt-1">
                  Engine: {risk.engine_type} · Prototype Thresholds: 0–29 Low · 30–59 Moderate · 60–100 High
                </p>
              </div>
            </div>

            <div className="flex items-center justify-center bg-[var(--color-surface-subtle)] rounded-[var(--radius-lg)] px-5 py-3 border border-[var(--color-border)]">
              <RiskMeter score={risk.risk_score} category={risk.risk_category} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-primary-dark)] mb-1.5">
                  Prediction Explanation
                </div>
                <p className="body-text text-sm">{risk.explanation}</p>
              </div>

              <div className="p-4 rounded-[var(--radius-md)] bg-[var(--color-mint)]/60 border border-[var(--color-mint-border)] text-xs text-[var(--color-primary-dark)]">
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  <Sparkles className="w-3.5 h-3.5" /> Suggested Reminder-Support Action
                </div>
                <p className="leading-relaxed m-0">{risk.suggested_action}</p>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                  Behavioural Insights
                </div>
                {(risk.behaviour_profile?.insights || []).map((ins, i) => (
                  <div key={i} className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                    • {ins}
                  </div>
                ))}
              </div>

              {risk.optional_ml_prototype?.available && (
                <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)]">
                  <strong>Auxiliary ML Prototype ({risk.optional_ml_prototype.model}):</strong> Estimated next
                  vulnerable-slot miss probability: {risk.optional_ml_prototype.estimated_next_slot_miss_probability}% (n=
                  {risk.optional_ml_prototype.sample_size}).
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                Main Contributing Factors
              </div>
              {(risk.contributing_factors || []).length === 0 ? (
                <EmptyState
                  icon={Brain}
                  title="Awaiting dose history"
                  description="Factors populate automatically once scheduled doses are confirmed or resolved."
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {risk.contributing_factors.map((f, i) => (
                    <div
                      key={i}
                      className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)]"
                    >
                      <div className="flex justify-between text-xs font-bold text-[var(--color-navy)] mb-1.5 gap-2">
                        <span>{f.factor}</span>
                        <span className="text-[var(--color-primary-dark)] tabular-nums shrink-0">
                          {f.points}/{f.max_points} pts
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--color-border)] overflow-hidden mb-1.5">
                        <div
                          className="h-full bg-[var(--color-primary)] rounded-full transition-all"
                          style={{ width: `${Math.min(100, (f.points / Math.max(1, f.max_points)) * 100)}%` }}
                        />
                      </div>
                      <p className="meta-label leading-snug m-0">{f.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 meta-label pt-3 border-t border-[var(--color-border)]">
            <ShieldAlert className="w-4 h-4 text-[var(--color-warning)] shrink-0 mt-0.5" />
            <span>{risk.disclaimer}</span>
          </div>
        </Card>
      )}

      {/* WEEKLY LINE + MONTHLY BAR CHARTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Weekly Adherence Trend" subtitle="Last 7 days (% of eligible doses taken)" />
          {hasTrendData ? (
            <div className="h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weeklyLine}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} stroke="var(--color-muted)" />
                  <YAxis domain={[0, 100]} fontSize={11} stroke="var(--color-muted)" />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="adherence_percentage"
                    name="Adherence %"
                    stroke="#0D9488"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#0D9488' }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No weekly trend data yet" description="Log daily doses to display your 7-day trend." />
          )}
        </Card>

        <Card>
          <CardHeader title="Monthly Window Adherence" subtitle="14-day daily adherence bars (%)" />
          {hasTrendData ? (
            <div className="h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendAll}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} stroke="var(--color-muted)" />
                  <YAxis domain={[0, 100]} fontSize={11} stroke="var(--color-muted)" />
                  <Tooltip />
                  <Bar dataKey="adherence_percentage" name="Adherence %" fill="#3182CE" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No monthly bar data yet" description="Adherence bars appear once doses are resolved." />
          )}
        </Card>
      </div>

      {/* DISTRIBUTION DONUT + TIME OF DAY BAR */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5">
          <CardHeader title="Taken vs Missed Distribution" subtitle="Overall recorded dose outcomes" />
          {distData.length > 0 ? (
            <div className="flex flex-col items-center">
              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={distData} dataKey="value" innerRadius={56} outerRadius={82} paddingAngle={4} stroke="none">
                      {distData.map((d, idx) => (
                        <Cell key={idx} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold tabular-nums flex-wrap justify-center">
                {distData.map((d) => (
                  <span key={d.name} className="inline-flex items-center gap-1.5 text-[var(--color-text)]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}: {d.value}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState
              title="No dose outcomes yet"
              description="Distribution updates as doses are taken, missed, or skipped."
            />
          )}
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader title="Adherence by Time of Day" subtitle="Morning, Afternoon, Evening, and Night comparison" />
          {slotChartData.some((s) => s.hasData) ? (
            <div className="h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={slotChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF0" vertical={false} />
                  <XAxis dataKey="slot" fontSize={12} stroke="var(--color-muted)" />
                  <YAxis domain={[0, 100]} fontSize={11} stroke="var(--color-muted)" />
                  <Tooltip />
                  <Bar dataKey="adherence" name="Adherence %" fill="#0D9488" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              title="No time-slot history yet"
              description="Track morning and evening doses to identify your strongest routine."
            />
          )}
        </Card>
      </div>

      {/* HEATMAP */}
      <Card>
        <CardHeader title="Missed-Dose Time-Slot Heatmap" subtitle="Day-of-week × time-of-day adherence percentage" />
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-center border-separate border-spacing-1.5 min-w-[460px]">
            <thead>
              <tr className="text-[var(--color-muted)]">
                <th className="py-2 text-left font-semibold">Day</th>
                <th className="py-2 font-semibold">Morning</th>
                <th className="py-2 font-semibold">Afternoon</th>
                <th className="py-2 font-semibold">Evening</th>
                <th className="py-2 font-semibold">Night</th>
              </tr>
            </thead>
            <tbody>
              {heatmap.map((row) => (
                <tr key={row.day}>
                  <td className="py-1.5 text-left font-bold text-[var(--color-navy)] w-14">{row.day}</td>
                  {['morning', 'afternoon', 'evening', 'night'].map((slot) => (
                    <td key={slot}>
                      <div className={`py-2 px-2.5 rounded-[var(--radius-sm)] font-semibold tabular-nums ${heatColor(row[slot])}`}>
                        {row[slot] !== null && row[slot] !== undefined ? `${row[slot]}%` : '—'}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* CONSISTENCY BADGES */}
      <Card>
        <CardHeader icon={Award} title="Medication Consistency Badges" subtitle="Earned strictly from confirmed dose history" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(adherence?.badges || []).map((b) => (
            <div
              key={b.id}
              className={`p-4 rounded-[var(--radius-md)] border transition ${
                b.earned
                  ? 'bg-[var(--color-success-bg)]/70 border-[var(--color-success-border)]'
                  : 'bg-[var(--color-surface-subtle)] border-[var(--color-border)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-[var(--color-navy)]">{b.title}</span>
                <Badge tone={b.earned ? 'taken' : 'pending'} showIcon={false}>
                  {b.earned ? 'Earned' : `${b.progress}/${b.target}`}
                </Badge>
              </div>
              <p className="meta-label mt-2 leading-relaxed">{b.description}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
