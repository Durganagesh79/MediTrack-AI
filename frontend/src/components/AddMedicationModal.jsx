import React, { useState } from 'react';
import { medApi, scheduleApi } from '../services/api';
import { Button, Modal, useToast } from './ui';

export default function AddMedicationModal({ open, onClose, onSaved }) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({
    name: '',
    generic_name: '',
    strength: '',
    form: 'tablet',
    dosage_instructions: '',
    units_per_dose: 1,
    current_stock: 30,
    refill_threshold: 5,
    scheduled_times: '08:30',
    frequency_type: 'daily',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const medRes = await medApi.create({
        name: form.name,
        generic_name: form.generic_name || undefined,
        strength: form.strength || undefined,
        form: form.form,
        dosage_instructions: form.dosage_instructions,
        units_per_dose: Number(form.units_per_dose) || 1,
        current_stock: Number(form.current_stock) || 0,
        refill_threshold: Number(form.refill_threshold) || 5,
      });

      const times = form.scheduled_times
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (times.length > 0) {
        await scheduleApi.create({
          medication_id: medRes.data.id,
          frequency_type: form.frequency_type,
          scheduled_times: times,
          start_date: form.start_date,
          end_date: form.end_date || undefined,
        });
      }

      showToast(`${form.name} added to your medication schedule.`);
      setForm({
        name: '',
        generic_name: '',
        strength: '',
        form: 'tablet',
        dosage_instructions: '',
        units_per_dose: 1,
        current_stock: 30,
        refill_threshold: 5,
        scheduled_times: '08:30',
        frequency_type: 'daily',
        start_date: new Date().toISOString().slice(0, 10),
        end_date: '',
      });
      onSaved?.();
      onClose?.();
    } catch (error) {
      setErr(error.response?.data?.detail || 'Could not save medication.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Medication & Schedule"
      subtitle="Enter prescribed medication details and daily reminder times"
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {err && (
          <div className="p-3 rounded-[var(--radius-md)] bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-xs font-medium text-[var(--color-danger)]">
            {err}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block label-caption mb-1">Medicine Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-input"
              placeholder="e.g., Metformin"
            />
          </div>
          <div>
            <label className="block label-caption mb-1">Strength</label>
            <input
              value={form.strength}
              onChange={(e) => setForm({ ...form, strength: e.target.value })}
              className="mt-input"
              placeholder="e.g., 500 mg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block label-caption mb-1">Generic Name (Optional)</label>
            <input
              value={form.generic_name}
              onChange={(e) => setForm({ ...form, generic_name: e.target.value })}
              className="mt-input"
              placeholder="e.g., Metformin Hydrochloride"
            />
          </div>
          <div>
            <label className="block label-caption mb-1">Form</label>
            <select
              value={form.form}
              onChange={(e) => setForm({ ...form, form: e.target.value })}
              className="mt-input"
            >
              <option value="tablet">Tablet</option>
              <option value="capsule">Capsule</option>
              <option value="syrup">Syrup</option>
              <option value="injection">Injection</option>
              <option value="inhaler">Inhaler</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block label-caption mb-1">Prescribed Dosage Instructions *</label>
          <input
            required
            value={form.dosage_instructions}
            onChange={(e) => setForm({ ...form, dosage_instructions: e.target.value })}
            className="mt-input"
            placeholder="e.g., Take 1 tablet after breakfast"
          />
        </div>

        <div className="p-4 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] space-y-3">
          <div className="text-xs font-bold text-[var(--color-navy)]">Schedule & Inventory</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block label-caption mb-1">Initial Stock</label>
              <input
                type="number"
                min="0"
                required
                value={form.current_stock}
                onChange={(e) => setForm({ ...form, current_stock: e.target.value })}
                className="mt-input"
              />
            </div>
            <div>
              <label className="block label-caption mb-1">Refill Alert At</label>
              <input
                type="number"
                min="0"
                required
                value={form.refill_threshold}
                onChange={(e) => setForm({ ...form, refill_threshold: e.target.value })}
                className="mt-input"
              />
            </div>
            <div>
              <label className="block label-caption mb-1">Units Per Dose</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={form.units_per_dose}
                onChange={(e) => setForm({ ...form, units_per_dose: e.target.value })}
                className="mt-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block label-caption mb-1">Frequency</label>
              <select
                value={form.frequency_type}
                onChange={(e) => setForm({ ...form, frequency_type: e.target.value })}
                className="mt-input"
              >
                <option value="daily">Once Daily</option>
                <option value="twice_daily">Twice Daily</option>
                <option value="thrice_daily">Thrice Daily</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="block label-caption mb-1">Reminder Times (24h HH:MM)</label>
              <input
                value={form.scheduled_times}
                onChange={(e) => setForm({ ...form, scheduled_times: e.target.value })}
                className="mt-input"
                placeholder="08:30, 20:30"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block label-caption mb-1">Start Date</label>
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="mt-input"
              />
            </div>
            <div>
              <label className="block label-caption mb-1">End Date (Optional)</label>
              <input
                type="date"
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="mt-input"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Save Medication
          </Button>
        </div>
      </form>
    </Modal>
  );
}
