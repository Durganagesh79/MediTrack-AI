import React, { useEffect, useState } from 'react';
import { Activity, Database, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { adminApi } from '../services/api';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmModal,
  DashboardSkeleton,
  StatCard,
  useToast,
} from '../components/ui';

export default function AdminDashboard() {
  const { showToast } = useToast();
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteDrugTarget, setDeleteDrugTarget] = useState(null);
  const [newDrug, setNewDrug] = useState({
    drug_name: '',
    generic_name: '',
    active_ingredients: '',
    drug_class: '',
    warnings: '',
    source_name: 'DailyMed / FDA Prescribing Information',
  });

  const loadAll = async () => {
    try {
      const [sRes, uRes, cRes, lRes] = await Promise.all([
        adminApi.stats(),
        adminApi.users(),
        adminApi.safetyCatalog(),
        adminApi.logs(),
      ]);
      setStats(sRes.data);
      setUsers(uRes.data.users || []);
      setCatalog(cRes.data.entries || []);
      setLogs(lRes.data.logs || []);
    } catch {
      showToast('Failed to load admin console.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleUser = async (u) => {
    await adminApi.updateUserStatus(u.id, !u.is_active);
    showToast(`${u.email} ${!u.is_active ? 'activated' : 'disabled'}.`, 'info');
    await loadAll();
  };

  const addSafetyEntry = async (e) => {
    e.preventDefault();
    try {
      await adminApi.addSafetyEntry({
        ...newDrug,
        active_ingredients: newDrug.active_ingredients
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        interactions: [],
      });
      showToast(`Added ${newDrug.drug_name} to verified safety catalog.`);
      setNewDrug({
        drug_name: '',
        generic_name: '',
        active_ingredients: '',
        drug_class: '',
        warnings: '',
        source_name: 'DailyMed / FDA Prescribing Information',
      });
      await loadAll();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not add safety entry.', 'error');
    }
  };

  const confirmDeleteDrug = async () => {
    if (!deleteDrugTarget) return;
    await adminApi.deleteSafetyEntry(deleteDrugTarget.id);
    showToast(`Removed ${deleteDrugTarget.drug_name} from catalog.`, 'info');
    setDeleteDrugTarget(null);
    await loadAll();
  };

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="mt-page-stack">
      <div>
        <h1 className="page-title">Administrator Operations Console</h1>
        <p className="page-subtitle">
          Platform telemetry, user access governance, verified drug catalog, and system health.
        </p>
      </div>

      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="Total Users"
            value={stats.users.total}
            description={`${stats.users.patients} Patients · ${stats.users.caregivers} Caregivers`}
            icon={Users}
            tone="navy"
          />
          <StatCard
            title="Tracked Dose Logs"
            value={stats.clinical_activity.dose_logs}
            description={`${stats.clinical_activity.medications} active & historical medications`}
            icon={Activity}
            tone="teal"
          />
          <StatCard
            title="Active Escalations"
            value={stats.clinical_activity.active_alerts}
            description={`${stats.clinical_activity.prescriptions} OCR prescriptions processed`}
            icon={ShieldCheck}
            tone={stats.clinical_activity.active_alerts > 0 ? 'warning' : 'success'}
          />
          <StatCard
            title="Database & Services"
            value={stats.system_health.database_connected ? 'Healthy' : 'Degraded'}
            description={`${stats.system_health.database_backend} · Gemini: ${
              stats.system_health.gemini_configured ? 'On' : 'Local Fallback'
            }`}
            icon={Database}
            tone={stats.system_health.database_connected ? 'success' : 'danger'}
          />
        </div>
      )}

      <Card>
        <CardHeader icon={Users} title="User Accounts" subtitle="Activate or deactivate registered accounts" />
        <div className="mt-table-wrap">
          <table className="mt-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Classification</th>
                <th className="text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="font-bold text-[var(--color-navy)]">{u.full_name}</td>
                  <td className="text-[var(--color-text-secondary)]">{u.email}</td>
                  <td className="capitalize">{u.role}</td>
                  <td>
                    <Badge tone={u.is_demo ? 'moderate' : 'info'} showIcon={false}>
                      {u.is_demo ? 'Synthetic Demo' : 'Registered'}
                    </Badge>
                  </td>
                  <td className="text-right">
                    {u.role !== 'admin' ? (
                      <Button
                        size="sm"
                        variant={u.is_active ? 'secondary' : 'danger'}
                        onClick={() => toggleUser(u)}
                      >
                        {u.is_active ? 'Active (Disable)' : 'Disabled (Enable)'}
                      </Button>
                    ) : (
                      <Badge tone="taken" showIcon={false}>
                        Admin
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="space-y-4">
        <CardHeader
          icon={ShieldCheck}
          title={`Verified Medication Safety Catalog (${catalog.length})`}
          subtitle="Approved pharmacological reference entries used by the Safety Checker"
        />

        <form
          onSubmit={addSafetyEntry}
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[var(--color-surface-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--color-border)]"
        >
          <input
            required
            value={newDrug.drug_name}
            onChange={(e) => setNewDrug({ ...newDrug, drug_name: e.target.value })}
            placeholder="Drug Name (e.g., Lisinopril)"
            className="mt-input"
          />
          <input
            required
            value={newDrug.generic_name}
            onChange={(e) => setNewDrug({ ...newDrug, generic_name: e.target.value })}
            placeholder="Generic Name"
            className="mt-input"
          />
          <input
            required
            value={newDrug.active_ingredients}
            onChange={(e) => setNewDrug({ ...newDrug, active_ingredients: e.target.value })}
            placeholder="Active Ingredients (comma-separated)"
            className="mt-input"
          />
          <input
            required
            value={newDrug.drug_class}
            onChange={(e) => setNewDrug({ ...newDrug, drug_class: e.target.value })}
            placeholder="Drug Class"
            className="mt-input"
          />
          <input
            required
            value={newDrug.warnings}
            onChange={(e) => setNewDrug({ ...newDrug, warnings: e.target.value })}
            placeholder="Verified Safety Guidance"
            className="mt-input sm:col-span-2"
          />
          <Button type="submit" size="sm" icon={Plus}>
            Add Verified Entry
          </Button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {catalog.map((c) => (
            <div
              key={c.id}
              className="p-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white text-xs flex justify-between gap-3"
            >
              <div>
                <div className="font-bold text-[var(--color-navy)]">
                  {c.drug_name} ({c.generic_name})
                </div>
                <div className="text-[var(--color-primary-dark)] font-semibold mt-0.5">{c.drug_class}</div>
                <p className="text-[var(--color-text-secondary)] mt-1.5 leading-relaxed">{c.warnings}</p>
              </div>
              <Button
                variant="icon"
                aria-label={`Remove ${c.drug_name}`}
                className="shrink-0 hover:text-[var(--color-danger)]"
                onClick={() => setDeleteDrugTarget(c)}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader icon={Activity} title="Recent System Activity" />
        <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
          {logs.map((l) => (
            <div
              key={l.id}
              className="p-3 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] flex justify-between gap-2"
            >
              <span>
                <strong className="text-[var(--color-navy)]">[{l.source}]</strong> {l.message}
              </span>
              <span className="meta-label shrink-0 tabular-nums">{l.created_at.slice(0, 19).replace('T', ' ')}</span>
            </div>
          ))}
        </div>
      </Card>

      <ConfirmModal
        open={Boolean(deleteDrugTarget)}
        onClose={() => setDeleteDrugTarget(null)}
        onConfirm={confirmDeleteDrug}
        title={`Delete ${deleteDrugTarget?.drug_name || 'Entry'}?`}
        message="Removing this verified catalog entry will stop safety checks from matching it until re-added."
        confirmLabel="Delete Entry"
      />
    </div>
  );
}
