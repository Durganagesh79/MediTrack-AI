import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowLeft, Brain, FileDown, History, Pill } from 'lucide-react';
import { analyticsApi, caregiverApi, doseApi, medApi } from '../services/api';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DashboardSkeleton,
  StatCard,
  useToast,
} from '../components/ui';

export default function CaregiverPatientDetailPage() {
  const { patientId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [patientMeta, setPatientMeta] = useState(null);
  const [adherence, setAdherence] = useState(null);
  const [risk, setRisk] = useState(null);
  const [meds, setMeds] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      caregiverApi.patients(),
      analyticsApi.adherence(patientId),
      analyticsApi.risk(patientId),
      medApi.list(patientId),
      doseApi.history({ days: 30, patient_id: patientId }),
    ])
      .then(([pRes, aRes, rRes, mRes, hRes]) => {
        const match = (pRes.data.patients || []).find((p) => p.patient_id === patientId);
        setPatientMeta(match || null);
        setAdherence(aRes.data);
        setRisk(rRes.data);
        setMeds(mRes.data.medications || []);
        setHistory((hRes.data.history || []).slice(0, 12));
      })
      .catch(() => {
        showToast('You are not authorised to view this patient.', 'error');
        navigate('/caregiver');
      })
      .finally(() => setLoading(false));
  }, [patientId, navigate]);

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="mt-page-stack">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={() => navigate('/caregiver')}>
            Back
          </Button>
          <div>
            <h1 className="page-title">{patientMeta?.full_name || 'Patient Summary'}</h1>
            <p className="page-subtitle">
              {patientMeta?.relationship_label} · Authorised Read-Only Caregiver View
            </p>
          </div>
        </div>

        {patientMeta?.can_view_reports && (
          <div className="flex gap-2">
            <Button
              variant="navy"
              size="sm"
              icon={FileDown}
              onClick={() => analyticsApi.downloadPdf('weekly', patientId)}
            >
              Weekly PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={FileDown}
              onClick={() => analyticsApi.downloadPdf('monthly', patientId)}
            >
              Monthly PDF
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Weekly Adherence"
          value={adherence?.weekly?.adherence_percentage !== null ? `${adherence?.weekly?.adherence_percentage}%` : '—'}
          description={`${adherence?.weekly?.taken_doses || 0} taken · ${adherence?.weekly?.missed_doses || 0} missed`}
          tone="teal"
        />
        <StatCard
          title="Monthly Adherence"
          value={adherence?.monthly?.adherence_percentage !== null ? `${adherence?.monthly?.adherence_percentage}%` : '—'}
          description={`${adherence?.monthly?.eligible_doses || 0} eligible doses`}
          tone="navy"
        />
        <StatCard
          title="Missed-Dose Risk"
          value={`${risk?.risk_score ?? 0}/100`}
          description={`${risk?.risk_category || 'Low'} prototype risk category`}
          icon={Brain}
          tone={
            risk?.risk_category === 'High'
              ? 'danger'
              : risk?.risk_category === 'Moderate'
              ? 'warning'
              : 'success'
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader title="14-Day Adherence Trend" subtitle="Patient's daily adherence history" />
          <div className="h-64 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={adherence?.daily_trend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} stroke="var(--color-muted)" />
                <YAxis domain={[0, 100]} fontSize={11} stroke="var(--color-muted)" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="adherence_percentage"
                  stroke="#0D9488"
                  fill="#E8F7F3"
                  strokeWidth={2.5}
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5 mt-ai-panel space-y-3">
          <CardHeader icon={Brain} title="AI Adherence Explanation" />
          <p className="body-text text-sm">{risk?.explanation}</p>
          <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-mint)]/60 border border-[var(--color-mint-border)] text-xs text-[var(--color-primary-dark)]">
            <strong>Support Action:</strong> {risk?.suggested_action}
          </div>
          <p className="meta-label">{risk?.disclaimer}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader icon={Pill} title="Active Medications & Stock" />
          <div className="space-y-2.5">
            {meds.map((m) => (
              <div
                key={m.id}
                className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] flex items-center justify-between text-xs gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[var(--color-navy)]">
                    {m.name} {m.strength || ''}
                  </div>
                  <div className="meta-label">{m.dosage_instructions}</div>
                </div>
                <Badge tone={m.is_low_stock ? 'skipped' : 'taken'} showIcon={false}>
                  {m.current_stock} left
                </Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader icon={History} title="Recent Dose History" />
          <div className="space-y-2">
            {history.map((h) => (
              <div
                key={h.id}
                className="p-3 rounded-[var(--radius-md)] border border-[var(--color-border)] flex items-center justify-between text-xs gap-2"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--color-navy)]">{h.medication_name}</span>
                  <span className="meta-label ml-2 tabular-nums">
                    {h.local_date} · {h.time_slot}
                  </span>
                </div>
                <Badge tone={h.status.toLowerCase()} showIcon={false}>
                  {h.status}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
