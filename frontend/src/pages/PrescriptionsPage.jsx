import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  FileScan,
  Loader2,
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { prescriptionApi } from '../services/api';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DashboardSkeleton,
  EmptyState,
  useToast,
} from '../components/ui';

export default function PrescriptionsPage() {
  const { showToast } = useToast();
  const fileInputRef = useRef(null);

  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [doctorName, setDoctorName] = useState('');
  const [items, setItems] = useState([]);

  const loadHistory = async () => {
    try {
      const res = await prescriptionApi.list();
      setHistory(res.data.prescriptions || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const processFile = async (file) => {
    if (!file) return;
    setErrorMsg('');

    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setErrorMsg('Unsupported file format. Please upload JPG, JPEG, PNG, or PDF.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('File exceeds the 10 MB size limit.');
      return;
    }

    setUploading(true);
    try {
      const res = await prescriptionApi.upload(file);
      const data = res.data;
      setScanResult(data);
      setDoctorName(data.doctor_name || '');
      setItems(
        (data.extracted_items || []).map((it) => ({
          name: it.name || '',
          strength: it.strength || '',
          dosage_instructions: it.dosage_instructions || '',
          frequency: it.frequency || 'daily',
          duration_days: it.duration_days || 30,
          scheduled_times_str: (it.scheduled_times || ['08:30']).join(', '),
          initial_stock: 30,
          units_per_dose: 1,
          confidence: it.confidence,
        }))
      );
      showToast('OCR extraction complete. Review and confirm extracted medicines below.', 'info');
      await loadHistory();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'OCR processing failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processFile(file);
  };

  const addEmptyItem = () => {
    setItems((prev) => [
      ...prev,
      {
        name: '',
        strength: '',
        dosage_instructions: '',
        frequency: 'daily',
        duration_days: 30,
        scheduled_times_str: '08:30',
        initial_stock: 30,
        units_per_dose: 1,
      },
    ]);
  };

  const updateItem = (idx, field, val) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
  };

  const removeItem = (idx) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmSave = async () => {
    if (!scanResult) return;
    setErrorMsg('');
    if (items.length === 0) {
      setErrorMsg('Add at least one reviewed medicine before confirming.');
      return;
    }
    for (const it of items) {
      if (!it.name.trim() || !it.dosage_instructions.trim()) {
        setErrorMsg('Every confirmed medicine requires a name and dosage instructions (never auto-invented).');
        return;
      }
    }

    setConfirming(true);
    try {
      const payload = {
        doctor_name: doctorName || undefined,
        create_schedules: true,
        items: items.map((it) => ({
          name: it.name.trim(),
          strength: it.strength?.trim() || undefined,
          dosage_instructions: it.dosage_instructions.trim(),
          frequency: it.frequency,
          duration_days: Number(it.duration_days) || undefined,
          scheduled_times: it.scheduled_times_str
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          initial_stock: Number(it.initial_stock) || 30,
          units_per_dose: Number(it.units_per_dose) || 1,
        })),
      };
      const res = await prescriptionApi.confirm(scanResult.id, payload);
      showToast(
        `Confirmed ${res.data.created_medications.length} medication(s) and activated ${res.data.created_schedules.length} schedule(s).`
      );
      setScanResult(null);
      setItems([]);
      await loadHistory();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to confirm prescription.');
    } finally {
      setConfirming(false);
    }
  };

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="mt-page-stack">
      <div>
        <h1 className="page-title">Prescription Digitisation (OCR)</h1>
        <p className="page-subtitle">
          Upload a prescription for OCR extraction. Extracted entries always require your confirmation before activation.
        </p>
      </div>

      <Card>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-[var(--radius-lg)] border-2 border-dashed p-8 sm:p-10 text-center transition-all ${
            dragActive
              ? 'border-[var(--color-primary)] bg-[var(--color-mint)]'
              : 'border-[var(--color-border-strong)] bg-[var(--color-surface-subtle)] hover:border-[var(--color-primary)]'
          }`}
        >
          <div className="w-14 h-14 mx-auto rounded-[var(--radius-lg)] bg-[var(--color-mint)] text-[var(--color-primary)] flex items-center justify-center mb-4">
            {uploading ? <Loader2 className="w-6 h-6 animate-spin" /> : <UploadCloud className="w-6 h-6" />}
          </div>
          <h2 className="text-base font-bold text-[var(--color-navy)]">
            {uploading ? 'Processing document through OCR...' : 'Drag and drop your prescription here'}
          </h2>
          <p className="meta-label mt-1.5 max-w-md mx-auto">
            Supported formats: <strong>JPG, JPEG, PNG, PDF</strong> · Maximum file size: <strong>10 MB</strong> · Duplicate uploads are automatically detected.
          </p>

          <div className="mt-5 flex justify-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.pdf"
              disabled={uploading}
              onChange={(e) => processFile(e.target.files?.[0])}
              className="hidden"
            />
            <Button
              variant="primary"
              icon={FileScan}
              loading={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              Browse Files
            </Button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3.5 rounded-[var(--radius-md)] bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-[var(--color-danger)] text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </Card>

      {scanResult && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 animate-fade-up">
          <Card className="xl:col-span-4 bg-[var(--color-surface-subtle)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                1. Extracted OCR Output
              </span>
              <Badge tone={scanResult.ocr_confidence >= 70 ? 'taken' : 'moderate'} showIcon={false}>
                {scanResult.ocr_confidence}% confidence
              </Badge>
            </div>

            <div className="p-3.5 rounded-[var(--radius-md)] bg-white border border-[var(--color-border)] text-xs space-y-1.5">
              <div>
                <span className="text-[var(--color-muted)]">Document:</span>{' '}
                <strong className="text-[var(--color-navy)] break-all">{scanResult.file_name}</strong>
              </div>
              <div>
                <span className="text-[var(--color-muted)]">OCR Engine:</span>{' '}
                <span className="font-mono text-[var(--color-text)]">{scanResult.ocr_engine}</span>
              </div>
            </div>

            {scanResult.warnings?.length > 0 && (
              <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-warning-bg)] border border-[var(--color-warning-border)] text-xs text-[var(--color-warning)] space-y-1">
                {scanResult.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            <div>
              <div className="label-caption mb-1.5">Raw Extracted Text</div>
              <pre className="p-3.5 rounded-[var(--radius-md)] bg-white border border-[var(--color-border)] text-[11px] text-[var(--color-text-secondary)] whitespace-pre-wrap break-words font-mono max-h-64 overflow-y-auto overflow-x-auto">
                {scanResult.raw_extracted_text || 'No readable text extracted.'}
              </pre>
            </div>
          </Card>

          <Card className="xl:col-span-8 border-[var(--color-mint-border)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--color-border)]">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-primary-dark)]">
                  2. Patient Review & Confirmation
                </span>
                <h2 className="section-title mt-0.5">Verify & Edit Medicine Details</h2>
              </div>
              <Button variant="secondary" size="sm" icon={Plus} onClick={addEmptyItem}>
                Add Medicine Row
              </Button>
            </div>

            <div className="max-w-sm">
              <label className="block label-caption mb-1">Prescribing Doctor (Optional)</label>
              <input
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                className="mt-input"
                placeholder="Dr. Srinivas Rao"
              />
            </div>

            <div className="space-y-4">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-subtle)] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--color-navy)]">Medicine #{idx + 1}</span>
                    <button
                      onClick={() => removeItem(idx)}
                      className="text-xs font-semibold text-[var(--color-danger)] hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block label-caption mb-1">Medicine Name *</label>
                      <input
                        value={item.name}
                        onChange={(e) => updateItem(idx, 'name', e.target.value)}
                        className="mt-input"
                        placeholder="e.g., Metformin"
                      />
                    </div>
                    <div>
                      <label className="block label-caption mb-1">Strength</label>
                      <input
                        value={item.strength}
                        onChange={(e) => updateItem(idx, 'strength', e.target.value)}
                        className="mt-input"
                        placeholder="e.g., 500 mg"
                      />
                    </div>
                    <div>
                      <label className="block label-caption mb-1">Frequency</label>
                      <select
                        value={item.frequency}
                        onChange={(e) => updateItem(idx, 'frequency', e.target.value)}
                        className="mt-input"
                      >
                        <option value="daily">Once Daily</option>
                        <option value="twice_daily">Twice Daily</option>
                        <option value="thrice_daily">Thrice Daily</option>
                        <option value="custom">Custom</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block label-caption mb-1">Dosage Instructions *</label>
                      <input
                        value={item.dosage_instructions}
                        onChange={(e) => updateItem(idx, 'dosage_instructions', e.target.value)}
                        className="mt-input"
                        placeholder="Enter exact prescribed instructions"
                      />
                    </div>
                    <div>
                      <label className="block label-caption mb-1">Duration (Days)</label>
                      <input
                        type="number"
                        value={item.duration_days}
                        onChange={(e) => updateItem(idx, 'duration_days', e.target.value)}
                        className="mt-input"
                      />
                    </div>
                    <div>
                      <label className="block label-caption mb-1">Initial Stock</label>
                      <input
                        type="number"
                        value={item.initial_stock}
                        onChange={(e) => updateItem(idx, 'initial_stock', e.target.value)}
                        className="mt-input"
                      />
                    </div>
                  </div>

                  <div className="max-w-xs">
                    <label className="block label-caption mb-1">Reminder Times (HH:MM)</label>
                    <input
                      value={item.scheduled_times_str}
                      onChange={(e) => updateItem(idx, 'scheduled_times_str', e.target.value)}
                      className="mt-input"
                      placeholder="08:30, 20:30"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setScanResult(null);
                  setItems([]);
                }}
              >
                Cancel Review
              </Button>
              <Button variant="primary" icon={CheckCircle2} loading={confirming} onClick={handleConfirmSave}>
                Confirm & Create Schedules
              </Button>
            </div>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader icon={FileCheck2} title="Prescription History" subtitle="Uploaded documents and confirmation audit" />
        {history.length === 0 ? (
          <EmptyState
            icon={FileScan}
            title="Keep your prescriptions organised."
            description="Upload a photo or PDF of your prescription to digitize medicine schedules safely."
            actionLabel="Upload Prescription"
            actionIcon={UploadCloud}
            onAction={() => fileInputRef.current?.click()}
          />
        ) : (
          <div className="mt-table-wrap">
            <table className="mt-table">
              <thead>
                <tr>
                  <th>File Name</th>
                  <th>OCR Status</th>
                  <th>Confidence</th>
                  <th>Items Detected</th>
                  <th>Uploaded Date</th>
                </tr>
              </thead>
              <tbody>
                {history.map((p) => (
                  <tr key={p.id}>
                    <td className="font-semibold text-[var(--color-navy)]">{p.file_name}</td>
                    <td>
                      <Badge
                        tone={p.ocr_status === 'confirmed' ? 'taken' : p.ocr_status === 'failed' ? 'missed' : 'info'}
                        showIcon={false}
                      >
                        {p.ocr_status}
                      </Badge>
                    </td>
                    <td className="tabular-nums">{p.ocr_confidence ?? 0}%</td>
                    <td className="tabular-nums">{(p.extracted_items || []).length}</td>
                    <td className="text-[var(--color-muted)] tabular-nums">{p.created_at.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
