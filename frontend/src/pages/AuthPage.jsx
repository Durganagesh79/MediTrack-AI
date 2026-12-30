import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, HeartPulse, Moon, ShieldCheck, Sparkles, Sun, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { authApi, healthApi } from '../services/api';
import { Badge, Button, Card } from '../components/ui';

const FALLBACK_DEMO_ACCOUNTS = [
  {
    role: 'patient',
    label: 'Ramesh Kumar (Synthetic Demo Patient)',
    email: 'patient.demo@meditrack.ai',
    password: 'DemoPass@123',
  },
  {
    role: 'caregiver',
    label: 'Anitha Devi (Demo Caregiver)',
    email: 'caregiver.demo@meditrack.ai',
    password: 'DemoCare@123',
  },
  {
    role: 'admin',
    label: 'Dr. Kavitha Rao (Platform Admin)',
    email: 'admin@meditrack.ai',
    password: 'Admin@123',
  },
];

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const registerSchema = z.object({
  full_name: z.string().min(2, 'Enter your full name'),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['patient', 'caregiver']),
  preferred_language: z.enum(['en', 'te']),
  phone: z.string().optional(),
});

export default function AuthPage() {
  const { login, register: registerUser, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeDemoEmail, setActiveDemoEmail] = useState('');
  const [serverWaking, setServerWaking] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState(FALLBACK_DEMO_ACCOUNTS);

  useEffect(() => {
    if (user) {
      navigate(user.role === 'caregiver' ? '/caregiver' : user.role === 'admin' ? '/admin' : '/dashboard');
    }
  }, [user, navigate]);

  useEffect(() => {
    let cancelled = false;
    const wakeTimer = setTimeout(() => {
      if (!cancelled) setServerWaking(true);
    }, 1500);

    healthApi
      .check()
      .then(() => {
        if (!cancelled) setServerWaking(false);
      })
      .catch(() => {
        if (!cancelled) setServerWaking(false);
      })
      .finally(() => clearTimeout(wakeTimer));

    authApi
      .demoAccounts()
      .then((res) => {
        if (!cancelled && Array.isArray(res.data?.accounts) && res.data.accounts.length > 0) {
          setDemoAccounts(res.data.accounts);
        }
      })
      .catch(() => {
        // Keep immediate fallback demo accounts visible even during cold starts
      });

    return () => {
      cancelled = true;
      clearTimeout(wakeTimer);
    };
  }, []);

  const loginForm = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });
  const regForm = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: '', email: '', password: '', role: 'patient', preferred_language: 'en', phone: '' },
  });

  const redirectByRole = (u) => {
    if (u.role === 'caregiver') navigate('/caregiver');
    else if (u.role === 'admin') navigate('/admin');
    else navigate('/dashboard');
  };

  const handleLogin = async (values) => {
    setErrorMsg('');
    setBusy(true);
    try {
      const u = await login(values.email, values.password);
      redirectByRole(u);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Login failed. Check your credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (values) => {
    setErrorMsg('');
    setBusy(true);
    try {
      const u = await registerUser(values);
      redirectByRole(u);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async (acct) => {
    setErrorMsg('');
    setBusy(true);
    setActiveDemoEmail(acct.email);
    try {
      const u = await login(acct.email, acct.password);
      redirectByRole(u);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail ||
          'Backend is still waking up or unreachable. Please click again in a few seconds.'
      );
    } finally {
      setBusy(false);
      setActiveDemoEmail('');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-background)] flex flex-col lg:flex-row">
      {/* Brand Column */}
      <div className="lg:w-5/12 mt-auth-hero p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-10">
            <div className="w-11 h-11 rounded-[var(--radius-md)] bg-white/10 border border-white/15 flex items-center justify-center">
              <HeartPulse className="w-6 h-6 text-[#5EEAD4]" />
            </div>
            <div>
              <div className="font-display text-2xl font-extrabold tracking-tight text-white">MediTrack AI</div>
              <div className="text-xs text-[#5EEAD4] font-semibold">Predictive Adherence Platform</div>
            </div>
          </div>

          <h1 className="text-3xl lg:text-4xl font-extrabold font-display leading-tight text-white mb-4">
            Smarter Medication. Better Adherence. Healthier Living.
          </h1>
          <p className="text-slate-200/90 text-sm leading-relaxed mb-8 max-w-md">
            Designed for chronic-care patients and family caregivers—uniting OCR prescription digitisation, bilingual
            English & Telugu voice accessibility, explainable missed-dose insights, and doctor-ready PDF summaries.
          </p>

          <div className="space-y-3 text-sm max-w-md">
            <div className="flex items-start gap-3 bg-white/8 rounded-[var(--radius-md)] p-4 border border-white/10">
              <Sparkles className="w-5 h-5 text-[#5EEAD4] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Explainable Adherence Intelligence</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Identifies vulnerable time slots and consecutive miss patterns transparently.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 bg-white/8 rounded-[var(--radius-md)] p-4 border border-white/10">
              <ShieldCheck className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Consent-Based Caregiver Escalation</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Patient-controlled sharing, verified drug safety checks, and strict role isolation.
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-300/80 mt-8">
          Safety Notice: MediTrack AI provides adherence support and coordination, not medical diagnoses or treatment changes.
        </p>
      </div>

      {/* Auth Form Column */}
      <div className="flex-1 flex flex-col justify-center items-center p-5 sm:p-8 lg:p-12 relative">
        <div className="w-full max-w-md flex justify-end mb-3">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-subtle)] text-xs font-semibold text-[var(--color-text)] transition"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#FBBF24]" /> : <Moon className="w-3.5 h-3.5 text-[var(--color-heading)]" />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>

        <div className="w-full max-w-md space-y-5">
          <Card padding="p-6 sm:p-8">
            <div className="mt-segmented w-full mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                }}
                className={`mt-segmented-btn flex-1 py-2 text-sm ${mode === 'login' ? 'is-active' : ''}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg('');
                }}
                className={`mt-segmented-btn flex-1 py-2 text-sm ${mode === 'register' ? 'is-active' : ''}`}
              >
                Create Account
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-[var(--radius-md)] bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-[var(--color-danger-text)] text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-4">
                <div>
                  <label className="block label-caption mb-1">Email Address</label>
                  <input
                    type="email"
                    {...loginForm.register('email')}
                    className="mt-input"
                    placeholder="you@example.com"
                  />
                  {loginForm.formState.errors.email && (
                    <p className="text-xs text-[var(--color-danger-text)] mt-1">{loginForm.formState.errors.email.message}</p>
                  )}
                </div>
                <div>
                  <label className="block label-caption mb-1">Password</label>
                  <input
                    type="password"
                    {...loginForm.register('password')}
                    className="mt-input"
                    placeholder="••••••••"
                  />
                  {loginForm.formState.errors.password && (
                    <p className="text-xs text-[var(--color-danger-text)] mt-1">
                      {loginForm.formState.errors.password.message}
                    </p>
                  )}
                </div>
                <Button type="submit" variant="navy" className="w-full" loading={busy} icon={ArrowRight}>
                  Sign In to MediTrack AI
                </Button>
              </form>
            ) : (
              <form onSubmit={regForm.handleSubmit(handleRegister)} className="space-y-3.5">
                <div>
                  <label className="block label-caption mb-1">Full Name</label>
                  <input {...regForm.register('full_name')} className="mt-input" placeholder="Lakshmi Narayana" />
                  {regForm.formState.errors.full_name && (
                    <p className="text-xs text-[var(--color-danger-text)] mt-1">
                      {regForm.formState.errors.full_name.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block label-caption mb-1">Email</label>
                  <input
                    type="email"
                    {...regForm.register('email')}
                    className="mt-input"
                    placeholder="lakshmi@example.com"
                  />
                  {regForm.formState.errors.email && (
                    <p className="text-xs text-[var(--color-danger-text)] mt-1">{regForm.formState.errors.email.message}</p>
                  )}
                </div>
                <div>
                  <label className="block label-caption mb-1">Password</label>
                  <input
                    type="password"
                    {...regForm.register('password')}
                    className="mt-input"
                    placeholder="Minimum 6 characters"
                  />
                  {regForm.formState.errors.password && (
                    <p className="text-xs text-[var(--color-danger-text)] mt-1">
                      {regForm.formState.errors.password.message}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block label-caption mb-1">Role</label>
                    <select {...regForm.register('role')} className="mt-input">
                      <option value="patient">Patient</option>
                      <option value="caregiver">Caregiver</option>
                    </select>
                  </div>
                  <div>
                    <label className="block label-caption mb-1">Language</label>
                    <select {...regForm.register('preferred_language')} className="mt-input">
                      <option value="en">English</option>
                      <option value="te">తెలుగు (Telugu)</option>
                    </select>
                  </div>
                </div>
                <Button type="submit" variant="primary" className="w-full" loading={busy}>
                  Create Account
                </Button>
              </form>
            )}
          </Card>

          {demoAccounts.length > 0 && (
            <Card padding="p-4" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--color-heading)]">
                  <UserCheck className="w-4 h-4 text-[var(--color-primary)]" />
                  <span>Quick Demo Login (Click to Open)</span>
                </div>
                {serverWaking && (
                  <span className="text-[11px] font-medium text-[var(--color-primary)]">
                    Waking server...
                  </span>
                )}
              </div>
              <div className="grid gap-2">
                {demoAccounts.map((acct) => {
                  const isSigningThis = busy && activeDemoEmail === acct.email;
                  return (
                    <button
                      key={acct.email}
                      type="button"
                      disabled={busy}
                      onClick={() => handleDemoLogin(acct)}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-subtle)] hover:border-[var(--color-primary)] hover:bg-[var(--color-mint)] text-left transition disabled:opacity-60 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--color-heading)] truncate">{acct.label}</div>
                        <div className="meta-label truncate">{acct.email}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge tone="mint" showIcon={false} className="capitalize">
                          {isSigningThis ? 'Signing in...' : acct.role}
                        </Badge>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--color-muted)]" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
