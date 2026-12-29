import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  PauseCircle,
  Pill,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { analyticsApi, medApi } from '../services/api';
import AddMedicationModal from '../components/AddMedicationModal';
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

export default function MedicationsPage() {
  const { showToast } = useToast();
  const [meds, setMeds] = useState([]);
  const [safety, setSafety] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editingMed, setEditingMed] = useState(null);
  const [refillMed, setRefillMed] = useState(null);
  const [refillAmount, setRefillAmount] = useState(30);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [pauseTarget, setPauseTarget] = useState(null);

  const loadData = async () => {
    try {
      const [mRes, sRes] = await Promise.all([medApi.list(), analyticsApi.safety()]);
      setMeds(mRes.data.medications || []);
      setSafety(sRes.data);
    } catch {
      showToast('Failed to load medications.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editingMed) return;
    try {
      await medApi.update(editingMed.id, {
        name: editingMed.name,
        strength: editingMed.strength,
        dosage_instructions: editingMed.dosage_instructions,
        refill_threshold: Number(editingMed.refill_threshold),
      });
      showToast(`Updated ${editingMed.name}.`);
      setEditingMed(null);
      await loadData();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Update failed.', 'error');
    }
  };

  const handleToggleStatus = async (med) => {
    if (med.status === 'active') {
      setPauseTarget(med);
      return;
    }
    await medApi.update(med.id, { status: 'active' });
    showToast(`Resumed ${med.name}.`);
    await loadData();
  };

  const confirmPause = async () => {
    if (!pauseTarget) return;
    await medApi.update(pauseTarget.id, { status: 'paused' });
    showToast(`Paused ${pauseTarget.name}.`, 'info');
    setPauseTarget(null);
    await loadData();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await medApi.remove(deleteTarget.id);
    showToast(`Deleted ${deleteTarget.name}.`, 'info');
    setDeleteTarget(null);
    await loadData();
  };

  const handleRefillSubmit = async (e) => {
    e.preventDefault();
    if (!refillMed) return;
    await medApi.refill(refillMed.id, { quantity_added: Number(refillAmount) });
    showToast(`Refill confirmed for ${refillMed.name}.`);
    setRefillMed(null);
    await loadData();
  };

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="mt-page-stack">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">My Medications & Safety</h1>
          <p className="page-subtitle">
            Manage active prescriptions, stock levels, and verified safety interaction checks.
          </p>
        </div>
        <Button icon={Plus} onClick={() => setShowAdd(true)}>
          Add Medication
        </Button>
      </div>

      {meds.length === 0 ? (
        <Card>
          <EmptyState
            icon={Pill}
            title="Your medication schedule is waiting."
            description="No medicines have been added yet. Add a medication manually or upload a prescription for OCR extraction."
            actionLabel="Add Medication"
            actionIcon={Plus}
            onAction={() => setShowAdd(true)}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {meds.map((med) => {
            const pct =
              med.initial_stock > 0 ? Math.min(100, Math.round((med.current_stock / med.initial_stock) * 100)) : 0;
            return (
              <Card key={med.id} interactive className="flex flex-col justify-between gap-4" padding="p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-[var(--radius-md)] bg-[var(--color-mint)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
                        <Pill className="w-[18px] h-[18px]" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-base text-[var(--color-navy)] truncate">{med.name}</h3>
                        <div className="meta-label">{med.strength || med.form}</div>
                      </div>
                    </div>
                    <Badge tone={med.status === 'active' ? 'taken' : 'skipped'} showIcon={false}>
                      {med.status}
                    </Badge>
                  </div>

                  <p className="mt-3 text-xs text-[var(--color-text-secondary)] leading-relaxed">
                    {med.dosage_instructions}
                  </p>

                  <div className="mt-4 p-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--color-navy)] tabular-nums">
                        Stock: {med.current_stock} / {med.initial_stock}
                      </span>
                      {med.is_low_stock && (
                        <span className="text-[var(--color-warning)] font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> Low Stock
                        </span>
                      )}
                    </div>
                    <div className="w-full h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          med.is_low_stock ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-primary)]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="meta-label tabular-nums">
                      {med.estimated_days_remaining !== null
                        ? `Est. ${med.estimated_days_remaining} day(s) left (until ${med.estimated_runout_date})`
                        : 'No active schedule calculating consumption'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--color-surface-muted)] gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={RefreshCw}
                    onClick={() => {
                      setRefillMed(med);
                      setRefillAmount(30);
                    }}
                  >
                    Confirm Refill
                  </Button>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="icon"
                      title="Edit medication"
                      aria-label="Edit medication"
                      onClick={() => setEditingMed({ ...med })}
                    >
                      <Edit3 className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="icon"
                      title={med.status === 'active' ? 'Pause' : 'Resume'}
                      aria-label={med.status === 'active' ? 'Pause' : 'Resume'}
                      onClick={() => handleToggleStatus(med)}
                    >
                      {med.status === 'active' ? <PauseCircle className="w-4 h-4" /> : <PlayCircle className="w-4 h-4" />}
                    </Button>
                    <Button
                      variant="icon"
                      title="Delete medication"
                      aria-label="Delete medication"
                      className="hover:text-[var(--color-danger)] hover:border-[var(--color-danger-border)]"
                      onClick={() => setDeleteTarget(med)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {safety && (
        <Card className="space-y-4">
          <CardHeader
            icon={ShieldAlert}
            title="Verified Medication Safety & Interaction Checker"
            subtitle="Cross-checked against FDA/DailyMed-referenced safety catalog"
            action={
              <Badge tone={safety.status === 'completed' ? 'taken' : 'moderate'}>
                {safety.verified_medication_count}/{safety.checked_medication_count} catalog-verified
              </Badge>
            }
          />

          {safety.limitation_note && (
            <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-warning-bg)] border border-[var(--color-warning-border)] text-xs text-[var(--color-warning-text)]">
              <strong>Coverage Limitation:</strong> {safety.limitation_note}
            </div>
          )}

          {safety.duplicate_ingredient_warnings?.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--color-danger)] uppercase tracking-wider">
                Duplicate Active Ingredient Warnings
              </div>
              {safety.duplicate_ingredient_warnings.map((d, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-xs text-[var(--color-danger-text)]"
                >
                  <strong>{d.active_ingredient}:</strong> {d.description}
                </div>
              ))}
            </div>
          )}

          {safety.interaction_warnings?.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--color-warning)] uppercase tracking-wider">
                Verified Drug-Drug Interaction Notices
              </div>
              {safety.interaction_warnings.map((w, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-warning-bg)] border border-[var(--color-warning-border)] text-xs text-[var(--color-text)]"
                >
                  <div className="font-bold text-[var(--color-warning-text)]">
                    {w.medication_a} + {w.medication_b} (Severity: {w.severity})
                  </div>
                  <p className="mt-1">{w.description}</p>
                  <div className="meta-label mt-1">Source: {w.source_name}</div>
                </div>
              ))}
            </div>
          )}

          {safety.missing_info_warnings?.length > 0 && (
            <div className="space-y-1.5">
              {safety.missing_info_warnings.map((m, i) => (
                <div
                  key={i}
                  className="p-3 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)]"
                >
                  <strong>{m.medication_name}:</strong> {m.warning}
                </div>
              ))}
            </div>
          )}

          {safety.medication_guidance_notes?.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {safety.medication_guidance_notes.map((n, i) => (
                <div
                  key={i}
                  className="p-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-subtle)] text-xs"
                >
                  <div className="font-bold text-[var(--color-navy)]">
                    {n.medication_name} ({n.generic_name})
                  </div>
                  <div className="text-[11px] text-[var(--color-primary-dark)] font-semibold mt-0.5">{n.drug_class}</div>
                  <p className="mt-2 text-[var(--color-text-secondary)] leading-relaxed">{n.warnings}</p>
                  <div className="mt-1.5 text-[10px] text-[var(--color-muted)]">Source: {n.source_name}</div>
                </div>
              ))}
            </div>
          )}

          <p className="meta-label pt-3 border-t border-[var(--color-border)]">{safety.disclaimer}</p>
        </Card>
      )}

      <AddMedicationModal open={showAdd} onClose={() => setShowAdd(false)} onSaved={loadData} />

      <Modal
        open={Boolean(editingMed)}
        onClose={() => setEditingMed(null)}
        title={`Edit ${editingMed?.name || 'Medication'}`}
        maxWidth="max-w-md"
      >
        {editingMed && (
          <form onSubmit={handleEditSave} className="space-y-4">
            <div>
              <label className="block label-caption mb-1">Medicine Name</label>
              <input
                required
                value={editingMed.name}
                onChange={(e) => setEditingMed({ ...editingMed, name: e.target.value })}
                className="mt-input"
              />
            </div>
            <div>
              <label className="block label-caption mb-1">Strength</label>
              <input
                value={editingMed.strength || ''}
                onChange={(e) => setEditingMed({ ...editingMed, strength: e.target.value })}
                className="mt-input"
              />
            </div>
            <div>
              <label className="block label-caption mb-1">Dosage Instructions</label>
              <input
                required
                value={editingMed.dosage_instructions}
                onChange={(e) => setEditingMed({ ...editingMed, dosage_instructions: e.target.value })}
                className="mt-input"
              />
            </div>
            <div>
              <label className="block label-caption mb-1">Refill Threshold</label>
              <input
                type="number"
                value={editingMed.refill_threshold}
                onChange={(e) => setEditingMed({ ...editingMed, refill_threshold: e.target.value })}
                className="mt-input"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setEditingMed(null)}>
                Cancel
              </Button>
              <Button type="submit">Update Medication</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(refillMed)}
        onClose={() => setRefillMed(null)}
        title={`Confirm Refill: ${refillMed?.name || ''}`}
        subtitle={`Current stock: ${refillMed?.current_stock ?? 0} units`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleRefillSubmit} className="space-y-4">
          <div>
            <label className="block label-caption mb-1">Units Added *</label>
            <input
              type="number"
              min="1"
              required
              value={refillAmount}
              onChange={(e) => setRefillAmount(e.target.value)}
              className="mt-input"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRefillMed(null)}>
              Cancel
            </Button>
            <Button type="submit">Confirm Refill</Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(pauseTarget)}
        onClose={() => setPauseTarget(null)}
        onConfirm={confirmPause}
        title={`Pause ${pauseTarget?.name || 'Medication'}?`}
        message="Pausing will deactivate associated schedules until you resume this medication."
        confirmLabel="Pause Medication"
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={`Delete ${deleteTarget?.name || 'Medication'}?`}
        message="This removes the medication and its schedules from your active regimen. This action cannot be undone."
        confirmLabel="Delete Medication"
      />
    </div>
  );
}
