import React, { useState } from 'react';
import { Globe, Mic, Moon, Save, Sun, User, Volume2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { authApi } from '../services/api';
import { speakReminder, isSpeechRecognitionSupported, isSpeechSynthesisSupported } from '../utils/voice';
import { Badge, Button, Card, CardHeader, useToast } from '../components/ui';

export default function SettingsPage() {
  const { user, refreshProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [language, setLanguage] = useState(user?.preferred_language || 'en');
  const [tz, setTz] = useState(user?.timezone || 'Asia/Kolkata');
  const [emergencyNote, setEmergencyNote] = useState(user?.emergency_contact_note || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await authApi.updateMe({
        full_name: fullName,
        phone: phone || null,
        preferred_language: language,
        timezone: tz,
        emergency_contact_note: emergencyNote || null,
      });
      await refreshProfile();
      showToast('Profile and accessibility preferences saved.');
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const testVoice = () => {
    const sample =
      language === 'te'
        ? 'మీ మందులు తీసుకునే సమయం అయింది. దయచేసి మీ షెడ్యూల్ చూడండి.'
        : 'It is time to check your scheduled medication.';
    const res = speakReminder(sample, language);
    if (!res.supported) {
      showToast(res.message, 'error');
    } else {
      showToast(`Testing ${language === 'te' ? 'Telugu' : 'English'} speech synthesis.`, 'info');
    }
  };

  return (
    <div className="max-w-4xl mx-auto mt-page-stack w-full">
      <div>
        <h1 className="page-title">Profile & Accessibility Settings</h1>
        <p className="page-subtitle">
          Manage your appearance theme, personal details, timezone, bilingual language, and voice preferences.
        </p>
      </div>

      {/* Appearance: Light & Dark Mode */}
      <Card>
        <CardHeader
          icon={theme === 'dark' ? Moon : Sun}
          title="Appearance Theme"
          subtitle="Choose between calm clinical Light Mode or eye-friendly Dark Mode"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`p-4 rounded-[var(--radius-md)] border text-left transition flex items-center justify-between ${
              theme === 'light'
                ? 'border-[var(--color-primary)] bg-[var(--color-mint)]'
                : 'border-[var(--color-border)] bg-[var(--color-surface-subtle)] hover:border-[var(--color-border-strong)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-[var(--radius-sm)] bg-white border border-[#E5EAF0] text-[#102A43] flex items-center justify-center">
                <Sun className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-[var(--color-heading)]">Light Mode</div>
                <div className="meta-label">Crisp healthcare daylight canvas</div>
              </div>
            </div>
            {theme === 'light' && <Badge tone="mint" showIcon={false}>Active</Badge>}
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`p-4 rounded-[var(--radius-md)] border text-left transition flex items-center justify-between ${
              theme === 'dark'
                ? 'border-[var(--color-primary)] bg-[var(--color-mint)]'
                : 'border-[var(--color-border)] bg-[var(--color-surface-subtle)] hover:border-[var(--color-border-strong)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-[var(--radius-sm)] bg-[#0B1320] border border-[#23334B] text-[#FBBF24] flex items-center justify-center">
                <Moon className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-[var(--color-heading)]">Dark Mode</div>
                <div className="meta-label">Low-glare midnight slate palette</div>
              </div>
            </div>
            {theme === 'dark' && <Badge tone="mint" showIcon={false}>Active</Badge>}
          </button>
        </div>
      </Card>

      <Card>
        <CardHeader icon={User} title="Personal & Clinical Profile" subtitle={user?.email} />
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block label-caption mb-1">Full Name</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-input" />
            </div>
            <div>
              <label className="block label-caption mb-1">Phone Number</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-input"
                placeholder="+91-98480..."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block label-caption mb-1">Preferred Language (Text & Voice)</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-input">
                <option value="en">English (EN)</option>
                <option value="te">తెలుగు (Telugu)</option>
              </select>
            </div>
            <div>
              <label className="block label-caption mb-1">Timezone</label>
              <select value={tz} onChange={(e) => setTz(e.target.value)} className="mt-input">
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York (ET)</option>
                <option value="Europe/London">Europe/London (GMT/BST)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block label-caption mb-1">Emergency / Family Contact Note</label>
            <input
              value={emergencyNote}
              onChange={(e) => setEmergencyNote(e.target.value)}
              className="mt-input"
              placeholder="Primary family contact name & number"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" icon={Save} loading={saving}>
              Save Preferences
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader icon={Globe} title="Voice & Browser Permissions" subtitle="Telugu & English Web Speech API diagnostics" />
        <div className="space-y-3 text-xs text-[var(--color-text-secondary)]">
          <div className="flex items-center justify-between p-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] gap-2">
            <div className="flex items-center gap-2.5">
              <Volume2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
              <span>Browser Speech Synthesis (Voice Reminders)</span>
            </div>
            <Badge tone={isSpeechSynthesisSupported() ? 'taken' : 'skipped'} showIcon={false}>
              {isSpeechSynthesisSupported() ? 'Supported' : 'Unavailable'}
            </Badge>
          </div>
          <div className="flex items-center justify-between p-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] gap-2">
            <div className="flex items-center gap-2.5">
              <Mic className="w-4 h-4 text-[var(--color-heading)] shrink-0" />
              <span>Browser Speech Recognition (Voice Confirmation)</span>
            </div>
            <Badge tone={isSpeechRecognitionSupported() ? 'taken' : 'skipped'} showIcon={false}>
              {isSpeechRecognitionSupported() ? 'Supported' : 'Manual Fallback'}
            </Badge>
          </div>
          <p className="meta-label">
            Microphone permission is requested only when you tap Voice Confirm. Manual confirmation buttons are always available.
          </p>
          <Button variant="secondary" size="sm" icon={Volume2} onClick={testVoice}>
            Test Voice Reminder ({language === 'te' ? 'తెలుగు' : 'EN'})
          </Button>
        </div>
      </Card>
    </div>
  );
}
