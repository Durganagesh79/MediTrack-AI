import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Bot,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileBarChart2,
  FileScan,
  HeartPulse,
  HelpCircle,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Pill,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { caregiverApi } from '../services/api';
import { t } from '../utils/i18n';
import { Badge, Modal } from '../components/ui';

export default function DashboardLayout({ children }) {
  const { user, logout, setLanguage } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifications, setNotifications] = useState([]);

  const notifRef = useRef(null);
  const profileRef = useRef(null);
  const lang = user?.preferred_language || 'en';

  useEffect(() => {
    if (!user) return;
    caregiverApi
      .notifications()
      .then((res) => setNotifications(res.data.notifications || []))
      .catch(() => {});
  }, [user, location.pathname]);

  useEffect(() => {
    const onOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const markRead = async (id) => {
    try {
      await caregiverApi.readNotification(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {
      // ignore
    }
  };

  const patientNav = useMemo(
    () => [
      { to: '/dashboard', label: t(lang, 'nav.dashboard'), icon: LayoutDashboard },
      { to: '/medications', label: t(lang, 'nav.medications'), icon: Pill },
      { to: '/prescriptions', label: t(lang, 'nav.prescriptions'), icon: FileScan },
      { to: '/calendar', label: t(lang, 'nav.calendar'), icon: Calendar },
      { to: '/analytics', label: t(lang, 'nav.analytics'), icon: Activity },
      { to: '/inventory', label: t(lang, 'nav.inventory'), icon: Package },
      { to: '/caregivers', label: t(lang, 'nav.caregivers'), icon: Users },
      { to: '/reports', label: t(lang, 'nav.reports'), icon: FileBarChart2 },
      { to: '/assistant', label: t(lang, 'nav.assistant'), icon: Bot },
      { to: '/settings', label: t(lang, 'nav.settings'), icon: Settings },
    ],
    [lang]
  );

  const caregiverNav = useMemo(
    () => [
      { to: '/caregiver', label: t(lang, 'nav.caregiverHome'), icon: HeartPulse },
      { to: '/settings', label: t(lang, 'nav.settings'), icon: Settings },
    ],
    [lang]
  );

  const adminNav = useMemo(
    () => [
      { to: '/admin', label: t(lang, 'nav.admin'), icon: ShieldCheck },
      { to: '/settings', label: t(lang, 'nav.settings'), icon: Settings },
    ],
    [lang]
  );

  const navItems = user?.role === 'admin' ? adminNav : user?.role === 'caregiver' ? caregiverNav : patientNav;
  const currentNav = navItems.find((item) => location.pathname.startsWith(item.to)) || navItems[0];
  const pageTitle = location.pathname.startsWith('/caregiver/patient/')
    ? 'Patient Adherence Detail'
    : currentNav?.label || t(lang, 'appTitle');

  const searchMatches = searchQuery.trim()
    ? navItems.filter((n) => n.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : [];

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  const initials = (user?.full_name || 'MT')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  return (
    <div className="app-shell">
      <aside className={`hidden lg:flex flex-col app-sidebar ${collapsed ? 'is-collapsed' : ''}`}>
        <div
          className={`h-[64px] border-b border-white/10 flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-5'
          }`}
        >
          <Link to={navItems[0]?.to || '/'} className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[#0D9488]/20 border border-[#10B981]/35 flex items-center justify-center shrink-0">
              <HeartPulse className="w-[18px] h-[18px] text-[#34D399]" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display font-extrabold text-[15px] tracking-tight text-white truncate">
                  {t(lang, 'appTitle')}
                </div>
                <div className="text-[10px] text-[#5EEAD4] font-semibold uppercase tracking-widest">
                  {user?.role}
                </div>
              </div>
            )}
          </Link>

          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              className="p-1.5 rounded-[var(--radius-sm)] text-slate-400 hover:text-white hover:bg-white/10 transition"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            onClick={() => setCollapsed(false)}
            className="mx-auto mt-3 p-1.5 rounded-[var(--radius-sm)] text-slate-400 hover:text-white hover:bg-white/10 transition"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              location.pathname === item.to ||
              (item.to !== '/dashboard' && location.pathname.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={`mt-nav-item ${active ? 'is-active' : ''} ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#5EEAD4]' : 'text-slate-400'}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          {user?.is_demo && !collapsed && (
            <div className="px-3 py-1.5 rounded-[var(--radius-md)] bg-amber-500/15 border border-amber-400/25 text-amber-200 text-[11px] font-semibold text-center mb-2">
              {t(lang, 'common.demoBadge')}
            </div>
          )}

          <button
            onClick={() => setHelpOpen(true)}
            title={t(lang, 'nav.help')}
            className={`mt-nav-item w-full ${collapsed ? 'justify-center px-2' : ''}`}
          >
            <HelpCircle className="w-4 h-4 shrink-0 text-slate-400" />
            {!collapsed && <span>{t(lang, 'nav.help')}</span>}
          </button>

          {!collapsed && (
            <Link
              to="/settings"
              className="flex items-center gap-2.5 px-3 py-2 rounded-[var(--radius-md)] bg-white/5 hover:bg-white/10 transition"
            >
              <div className="w-8 h-8 rounded-full bg-[#0F766E] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">{user?.full_name}</div>
                <div className="text-[10px] text-slate-400 truncate">{user?.email}</div>
              </div>
            </Link>
          )}

          <button
            onClick={handleLogout}
            title={t(lang, 'nav.logout')}
            className={`mt-nav-item w-full text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 ${
              collapsed ? 'justify-center px-2' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{t(lang, 'nav.logout')}</span>}
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-header px-3 sm:px-5 lg:px-7 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden w-9 h-9 rounded-[var(--radius-md)] flex items-center justify-center text-[var(--color-text)] hover:bg-[var(--color-surface-muted)] shrink-0"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div className="min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-muted)]">
                <span>{t(lang, 'appTitle')}</span>
                <span>/</span>
                <span className="text-[var(--color-primary)] font-semibold truncate">{pageTitle}</span>
              </div>
              <div className="text-sm sm:text-base font-bold font-display text-[var(--color-heading)] truncate">
                {pageTitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="relative hidden md:block w-48 lg:w-60">
              <Search className="w-3.5 h-3.5 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to page..."
                className="w-full h-9 pl-8 pr-3 rounded-[var(--radius-md)] bg-[var(--color-background)] border border-[var(--color-border)] text-xs text-[var(--color-text)] placeholder:text-[var(--color-muted)] focus:outline-none focus:bg-[var(--color-surface)] focus:border-[var(--color-primary)]"
              />
              {searchMatches.length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 mt-popover py-1 z-50">
                  {searchMatches.map((m) => (
                    <button
                      key={m.to}
                      onClick={() => {
                        navigate(m.to);
                        setSearchQuery('');
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-subtle)] flex items-center gap-2"
                    >
                      <m.icon className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              aria-label={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              className="w-9 h-9 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-subtle)] flex items-center justify-center text-[var(--color-text)] transition shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#FBBF24]" /> : <Moon className="w-4 h-4 text-[var(--color-heading)]" />}
            </button>

            {/* Bilingual Selector */}
            <div className="mt-segmented" role="group" aria-label="Language selector">
              <button
                onClick={() => setLanguage('en')}
                className={`mt-segmented-btn px-2 py-1 ${lang === 'en' ? 'is-active-navy' : ''}`}
              >
                EN
              </button>
              <button
                onClick={() => setLanguage('te')}
                className={`mt-segmented-btn px-2 py-1 ${lang === 'te' ? 'is-active-navy' : ''}`}
              >
                తెలుగు
              </button>
            </div>

            {/* Notification Center */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative w-9 h-9 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-subtle)] flex items-center justify-center text-[var(--color-text)] transition"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B42318] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 sm:w-96 mt-popover z-50 overflow-hidden animate-modal-in">
                  <div className="px-4 py-3 bg-[var(--color-surface-subtle)] border-b border-[var(--color-border)] flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--color-heading)]">
                      Notification Center ({notifications.length})
                    </span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-text)]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[var(--color-surface-muted)]">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-xs text-[var(--color-muted)] text-center">
                        You're all caught up. No alerts yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => markRead(n.id)}
                          className={`p-3.5 text-xs cursor-pointer hover:bg-[var(--color-surface-subtle)] transition ${
                            !n.is_read ? 'bg-[var(--color-mint)]' : ''
                          }`}
                        >
                          <div className="font-semibold text-[var(--color-heading)] flex items-center justify-between gap-2">
                            <span>{n.title}</span>
                            {!n.is_read && <span className="w-2 h-2 rounded-full bg-[var(--color-primary)] shrink-0" />}
                          </div>
                          <p className="text-[var(--color-muted)] mt-1 leading-relaxed">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setProfileOpen((v) => !v)}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-subtle)] transition"
                aria-label="User profile menu"
              >
                <div className="w-7 h-7 rounded-[var(--radius-sm)] bg-[var(--color-navy-surface)] text-white text-[11px] font-bold flex items-center justify-center">
                  {initials}
                </div>
                <span className="hidden xl:inline text-xs font-semibold text-[var(--color-text)] max-w-[120px] truncate">
                  {user?.full_name?.split(' ')[0]}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--color-muted)] hidden sm:block" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 mt-popover py-2 z-50 animate-modal-in">
                  <div className="px-4 py-2.5 border-b border-[var(--color-surface-muted)]">
                    <div className="text-xs font-bold text-[var(--color-heading)] truncate">{user?.full_name}</div>
                    <div className="text-[11px] text-[var(--color-muted)] truncate">{user?.email}</div>
                    {user?.is_demo && (
                      <div className="mt-1.5">
                        <Badge tone="moderate" showIcon={false}>
                          {t(lang, 'common.demoBadge')}
                        </Badge>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full text-left px-4 py-2 text-xs font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-subtle)] flex items-center gap-2.5"
                  >
                    <Settings className="w-3.5 h-3.5 text-[var(--color-muted)]" />
                    <span>{t(lang, 'nav.settings')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      setHelpOpen(true);
                    }}
                    className="w-full text-left px-4 py-2 text-xs font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-subtle)] flex items-center gap-2.5"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-[var(--color-muted)]" />
                    <span>{t(lang, 'nav.help')}</span>
                  </button>
                  <div className="my-1 border-t border-[var(--color-surface-muted)]" />
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-xs font-semibold text-[var(--color-danger-text)] hover:bg-[var(--color-danger-bg)] flex items-center gap-2.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t(lang, 'nav.logout')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-[var(--color-midnight)] text-white px-3 py-3 space-y-1 border-b border-white/10">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`mt-nav-item ${active ? 'is-active' : ''}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              onClick={handleLogout}
              className="mt-nav-item w-full text-rose-300 hover:bg-rose-500/15"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'nav.logout')}</span>
            </button>
          </div>
        )}

        <main className="app-content">
          <div className="mt-page-stack animate-fade-up">{children}</div>
          <footer className="mt-10 pt-5 border-t border-[var(--color-border)] text-[11px] text-[var(--color-muted)] text-center leading-relaxed">
            {t(lang, 'common.disclaimer')}
          </footer>
        </main>
      </div>

      {user?.role === 'patient' && (
        <nav
          aria-label="Mobile bottom navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--color-surface)] border-t border-[var(--color-border)] flex justify-around items-center h-16 px-1"
        >
          {[
            { to: '/dashboard', label: 'Home', icon: Home },
            { to: '/medications', label: 'Meds', icon: Pill },
            { to: '/calendar', label: 'Schedule', icon: Calendar },
            { to: '/analytics', label: 'Insights', icon: Activity },
            { to: '/settings', label: 'Profile', icon: User },
          ].map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center justify-center gap-1 min-w-[56px] min-h-[44px] rounded-[var(--radius-md)] text-[11px] font-semibold transition ${
                  active ? 'text-[var(--color-primary)]' : 'text-[var(--color-muted)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Help & Clinical Safety Guidance"
        subtitle="MediTrack AI Support Center"
      >
        <div className="space-y-4 text-xs text-[var(--color-text-secondary)] leading-relaxed">
          <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-mint)] border border-[var(--color-mint-border)] text-[var(--color-primary)]">
            <strong>How MediTrack AI Works:</strong> Upload prescriptions for OCR review, confirm schedules, track daily
            taken/skipped doses, and receive transparent missed-dose risk insights and caregiver alerts.
          </div>
          <div>
            <strong className="text-[var(--color-heading)]">Voice & Notification Permissions:</strong>
            <p className="mt-1">
              Browser SpeechSynthesis speaks reminders in English or Telugu. Microphone access is requested only when
              you click Voice Confirm—manual confirmation is always available if denied.
            </p>
          </div>
          <div>
            <strong className="text-[var(--color-heading)]">Important Safety Notice:</strong>
            <p className="mt-1">
              MediTrack AI is an adherence-support and coordination tool—not an emergency response service or medical
              diagnostic device. Contact a qualified clinician before changing any medication.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
