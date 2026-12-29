import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Shield, UserPlus, XCircle } from 'lucide-react';
import { caregiverApi } from '../services/api';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmModal,
  DashboardSkeleton,
  EmptyState,
  Modal,
  useToast,
} from '../components/ui';

export default function CaregiverManagePage() {
  const { showToast } = useToast();
  const [links, setLinks] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState(null);

  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('Daughter');
  const [delayMins, setDelayMins] = useState(120);
  const [canViewReports, setCanViewReports] = useState(true);
  const [receiveMissed, setReceiveMissed] = useState(true);
  const [receiveStock, setReceiveStock] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    try {
      const [lRes, aRes] = await Promise.all([caregiverApi.links(), caregiverApi.alerts()]);
      setLinks(lRes.data.links || []);
      setAlerts(aRes.data.alerts || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleInvite = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await caregiverApi.invite({
        caregiver_email: email,
        relationship_label: relationship,
        escalation_delay_minutes: Number(delayMins),
        can_view_reports: canViewReports,
        receive_missed_alerts: receiveMissed,
        receive_stock_alerts: receiveStock,
      });
      showToast(`Invitation sent to ${email}. Access begins only after they accept.`);
      setEmail('');
      setInviteOpen(false);
      await loadAll();
    } catch (error) {
      showToast(error.response?.data?.detail || 'Failed to send invitation.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    await caregiverApi.updatePrefs(revokeTarget.id, { status: 'revoked' });
    showToast('Caregiver access revoked.', 'info');
    setRevokeTarget(null);
    await loadAll();
  };

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="mt-page-stack">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Family & Caregivers</h1>
          <p className="page-subtitle">
            Consent-based caregiver sharing and configurable missed-dose escalation thresholds.
          </p>
        </div>
        <Button icon={UserPlus} onClick={() => setInviteOpen(true)}>
          Add Caregiver
        </Button>
      </div>

      <Card>
        <CardHeader
          icon={Shield}
          title="Authorised Caregivers & Invitations"
          subtitle="Revoke consent anytime with immediate effect"
        />
        {links.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No caregivers connected yet"
            description="Invite a family member or trusted caregiver so they receive missed-dose or low-stock alerts."
            actionLabel="Invite Caregiver"
            actionIcon={UserPlus}
            onAction={() => setInviteOpen(true)}
          />
        ) : (
          <div className="space-y-3">
            {links.map((lk) => (
              <div
                key={lk.id}
                className="p-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-[var(--color-navy)]">
                      {lk.caregiver_name || lk.caregiver_email}
                    </span>
                    <span className="meta-label">({lk.relationship_label})</span>
                    <Badge
                      tone={lk.status === 'accepted' ? 'taken' : lk.status === 'revoked' ? 'missed' : 'pending'}
                      showIcon={false}
                    >
                      {lk.status}
                    </Badge>
                  </div>
                  <div className="meta-label mt-1 tabular-nums">
                    Escalation after {lk.escalation_delay_minutes}m · Reports: {lk.can_view_reports ? 'Allowed' : 'Hidden'} · Missed Alerts:{' '}
                    {lk.receive_missed_alerts ? 'On' : 'Off'}
                  </div>
                </div>
                {lk.status !== 'revoked' && (
                  <Button size="sm" variant="danger" icon={XCircle} onClick={() => setRevokeTarget(lk)}>
                    Revoke Access
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader icon={BellRing} title="Escalation & Stock Alert History" />
        {alerts.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="You're all caught up." description="No escalation alerts have been triggered." />
        ) : (
          <div className="space-y-2.5">
            {alerts.map((al) => (
              <div
                key={al.id}
                className="p-3.5 rounded-[var(--radius-md)] border border-[var(--color-border)] text-xs flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-[var(--color-navy)]">{al.title}</div>
                  <div className="meta-label mt-0.5">{al.message}</div>
                </div>
                <Badge tone={al.status === 'active' ? 'missed' : 'taken'} showIcon={false}>
                  {al.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Authorised Caregiver"
        subtitle="MediTrack AI is an adherence-support tool, not an emergency service."
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div>
            <label className="block label-caption mb-1">Caregiver Email *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-input"
              placeholder="caregiver@example.com"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block label-caption mb-1">Relationship</label>
              <input value={relationship} onChange={(e) => setRelationship(e.target.value)} className="mt-input" />
            </div>
            <div>
              <label className="block label-caption mb-1">Escalation Delay (Min)</label>
              <input
                type="number"
                min="15"
                max="720"
                value={delayMins}
                onChange={(e) => setDelayMins(e.target.value)}
                className="mt-input"
              />
            </div>
          </div>

          <div className="space-y-2 p-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] text-xs text-[var(--color-text)]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={canViewReports} onChange={(e) => setCanViewReports(e.target.checked)} />
              Allow viewing adherence summaries & PDF reports
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={receiveMissed} onChange={(e) => setReceiveMissed(e.target.checked)} />
              Send missed-dose escalation alerts
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={receiveStock} onChange={(e) => setReceiveStock(e.target.checked)} />
              Send low-stock refill alerts
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Send Invitation
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={confirmRevoke}
        title="Revoke Caregiver Access?"
        message={`Revoking ${revokeTarget?.caregiver_name || revokeTarget?.caregiver_email} immediately terminates their access to your adherence records and alerts.`}
        confirmLabel="Revoke Access"
      />
    </div>
  );
}
