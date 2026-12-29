import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, PauseCircle, PlayCircle, SkipForward } from 'lucide-react';
import { doseApi, scheduleApi } from '../services/api';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmModal,
  DashboardSkeleton,
  EmptyState,
  useToast,
} from '../components/ui';

export default function ScheduleCalendarPage() {
  const { showToast } = useToast();
  const [view, setView] = useState('weekly');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [targetDate, setTargetDate] = useState(new Date().toISOString().slice(0, 10));
  const [calendarData, setCalendarData] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pauseTarget, setPauseTarget] = useState(null);

  const loadCalendar = async () => {
    try {
      const [calRes, schRes] = await Promise.all([scheduleApi.calendar(view, targetDate), scheduleApi.list()]);
      setCalendarData(calRes.data);
      setSchedules(schRes.data.schedules || []);
    } catch {
      showToast('Failed to load schedule calendar.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCalendar();
  }, [view, targetDate]);

  const handleToggleSchedule = async (s) => {
    if (s.is_active) {
      setPauseTarget(s);
      return;
    }
    await scheduleApi.update(s.id, { is_active: true });
    showToast(`Resumed schedule for ${s.medication_name}.`);
    await loadCalendar();
  };

  const confirmPause = async () => {
    if (!pauseTarget) return;
    await scheduleApi.update(pauseTarget.id, { is_active: false });
    showToast(`Paused schedule for ${pauseTarget.medication_name}.`, 'info');
    setPauseTarget(null);
    await loadCalendar();
  };

  const handleTake = async (d) => {
    try {
      await doseApi.take(d.id, { confirmed_via: 'manual' });
      showToast(`${d.medication_name} confirmed taken.`);
      await loadCalendar();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not confirm dose.', 'error');
    }
  };

  const handleSkip = async (d) => {
    try {
      await doseApi.skip(d.id, { confirmed_via: 'manual' });
      showToast(`${d.medication_name} marked skipped.`, 'info');
      await loadCalendar();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not skip dose.', 'error');
    }
  };

  if (loading) return <DashboardSkeleton />;

  const doses = (calendarData?.doses || []).filter((d) => (statusFilter === 'ALL' ? true : d.status === statusFilter));
  const grouped = doses.reduce((acc, d) => {
    acc[d.local_date] = acc[d.local_date] || [];
    acc[d.local_date].push(d);
    return acc;
  }, {});

  const cardTone = {
    PENDING: 'bg-[var(--color-surface)] border-[var(--color-border)]',
    TAKEN: 'bg-[var(--color-success-bg)]/60 border-[var(--color-success-border)]',
    MISSED: 'bg-[var(--color-danger-bg)]/70 border-[var(--color-danger-border)]',
    SKIPPED: 'bg-[var(--color-warning-bg)]/70 border-[var(--color-warning-border)]',
  };

  return (
    <div className="mt-page-stack">
      <div>
        <h1 className="page-title">Medication Schedule</h1>
        <p className="page-subtitle">
          {calendarData
            ? `${calendarData.start_date} to ${calendarData.end_date}`
            : 'Daily, weekly, and monthly adherence timeline'}
        </p>
      </div>

      <Card padding="p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="overflow-x-auto">
            <div className="mt-segmented">
              {['ALL', 'PENDING', 'TAKEN', 'MISSED', 'SKIPPED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`mt-segmented-btn ${statusFilter === st ? 'is-active-navy' : ''}`}
                >
                  {st === 'ALL' ? 'All Doses' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="mt-input w-auto min-h-[36px] py-1.5 text-xs"
            />
            <div className="mt-segmented">
              {['daily', 'weekly', 'monthly'].map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`mt-segmented-btn capitalize ${view === v ? 'is-active-navy' : ''}`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {Object.keys(grouped).length === 0 ? (
        <Card>
          <EmptyState
            icon={Calendar}
            title="No scheduled doses in this window"
            description="Adjust the date or filter, or add a medication schedule to populate your timeline."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {Object.entries(grouped).map(([dateStr, items]) => (
            <Card key={dateStr} padding="p-5">
              <div className="text-sm font-bold text-[var(--color-navy)] mb-3 flex items-center justify-between">
                <span className="tabular-nums">{dateStr}</span>
                <span className="meta-label tabular-nums">{items.length} dose(s)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {items.map((d) => (
                  <div
                    key={d.id}
                    className={`p-3.5 rounded-[var(--radius-md)] border flex items-center justify-between gap-2 ${
                      cardTone[d.status] || cardTone.PENDING
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-[var(--color-navy)] truncate">{d.medication_name}</span>
                        <Badge tone={d.status.toLowerCase()} showIcon={false}>
                          {d.status}
                        </Badge>
                      </div>
                      <div className="meta-label flex items-center gap-1.5 mt-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {d.local_time_label} · {d.time_slot}
                        </span>
                      </div>
                    </div>

                    {d.status !== 'TAKEN' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => handleTake(d)}>
                          Take
                        </Button>
                        {d.status !== 'SKIPPED' && (
                          <Button variant="icon" title="Skip dose" aria-label="Skip dose" onClick={() => handleSkip(d)}>
                            <SkipForward className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader title="Configured Medication Schedules" subtitle="Timezone-aware reminder rules & grace periods" />
        {schedules.length === 0 ? (
          <p className="meta-label">No active schedules configured yet.</p>
        ) : (
          <div className="space-y-2.5">
            {schedules.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-subtle)] flex items-center justify-between gap-3 flex-wrap"
              >
                <div>
                  <div className="font-bold text-sm text-[var(--color-navy)]">
                    {s.medication_name} {s.strength || ''}
                  </div>
                  <div className="meta-label mt-0.5 tabular-nums">
                    Times: {(s.scheduled_times || []).join(', ')} · Grace: {s.grace_period_minutes}m · Escalation:{' '}
                    {s.escalation_threshold_minutes}m · {s.timezone}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={s.is_active ? 'secondary' : 'primary'}
                  icon={s.is_active ? PauseCircle : PlayCircle}
                  onClick={() => handleToggleSchedule(s)}
                >
                  {s.is_active ? 'Pause Schedule' : 'Resume Schedule'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <ConfirmModal
        open={Boolean(pauseTarget)}
        onClose={() => setPauseTarget(null)}
        onConfirm={confirmPause}
        title={`Pause ${pauseTarget?.medication_name || 'Schedule'}?`}
        message="Pausing stops new reminder generation until resumed. Historical dose records remain preserved."
        confirmLabel="Pause Schedule"
      />
    </div>
  );
}
