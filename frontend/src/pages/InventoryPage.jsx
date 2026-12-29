import React, { useEffect, useState } from 'react';
import { AlertTriangle, History, Package, Plus, RefreshCw } from 'lucide-react';
import { medApi } from '../services/api';
import AddMedicationModal from '../components/AddMedicationModal';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DashboardSkeleton,
  EmptyState,
  Modal,
  StatCard,
  useToast,
} from '../components/ui';

export default function InventoryPage() {
  const { showToast } = useToast();
  const [meds, setMeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [refillMed, setRefillMed] = useState(null);
  const [refillAmount, setRefillAmount] = useState(30);
  const [refillNote, setRefillNote] = useState('');
  const [historyData, setHistoryData] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadMeds = async () => {
    try {
      const res = await medApi.list();
      setMeds(res.data.medications || []);
    } catch {
      showToast('Failed to load medication inventory.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeds();
  }, []);

  const handleRefill = async (e) => {
    e.preventDefault();
    if (!refillMed) return;
    setBusy(true);
    try {
      await medApi.refill(refillMed.id, {
        quantity_added: Number(refillAmount),
        notes: refillNote || undefined,
      });
      showToast(`Confirmed refill of +${refillAmount} units for ${refillMed.name}.`);
      setRefillMed(null);
      setRefillNote('');
      await loadMeds();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Refill update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openHistory = async (med) => {
    try {
      const res = await medApi.inventory(med.id);
      setHistoryData(res.data);
    } catch {
      showToast('Could not load refill history.', 'error');
    }
  };

  if (loading) return <DashboardSkeleton />;

  const lowStock = meds.filter((m) => m.is_low_stock);
  const totalUnits = meds.reduce((acc, m) => acc + (m.current_stock || 0), 0);

  return (
    <div className="mt-page-stack">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Medicine Inventory</h1>
          <p className="page-subtitle">
            Track remaining supply, run-out forecasts, and confirm pharmacy refills.
          </p>
        </div>
        <Button icon={Plus} onClick={() => setAddOpen(true)}>
          Add Medication
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Tracked Medicines"
          value={meds.length}
          description="Active and paused prescriptions"
          icon={Package}
          tone="navy"
        />
        <StatCard
          title="Total Units On Hand"
          value={totalUnits}
          description="Automatically decremented on Taken doses"
          icon={RefreshCw}
          tone="teal"
        />
        <StatCard
          title="Low-Stock Warnings"
          value={lowStock.length}
          description={lowStock.length > 0 ? 'Refill confirmation recommended' : 'All supplies above refill threshold'}
          icon={AlertTriangle}
          tone={lowStock.length > 0 ? 'warning' : 'success'}
        />
      </div>

      {lowStock.length > 0 && (
        <Card className="bg-[var(--color-warning-bg)] border-[var(--color-warning-border)]">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[var(--color-warning-bg)] border border-[var(--color-warning-border)] text-[var(--color-warning)] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-[18px] h-[18px]" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-[var(--color-warning-text)]">Refill Attention Required</h2>
              <p className="text-xs text-[var(--color-warning-text)]/90 mt-0.5">
                The following medications are at or below your configured refill threshold. Confirm refills only after obtaining new stock.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {lowStock.map((m) => (
                  <Button
                    key={m.id}
                    size="sm"
                    variant="secondary"
                    icon={RefreshCw}
                    onClick={() => {
                      setRefillMed(m);
                      setRefillAmount(30);
                    }}
                  >
                    Refill {m.name} ({m.current_stock} left)
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Current Medicine Stock" subtitle="Horizontal supply indicators & estimated run-out dates" />
        {meds.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No inventory tracked yet"
            description="Add a medication or confirm a scanned prescription to begin tracking stock levels."
            actionLabel="Add Medication"
            actionIcon={Plus}
            onAction={() => setAddOpen(true)}
          />
        ) : (
          <div className="mt-table-wrap">
            <table className="mt-table">
              <thead>
                <tr>
                  <th>Medication</th>
                  <th>Available Qty</th>
                  <th className="min-w-[160px]">Supply Level</th>
                  <th>Est. Days Left</th>
                  <th>Threshold</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {meds.map((m) => {
                  const pct =
                    m.initial_stock > 0 ? Math.min(100, Math.round((m.current_stock / m.initial_stock) * 100)) : 0;
                  return (
                    <tr key={m.id}>
                      <td>
                        <div className="font-bold text-[var(--color-navy)]">{m.name}</div>
                        <div className="meta-label">{m.strength || m.form}</div>
                      </td>
                      <td className="font-semibold tabular-nums">
                        {m.current_stock} / {m.initial_stock}
                      </td>
                      <td>
                        <div className="w-full h-2 rounded-full bg-[var(--color-surface-muted)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              m.is_low_stock ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-primary)]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="tabular-nums">
                        {m.estimated_days_remaining !== null ? (
                          <div>
                            <span className="font-semibold">{m.estimated_days_remaining}d</span>
                            <span className="block text-[11px] text-[var(--color-muted)]">{m.estimated_runout_date}</span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="text-[var(--color-muted)] tabular-nums">{m.refill_threshold}</td>
                      <td>
                        <Badge tone={m.is_low_stock ? 'skipped' : 'taken'}>
                          {m.is_low_stock ? 'Low Stock' : 'Healthy'}
                        </Badge>
                      </td>
                      <td className="text-right space-x-1.5 whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={RefreshCw}
                          onClick={() => {
                            setRefillMed(m);
                            setRefillAmount(30);
                          }}
                        >
                          Refill
                        </Button>
                        <Button size="sm" variant="tertiary" icon={History} onClick={() => openHistory(m)}>
                          Log
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <AddMedicationModal open={addOpen} onClose={() => setAddOpen(false)} onSaved={loadMeds} />

      <Modal
        open={Boolean(refillMed)}
        onClose={() => setRefillMed(null)}
        title={`Confirm Refill: ${refillMed?.name || ''}`}
        subtitle={`Current stock: ${refillMed?.current_stock ?? 0} units`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRefill} className="space-y-4">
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
          <div>
            <label className="block label-caption mb-1">Pharmacy / Batch Note (Optional)</label>
            <input
              value={refillNote}
              onChange={(e) => setRefillNote(e.target.value)}
              className="mt-input"
              placeholder="e.g., 30-day pharmacy refill"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRefillMed(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Confirm Refill
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(historyData)}
        onClose={() => setHistoryData(null)}
        title={`Stock Ledger: ${historyData?.medication?.name || ''}`}
        subtitle="Audit log of taken deductions and confirmed refills"
      >
        <div className="space-y-2.5">
          {(historyData?.history || []).length === 0 ? (
            <p className="meta-label">No inventory transactions recorded yet.</p>
          ) : (
            historyData.history.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-semibold text-[var(--color-navy)] capitalize">
                    {r.change_type.replace('_', ' ')}
                  </div>
                  <div className="meta-label">{r.notes || r.created_at.slice(0, 16).replace('T', ' ')}</div>
                </div>
                <div className="text-right tabular-nums">
                  <span
                    className={`font-bold ${
                      r.quantity_delta >= 0 ? 'text-[var(--color-success)]' : 'text-[var(--color-navy)]'
                    }`}
                  >
                    {r.quantity_delta >= 0 ? `+${r.quantity_delta}` : r.quantity_delta}
                  </span>
                  <div className="text-[10px] text-[var(--color-muted)]">After: {r.stock_after}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
