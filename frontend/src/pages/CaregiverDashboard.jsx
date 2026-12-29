import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  FileDown,
  HeartPulse,
  PackageOpen,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { analyticsApi, caregiverApi } from '../services/api';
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

export default function CaregiverDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [patients, setPatients] = useState([]);
  const [links, setLinks] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    try {
      const [pRes, lRes, aRes] = await Promise.all([
        caregiverApi.patients(),
        caregiverApi.links(),
        caregiverApi.alerts(),
      ]);
      setPatients(pRes.data.patients || []);
      setLinks(lRes.data.links || []);
      setAlerts(aRes.data.alerts || []);
    } catch {
      showToast('Failed to load caregiver workspace.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleRespond = async (linkId, action) => {
    await caregiverApi.respond(linkId, action);
    showToast(action === 'accept' ? 'Consent accepted. Patient summary unlocked.' : 'Invitation declined.', 'info');
    await loadAll();
  };

  const handleAck = async (alertId) => {
    await caregiverApi.acknowledgeAlert(alertId);
    showToast('Alert acknowledged.');
    await loadAll();
  };

  if (loading) return <DashboardSkeleton />;

  const pendingInvites = links.filter((l) => l.status === 'pending');
  const activeAlerts = alerts.filter((a) => a.status === 'active');
  const totalLowStock = patients.reduce((acc, p) => acc + (p.low_stock_meds?.length || 0), 0);

  return (
    <div className="mt-page-stack">
      <div>
        <h1 className="page-title">Caregiver Monitoring Hub</h1>
        <p className="page-subtitle">
          Signed in as {user?.full_name} · Viewing only explicitly patient-authorised adherence records.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="Connected Patients" value={patients.length} description="Consent-authorised links" icon={Users} tone="navy" />
        <StatCard
          title="Pending Alerts"
          value={activeAlerts.length}
          description="Unacknowledged missed-dose or stock alerts"
          icon={BellRing}
          tone={activeAlerts.length > 0 ? 'danger' : 'success'}
        />
        <StatCard
          title="Low-Stock Warnings"
          value={totalLowStock}
          description="Medications needing patient refill"
          icon={PackageOpen}
          tone={totalLowStock > 0 ? 'warning' : 'teal'}
        />
        <StatCard
          title="Pending Invitations"
          value={pendingInvites.length}
          description="Awaiting your consent response"
          icon={UserCheck}
          tone="info"
        />
      </div>

      {pendingInvites.length > 0 && (
        <Card className="bg-[var(--color-mint)] border-[var(--color-mint-border)] space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm text-[var(--color-primary-dark)]">
            <UserCheck className="w-4 h-4" /> Pending Patient Connection Requests ({pendingInvites.length})
          </div>
          {pendingInvites.map((inv) => (
            <div
              key={inv.id}
              className="bg-white rounded-[var(--radius-md)] p-4 border border-[var(--color-mint-border)] flex items-center justify-between flex-wrap gap-3"
            >
              <div>
                <div className="font-bold text-sm text-[var(--color-navy)]">{inv.patient_name}</div>
                <div className="meta-label">
                  {inv.patient_email} · {inv.relationship_label}
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => handleRespond(inv.id, 'accept')}>
                  Accept Consent
                </Button>
                <Button size="sm" variant="secondary" onClick={() => handleRespond(inv.id, 'reject')}>
                  Decline
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Card>
        <CardHeader
          icon={HeartPulse}
          title="Authorised Patients"
          subtitle="Click View Details for full charts and medication history"
        />
        {patients.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No authorised patients yet"
            description="Once a patient invites you and you accept consent, their adherence summary will appear here."
          />
        ) : (
          <div className="mt-table-wrap">
            <table className="mt-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Weekly Adherence</th>
                  <th>7d Taken / Missed</th>
                  <th>Risk Estimate</th>
                  <th>Alert Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {patients.map((pt) => (
                  <tr key={pt.patient_id}>
                    <td>
                      <div className="font-bold text-[var(--color-navy)]">{pt.full_name}</div>
                      <div className="meta-label">
                        {pt.relationship_label} · {pt.active_medication_count} active meds
                      </div>
                    </td>
                    <td className="font-extrabold text-base text-[var(--color-navy)] tabular-nums">
                      {pt.weekly_adherence !== null ? `${pt.weekly_adherence}%` : '—'}
                    </td>
                    <td className="tabular-nums">
                      {pt.taken_doses} taken / {pt.missed_doses} missed
                    </td>
                    <td>
                      <Badge tone={(pt.risk_category || 'Low').toLowerCase()}>
                        {pt.risk_category} ({pt.risk_score}/100)
                      </Badge>
                    </td>
                    <td>
                      <div className="flex flex-col gap-1 items-start">
                        {pt.active_alerts_count > 0 ? (
                          <Badge tone="missed">{pt.active_alerts_count} Active Alert(s)</Badge>
                        ) : (
                          <Badge tone="taken">All Clear</Badge>
                        )}
                        {pt.low_stock_meds?.length > 0 && (
                          <span className="text-[11px] font-semibold text-[var(--color-warning)]">
                            Low stock: {pt.low_stock_meds.join(', ')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="text-right whitespace-nowrap space-x-1.5">
                      <Button
                        size="sm"
                        variant="primary"
                        icon={ArrowRight}
                        onClick={() => navigate(`/caregiver/patient/${pt.patient_id}`)}
                      >
                        View Details
                      </Button>
                      {pt.can_view_reports && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={FileDown}
                          onClick={() => analyticsApi.downloadPdf('weekly', pt.patient_id)}
                        >
                          PDF
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          icon={BellRing}
          title="Escalation & Stock Alerts"
          subtitle="Acknowledge alerts once you have checked in with the patient"
        />
        {alerts.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="You're all caught up."
            description="No missed-dose escalation or low-stock alerts have been triggered."
          />
        ) : (
          <div className="space-y-3">
            {alerts.map((al) => (
              <div
                key={al.id}
                className={`p-4 rounded-[var(--radius-md)] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  al.status === 'active'
                    ? 'bg-[var(--color-danger-bg)]/70 border-[var(--color-danger-border)]'
                    : 'bg-[var(--color-surface-subtle)] border-[var(--color-border)]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      al.status === 'active' ? 'text-[var(--color-danger)]' : 'text-[var(--color-muted)]'
                    }`}
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-[var(--color-navy)]">{al.title}</span>
                      <Badge tone={al.status === 'active' ? 'missed' : 'taken'} showIcon={false}>
                        {al.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--color-text-secondary)] mt-1">{al.message}</p>
                    <div className="meta-label mt-1 tabular-nums">{al.created_at.slice(0, 16).replace('T', ' ')}</div>
                  </div>
                </div>
                {al.status === 'active' && (
                  <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => handleAck(al.id)}>
                    Acknowledge Alert
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
