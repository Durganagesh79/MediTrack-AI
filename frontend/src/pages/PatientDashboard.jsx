import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileScan,
  History,
  Info,
  Mic,
  Package,
  Pill,
  Plus,
  SkipForward,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { analyticsApi, caregiverApi, doseApi, medApi, scheduleApi } from '../services/api';
import { t } from '../utils/i18n';
import { listenForDoseConfirmation, speakReminder } from '../utils/voice';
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

function getGreeting(lang) {
  const hr = new Date().getHours();
  if (lang === 'te') {
    return hr < 12 ? 'శుభోదయం' : hr < 17 ? 'శుభ మధ్యాహ్నం' : 'శుభ సాయంత్రం';
  }
  return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
}

export default function PatientDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const lang = user?.preferred_language || 'en';

  const [todayData, setTodayData] = useState(null);
  const [adherence, setAdherence] = useState(null);
  const [risk, setRisk] = useState(null);
  const [meds, setMeds] = useState([]);
  const [recentHistory, setRecentHistory] = useState([]);
  const [caregiverLinks, setCaregiverLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [filterStatus, setFilterStatus] = useState('ALL');
  const [busyDoseId, setBusyDoseId] = useState(null);
  const [addMedOpen, setAddMedOpen] = useState(false);
  const [skipModalDose, setSkipModalDose] = useState(null);
  const [skipNote, setSkipNote] = useState('');
  const [detailDose, setDetailDose] = useState(null);

  const loadAll = async () => {
    setErrorMsg('');
    try {
      const [todayRes, adhRes, riskRes, medsRes, histRes, cgRes] = await Promise.all([
        scheduleApi.today(),
        analyticsApi.adherence(),
        analyticsApi.risk(),
        medApi.list(),
        doseApi.history({ days: 7 }),
        caregiverApi.links(),
      ]);
      setTodayData(todayRes.data);
      setAdherence(adhRes.data);
      setRisk(riskRes.data);
      setMeds(medsRes.data.medications || []);
      setRecentHistory((histRes.data.history || []).slice(0, 5));
      setCaregiverLinks(cgRes.data.links || []);
    } catch {
      setErrorMsg('Unable to load your dashboard metrics right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleConfirmTaken = async (dose, via = 'manual') => {
    setBusyDoseId(dose.id);
    try {
      const res = await doseApi.take(dose.id, { confirmed_via: via });
      showToast(
        `${dose.medication_name} marked taken. Stock remaining: ${res.data.medication_stock_after}.`,
        'success'
      );
      await loadAll();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not confirm dose.', 'error');
    } finally {
      setBusyDoseId(null);
    }
  };

  const handleConfirmSkip = async () => {
    if (!skipModalDose) return;
    setBusyDoseId(skipModalDose.id);
    try {
      await doseApi.skip(skipModalDose.id, { notes: skipNote || undefined, confirmed_via: 'manual' });
      showToast(`${skipModalDose.medication_name} marked as skipped.`, 'info');
      setSkipModalDose(null);
      setSkipNote('');
      await loadAll();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not skip dose.', 'error');
    } finally {
      setBusyDoseId(null);
    }
  };

  const handleVoiceSpeak = (dose) => {
    const res = speakReminder(dose.voice_prompt || t(lang, 'patient.reminderBanner'), lang);
    if (!res.supported) {
      showToast(res.message, 'error');
    } else if (lang === 'te' && !res.voiceFound) {
      showToast('Telugu reminder displayed. Using default system voice fallback.', 'info');
    } else {
      showToast(`Playing ${lang === 'te' ? 'Telugu' : 'English'} voice reminder.`, 'info');
    }
  };

  const handleVoiceConfirm = (dose) => {
    showToast(
      lang === 'te' ? 'వాయిస్ వినబడుతోంది... "తీసుకున్నాను" అని చెప్పండి.' : 'Listening... Say "Taken" or "Skip".',
      'info'
    );
    listenForDoseConfirmation(
      lang,
      async ({ action, transcript }) => {
        if (action === 'take') {
          await handleConfirmTaken(dose, lang === 'te' ? 'voice_te' : 'voice_en');
        } else if (action === 'skip') {
          setSkipModalDose(dose);
        } else {
          showToast(`Heard "${transcript}" — please say "Taken" or use manual button.`, 'info');
        }
      },
      (err) => showToast(err, 'error')
    );
  };

  if (loading) return <DashboardSkeleton />;

  if (errorMsg) {
    return (
      <Card className="text-center py-12">
        <p className="text-sm text-[var(--color-danger)] font-medium mb-4">{errorMsg}</p>
        <Button onClick={loadAll}>Retry Loading</Button>
      </Card>
    );
  }

  const doses = todayData?.doses || [];
  const filteredDoses = doses.filter((d) => {
    if (filterStatus === 'ALL') return true;
    if (filterStatus === 'UPCOMING') return d.status === 'PENDING';
    return d.status === filterStatus;
  });

  const lowStockMeds = meds.filter((m) => m.is_low_stock);
  const todayAdhPct = adherence?.today?.adherence_percentage;
  const takenTodayCount = doses.filter((d) => d.status === 'TAKEN').length;
  const upcomingTodayCount = doses.filter((d) => d.status === 'PENDING').length;

  const weeklyTrend = (adherence?.daily_trend || []).slice(-7);
  const weeklyPct = adherence?.weekly?.adherence_percentage;
  const weeklyTaken = adherence?.weekly?.taken_doses || 0;
  const weeklyMissed = adherence?.weekly?.missed_doses || 0;
  const weeklySkipped = adherence?.weekly?.skipped_doses || 0;

  const donutData =
    weeklyTaken + weeklyMissed + weeklySkipped > 0
      ? [
          { name: 'Taken', value: weeklyTaken, color: '#15803D' },
          { name: 'Missed', value: weeklyMissed, color: '#C83E3E' },
          { name: 'Skipped', value: weeklySkipped, color: '#B45309' },
        ].filter((x) => x.value > 0)
      : [{ name: 'No Data', value: 1, color: '#E5EAF0' }];

  const formattedDate = new Date().toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const doseRowStyles = {
    PENDING: 'bg-[var(--color-surface)] border-[var(--color-border)] hover:border-[var(--color-border-strong)]',
    TAKEN: 'bg-[var(--color-success-bg)]/60 border-[var(--color-success-border)]',
    MISSED: 'bg-[var(--color-danger-bg)]/70 border-[var(--color-danger-border)]',
    SKIPPED: 'bg-[var(--color-warning-bg)]/70 border-[var(--color-warning-border)]',
  };

  return (
    <div className="mt-page-stack">
      {/* TOP COMMAND HEADER */}
      <div className="mt-command-surface p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary-dark)]">
                {formattedDate}
              </span>
              {user?.is_demo && (
                <Badge tone="moderate" showIcon={false}>
                  {t(lang, 'common.demoBadge')}
                </Badge>
              )}
            </div>
            <h1 className="page-title mt-1.5">
              {getGreeting(lang)}, {user?.full_name}
            </h1>
            <p className="page-subtitle">{t(lang, 'patient.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button variant="primary" icon={Plus} onClick={() => setAddMedOpen(true)}>
              {t(lang, 'patient.addMedication')}
            </Button>
            <Button variant="secondary" icon={FileScan} onClick={() => navigate('/prescriptions')}>
              Scan Prescription
            </Button>
          </div>
        </div>
      </div>

      {/* ROW 1: 4 KPI STAT CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title={t(lang, 'patient.adherenceScore')}
          value={todayAdhPct !== null && todayAdhPct !== undefined ? `${todayAdhPct}%` : '—'}
          description={
            adherence?.today?.eligible_doses > 0
              ? `${adherence.today.taken_doses} of ${adherence.today.eligible_doses} eligible doses today`
              : 'No eligible doses completed yet today'
          }
          icon={Activity}
          tone="teal"
          trend={risk?.behaviour_profile?.recent_trend_delta}
        />
        <StatCard
          title={t(lang, 'patient.takenDoses')}
          value={takenTodayCount}
          description={`${doses.length} scheduled today · ${weeklyTaken} taken (7d)`}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          title={t(lang, 'patient.upcoming')}
          value={upcomingTodayCount}
          description={
            upcomingTodayCount > 0
              ? `Next dose at ${doses.find((d) => d.status === 'PENDING')?.local_time_label}`
              : 'All doses for today resolved'
          }
          icon={CalendarClock}
          tone="info"
          onClick={() => navigate('/calendar')}
        />
        <StatCard
          title={t(lang, 'patient.stockWarnings')}
          value={lowStockMeds.length}
          description={
            lowStockMeds.length > 0
              ? `Refill needed: ${lowStockMeds.map((m) => m.name).join(', ')}`
              : 'All active supplies above threshold'
          }
          icon={Package}
          tone={lowStockMeds.length > 0 ? 'warning' : 'navy'}
          onClick={() => navigate('/inventory')}
        />
      </div>

      {/* ROW 2: TODAY'S MEDICATION TIMELINE | ADHERENCE SCORE RING */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 flex flex-col">
          <CardHeader
            icon={Clock}
            title={t(lang, 'patient.todaySchedule')}
            subtitle={`${todayData?.date} · ${todayData?.timezone}`}
            action={
              <Button
                variant="secondary"
                size="sm"
                icon={Volume2}
                onClick={() => speakReminder(t(lang, 'patient.reminderBanner'), lang)}
              >
                {t(lang, 'patient.voiceReminder')}
              </Button>
            }
          />

          <div className="overflow-x-auto pb-3 mb-4 border-b border-[var(--color-border)]">
            <div className="mt-segmented">
              {[
                { id: 'ALL', label: `All (${doses.length})` },
                { id: 'UPCOMING', label: `Upcoming (${upcomingTodayCount})` },
                { id: 'TAKEN', label: `Taken (${takenTodayCount})` },
                { id: 'MISSED', label: `Missed (${doses.filter((d) => d.status === 'MISSED').length})` },
                { id: 'SKIPPED', label: `Skipped (${doses.filter((d) => d.status === 'SKIPPED').length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilterStatus(tab.id)}
                  className={`mt-segmented-btn ${filterStatus === tab.id ? 'is-active-navy' : ''}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {doses.length === 0 ? (
            <EmptyState
              icon={Pill}
              title={t(lang, 'patient.noDosesToday')}
              description="No medicines have been scheduled for today yet. Add a medication or scan a prescription to get started."
              actionLabel={t(lang, 'patient.addMedication')}
              actionIcon={Plus}
              onAction={() => setAddMedOpen(true)}
            />
          ) : filteredDoses.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--color-muted)]">
              No doses match the selected status filter.
            </div>
          ) : (
            <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-4 before:bottom-4 before:w-[2px] before:bg-[var(--color-border)]">
              {filteredDoses.map((dose) => {
                const dotColor =
                  dose.status === 'TAKEN'
                    ? 'bg-[var(--color-success)]'
                    : dose.status === 'MISSED'
                    ? 'bg-[var(--color-danger)]'
                    : dose.status === 'SKIPPED'
                    ? 'bg-[var(--color-warning)]'
                    : 'bg-[#94A3B8]';

                return (
                  <div key={dose.id} className="relative">
                    <span
                      className={`absolute -left-[19px] top-5 w-3 h-3 rounded-full ring-4 ring-[var(--color-surface)] ${dotColor}`}
                      aria-hidden="true"
                    />
                    <div
                      className={`rounded-[var(--radius-md)] border p-4 transition-all ${
                        doseRowStyles[dose.status] || doseRowStyles.PENDING
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-[var(--color-navy)]">
                              {dose.medication_name}
                            </span>
                            {dose.strength && <span className="meta-label">{dose.strength}</span>}
                            <Badge tone={dose.status.toLowerCase()}>{dose.status}</Badge>
                          </div>
                          <div className="text-xs text-[var(--color-muted)] mt-1.5 flex items-center gap-2.5 flex-wrap">
                            <span className="font-semibold text-[var(--color-text)] tabular-nums">
                              {dose.local_time_label} · {dose.time_slot}
                            </span>
                            <span className="break-words">{dose.dosage_instructions}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {dose.status !== 'TAKEN' && (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                loading={busyDoseId === dose.id}
                                icon={CheckCircle2}
                                onClick={() => handleConfirmTaken(dose, 'manual')}
                              >
                                {t(lang, 'patient.markTaken')}
                              </Button>
                              {dose.status !== 'SKIPPED' && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon={SkipForward}
                                  onClick={() => setSkipModalDose(dose)}
                                >
                                  {t(lang, 'patient.markSkipped')}
                                </Button>
                              )}
                              <Button
                                variant="icon"
                                title={t(lang, 'patient.voiceReminder')}
                                aria-label="Play voice reminder"
                                onClick={() => handleVoiceSpeak(dose)}
                              >
                                <Volume2 className="w-4 h-4 text-[var(--color-primary)]" />
                              </Button>
                              <Button
                                variant="icon"
                                title={t(lang, 'patient.voiceConfirm')}
                                aria-label="Confirm dose by voice"
                                onClick={() => handleVoiceConfirm(dose)}
                              >
                                <Mic className="w-4 h-4 text-[var(--color-navy)]" />
                              </Button>
                            </>
                          )}
                          <Button
                            variant="icon"
                            title="Dose details"
                            aria-label="View dose details"
                            onClick={() => setDetailDose(dose)}
                          >
                            <Info className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5 flex flex-col justify-between">
          <CardHeader icon={Activity} title="Adherence Score Overview" subtitle="7-day eligible dose distribution" />

          <div className="flex flex-col items-center justify-center py-2">
            <div className="relative w-48 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    innerRadius={62}
                    outerRadius={84}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {donutData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-3xl font-extrabold font-display text-[var(--color-navy)] tabular-nums">
                  {weeklyPct !== null && weeklyPct !== undefined ? `${weeklyPct}%` : '—'}
                </span>
                <span className="meta-label">Weekly Score</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 w-full mt-4">
              <div className="p-3 rounded-[var(--radius-md)] bg-[var(--color-success-bg)] border border-[var(--color-success-border)] text-center">
                <div className="text-lg font-extrabold text-[var(--color-success)] tabular-nums">{weeklyTaken}</div>
                <div className="text-[11px] font-semibold text-[var(--color-success)]">Taken</div>
              </div>
              <div className="p-3 rounded-[var(--radius-md)] bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-center">
                <div className="text-lg font-extrabold text-[var(--color-danger)] tabular-nums">{weeklyMissed}</div>
                <div className="text-[11px] font-semibold text-[var(--color-danger)]">Missed</div>
              </div>
              <div className="p-3 rounded-[var(--radius-md)] bg-[var(--color-warning-bg)] border border-[var(--color-warning-border)] text-center">
                <div className="text-lg font-extrabold text-[var(--color-warning)] tabular-nums">{weeklySkipped}</div>
                <div className="text-[11px] font-semibold text-[var(--color-warning)]">Skipped</div>
              </div>
            </div>
          </div>

          <p className="meta-label mt-4 pt-3 border-t border-[var(--color-border)]">
            Skipped and future pending doses are excluded from the adherence denominator.
          </p>
        </Card>
      </div>

      {/* ROW 3: WEEKLY TREND CHART | AI ADHERENCE INSIGHT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Weekly Adherence Trend"
            subtitle="Daily percentage of eligible doses confirmed taken"
            action={
              <Link
                to="/analytics"
                className="text-xs font-semibold text-[var(--color-primary-dark)] hover:underline inline-flex items-center gap-1"
              >
                Deep Analytics <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            }
          />
          {weeklyTrend.some((d) => d.adherence_percentage !== null) ? (
            <div className="h-60 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weeklyTrend}>
                  <defs>
                    <linearGradient id="mtTealFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0D9488" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#0D9488" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} stroke="var(--color-muted)" />
                  <YAxis domain={[0, 100]} fontSize={11} stroke="var(--color-muted)" />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="adherence_percentage"
                    name="Adherence %"
                    stroke="#0D9488"
                    strokeWidth={2.5}
                    fill="url(#mtTealFill)"
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={Activity}
              title="Trend data is building"
              description="Confirm or log scheduled doses across a few days to visualize your 7-day adherence curve."
            />
          )}
        </Card>

        <Card className="lg:col-span-5 mt-ai-panel flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[var(--color-mint)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
                  <Sparkles className="w-[18px] h-[18px]" />
                </div>
                <div>
                  <h2 className="section-title">{t(lang, 'patient.aiInsights')}</h2>
                  <p className="meta-label">Explainable Adherence Estimate</p>
                </div>
              </div>
              <Badge tone={(risk?.risk_category || 'Low').toLowerCase()}>
                {risk?.risk_category || 'Low'} ({risk?.risk_score ?? 0}/100)
              </Badge>
            </div>

            <p className="body-text text-sm">{risk?.explanation}</p>

            <div className="mt-4 p-3.5 rounded-[var(--radius-md)] bg-[var(--color-mint)]/60 border border-[var(--color-mint-border)] text-xs text-[var(--color-primary-dark)]">
              <strong className="block mb-0.5">Suggested Adherence Action</strong>
              {risk?.suggested_action}
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-[var(--color-border)] flex items-center justify-between gap-2">
            <span className="meta-label">Prototype scoring · Not a diagnosis</span>
            <Button variant="secondary" size="sm" onClick={() => navigate('/analytics')}>
              Explore AI Insights
            </Button>
          </div>
        </Card>
      </div>

      {/* ROW 4: INVENTORY | RECENT ACTIVITY | CAREGIVER NETWORK */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader
            icon={Package}
            title="Inventory Overview"
            action={
              <Link to="/inventory" className="text-xs font-semibold text-[var(--color-primary-dark)] hover:underline">
                Manage
              </Link>
            }
          />
          {meds.length === 0 ? (
            <p className="meta-label">No active medications in inventory yet.</p>
          ) : (
            <div className="space-y-3.5">
              {meds.slice(0, 4).map((m) => {
                const pct =
                  m.initial_stock > 0 ? Math.min(100, Math.round((m.current_stock / m.initial_stock) * 100)) : 0;
                return (
                  <div key={m.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[var(--color-navy)] truncate">{m.name}</span>
                      <span
                        className={`font-semibold tabular-nums shrink-0 ${
                          m.is_low_stock ? 'text-[var(--color-warning)]' : 'text-[var(--color-muted)]'
                        }`}
                      >
                        {m.current_stock} left
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--color-surface-muted)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.is_low_stock ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-primary)]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            icon={History}
            title="Recent Activity"
            action={
              <Link to="/reports" className="text-xs font-semibold text-[var(--color-primary-dark)] hover:underline">
                History
              </Link>
            }
          />
          {recentHistory.length === 0 ? (
            <p className="meta-label">No recent dose activity logged.</p>
          ) : (
            <div className="space-y-2">
              {recentHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-xs py-2 border-b border-[var(--color-surface-muted)] last:border-0"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--color-navy)] truncate">{item.medication_name}</div>
                    <div className="meta-label">
                      {item.local_date} · {item.time_slot}
                    </div>
                  </div>
                  <Badge tone={item.status.toLowerCase()} showIcon={false}>
                    {item.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            icon={Users}
            title="Caregiver Network"
            action={
              <Link to="/caregivers" className="text-xs font-semibold text-[var(--color-primary-dark)] hover:underline">
                Configure
              </Link>
            }
          />
          {caregiverLinks.length === 0 ? (
            <div className="space-y-3">
              <p className="meta-label leading-relaxed">
                No family caregiver linked yet. Invite someone you trust to receive missed-dose or low-stock alerts.
              </p>
              <Button variant="secondary" size="sm" onClick={() => navigate('/caregivers')}>
                Invite Caregiver
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {caregiverLinks.slice(0, 3).map((lk) => (
                <div
                  key={lk.id}
                  className="p-3 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--color-navy)] truncate">
                      {lk.caregiver_name || lk.caregiver_email}
                    </div>
                    <div className="meta-label">{lk.relationship_label}</div>
                  </div>
                  <Badge tone={lk.status === 'accepted' ? 'taken' : 'pending'} showIcon={false}>
                    {lk.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <AddMedicationModal open={addMedOpen} onClose={() => setAddMedOpen(false)} onSaved={loadAll} />

      <Modal
        open={Boolean(skipModalDose)}
        onClose={() => {
          setSkipModalDose(null);
          setSkipNote('');
        }}
        title={`Skip Dose: ${skipModalDose?.medication_name || ''}`}
        subtitle="Skipped doses are logged separately and do not reduce medicine stock."
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSkipModalDose(null);
                setSkipNote('');
              }}
            >
              Cancel
            </Button>
            <Button variant="navy" size="sm" loading={busyDoseId === skipModalDose?.id} onClick={handleConfirmSkip}>
              Confirm Skip
            </Button>
          </>
        }
      >
        <label className="block label-caption mb-1.5">Optional Note (e.g., fasting for lab test)</label>
        <textarea
          rows={3}
          value={skipNote}
          onChange={(e) => setSkipNote(e.target.value)}
          className="mt-input"
          placeholder="Add context for your doctor visit summary..."
        />
      </Modal>

      <Modal
        open={Boolean(detailDose)}
        onClose={() => setDetailDose(null)}
        title={detailDose?.medication_name || 'Medication Details'}
        subtitle={detailDose?.strength || 'Scheduled dose details'}
        maxWidth="max-w-md"
      >
        {detailDose && (
          <div className="space-y-3 text-xs text-[var(--color-text-secondary)]">
            <div className="flex items-center justify-between py-2 border-b border-[var(--color-surface-muted)]">
              <span className="font-semibold text-[var(--color-muted)]">Status</span>
              <Badge tone={detailDose.status.toLowerCase()}>{detailDose.status}</Badge>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[var(--color-surface-muted)]">
              <span className="font-semibold text-[var(--color-muted)]">Scheduled Time</span>
              <span className="font-semibold text-[var(--color-navy)] tabular-nums">
                {detailDose.local_date} at {detailDose.local_time_label} ({detailDose.time_slot})
              </span>
            </div>
            <div className="py-2 border-b border-[var(--color-surface-muted)]">
              <span className="font-semibold text-[var(--color-muted)] block mb-1">Dosage Instructions</span>
              <span className="text-[var(--color-text)]">{detailDose.dosage_instructions}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="font-semibold text-[var(--color-muted)]">Current Stock</span>
              <span className="font-semibold text-[var(--color-navy)] tabular-nums">
                {detailDose.current_stock} unit(s)
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
