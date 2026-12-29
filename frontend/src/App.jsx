import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/ui';
import DashboardLayout from './layouts/DashboardLayout';
import AuthPage from './pages/AuthPage';
import PatientDashboard from './pages/PatientDashboard';
import PrescriptionsPage from './pages/PrescriptionsPage';
import MedicationsPage from './pages/MedicationsPage';
import ScheduleCalendarPage from './pages/ScheduleCalendarPage';
import AnalyticsPage from './pages/AnalyticsPage';
import InventoryPage from './pages/InventoryPage';
import ReportsPage from './pages/ReportsPage';
import AssistantPage from './pages/AssistantPage';
import CaregiverManagePage from './pages/CaregiverManagePage';
import CaregiverDashboard from './pages/CaregiverDashboard';
import CaregiverPatientDetailPage from './pages/CaregiverPatientDetailPage';
import AdminDashboard from './pages/AdminDashboard';
import SettingsPage from './pages/SettingsPage';

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)] text-sm font-medium text-[var(--color-muted)]">
        Loading MediTrack AI...
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    if (user.role === 'caregiver') return <Navigate to="/caregiver" replace />;
    if (user.role === 'admin') return <Navigate to="/admin" replace />;
    return <Navigate to="/dashboard" replace />;
  }
  return <DashboardLayout>{children}</DashboardLayout>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/auth" replace />;
  if (user.role === 'caregiver') return <Navigate to="/caregiver" replace />;
  if (user.role === 'admin') return <Navigate to="/admin" replace />;
  return <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/" element={<HomeRedirect />} />

              {/* Patient Routes */}
              <Route path="/dashboard" element={<ProtectedRoute allowedRoles={['patient']}><PatientDashboard /></ProtectedRoute>} />
              <Route path="/medications" element={<ProtectedRoute allowedRoles={['patient']}><MedicationsPage /></ProtectedRoute>} />
              <Route path="/prescriptions" element={<ProtectedRoute allowedRoles={['patient']}><PrescriptionsPage /></ProtectedRoute>} />
              <Route path="/calendar" element={<ProtectedRoute allowedRoles={['patient']}><ScheduleCalendarPage /></ProtectedRoute>} />
              <Route path="/analytics" element={<ProtectedRoute allowedRoles={['patient']}><AnalyticsPage /></ProtectedRoute>} />
              <Route path="/inventory" element={<ProtectedRoute allowedRoles={['patient']}><InventoryPage /></ProtectedRoute>} />
              <Route path="/reports" element={<ProtectedRoute allowedRoles={['patient']}><ReportsPage /></ProtectedRoute>} />
              <Route path="/assistant" element={<ProtectedRoute allowedRoles={['patient']}><AssistantPage /></ProtectedRoute>} />
              <Route path="/caregivers" element={<ProtectedRoute allowedRoles={['patient']}><CaregiverManagePage /></ProtectedRoute>} />

              {/* Caregiver Routes */}
              <Route path="/caregiver" element={<ProtectedRoute allowedRoles={['caregiver']}><CaregiverDashboard /></ProtectedRoute>} />
              <Route path="/caregiver/patient/:patientId" element={<ProtectedRoute allowedRoles={['caregiver']}><CaregiverPatientDetailPage /></ProtectedRoute>} />

              {/* Admin Routes */}
              <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />

              {/* Shared Settings */}
              <Route path="/settings" element={<ProtectedRoute allowedRoles={['patient', 'caregiver', 'admin']}><SettingsPage /></ProtectedRoute>} />

              <Route path="*" element={<HomeRedirect />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
