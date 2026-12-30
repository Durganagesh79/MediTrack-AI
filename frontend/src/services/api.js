import axios from 'axios';

const isVercelHosted =
  typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app');
const API_BASE = isVercelHosted ? '/api' : import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 65000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('meditrack_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function isColdStartRetryable(err) {
  const cfg = err?.config;
  if (!cfg) return false;
  const retryCount = cfg.__retryCount || 0;
  if (retryCount >= 2) return false;

  const method = (cfg.method || 'get').toLowerCase();
  const url = cfg.url || '';
  const isSafeEndpoint =
    method === 'get' ||
    url.includes('/auth/login') ||
    url.includes('/auth/demo-accounts') ||
    url.includes('/health');

  if (!isSafeEndpoint) return false;

  const status = err.response?.status;
  return RETRYABLE_STATUSES.has(status) || err.code === 'ECONNABORTED' || !err.response;
}

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (isColdStartRetryable(err)) {
      err.config.__retryCount = (err.config.__retryCount || 0) + 1;
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return api.request(err.config);
    }
    if (err.response?.status === 401 && !err.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('meditrack_token');
      localStorage.removeItem('meditrack_user');
    }
    return Promise.reject(err);
  }
);

export const healthApi = {
  check: () => api.get('/health'),
};

export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  updateMe: (data) => api.patch('/auth/me', data),
  demoAccounts: () => api.get('/auth/demo-accounts'),
};

export const medApi = {
  list: (patientId) => api.get('/medications', { params: patientId ? { patient_id: patientId } : {} }),
  create: (data) => api.post('/medications', data),
  update: (id, data) => api.patch(`/medications/${id}`, data),
  remove: (id) => api.delete(`/medications/${id}`),
  refill: (id, data) => api.post(`/medications/${id}/refill`, data),
  inventory: (id) => api.get(`/medications/${id}/inventory`),
};

export const scheduleApi = {
  list: (patientId) => api.get('/schedules', { params: patientId ? { patient_id: patientId } : {} }),
  create: (data) => api.post('/schedules', data),
  update: (id, data) => api.patch(`/schedules/${id}`, data),
  remove: (id) => api.delete(`/schedules/${id}`),
  today: (patientId) => api.get('/schedules/today', { params: patientId ? { patient_id: patientId } : {} }),
  calendar: (view, targetDate, patientId) =>
    api.get('/schedules/calendar', {
      params: { view, target_date: targetDate, ...(patientId ? { patient_id: patientId } : {}) },
    }),
};

export const doseApi = {
  take: (id, data = {}) => api.post(`/doses/${id}/take`, data),
  skip: (id, data = {}) => api.post(`/doses/${id}/skip`, data),
  history: (params) => api.get('/doses/history', { params }),
  processMissed: () => api.post('/doses/process-missed'),
};

export const prescriptionApi = {
  list: () => api.get('/prescriptions'),
  upload: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/prescriptions/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  confirm: (id, data) => api.post(`/prescriptions/${id}/confirm`, data),
};

export const analyticsApi = {
  adherence: (patientId) => api.get('/analytics/adherence', { params: patientId ? { patient_id: patientId } : {} }),
  risk: (patientId) => api.get('/analytics/risk', { params: patientId ? { patient_id: patientId } : {} }),
  safety: (patientId) => api.get('/analytics/safety', { params: patientId ? { patient_id: patientId } : {} }),
  askAssistant: (question, language) => api.post('/analytics/assistant', { question, language }),
  downloadPdf: async (period = 'weekly', patientId = null) => {
    const res = await api.get('/analytics/report/pdf', {
      params: { period, ...(patientId ? { patient_id: patientId } : {}) },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `meditrack_${period}_report.pdf`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const caregiverApi = {
  invite: (data) => api.post('/caregivers/invite', data),
  links: () => api.get('/caregivers/links'),
  respond: (id, action) => api.post(`/caregivers/links/${id}/respond`, { action }),
  updatePrefs: (id, data) => api.patch(`/caregivers/links/${id}`, data),
  patients: () => api.get('/caregivers/patients'),
  alerts: () => api.get('/caregivers/alerts'),
  acknowledgeAlert: (id) => api.post(`/caregivers/alerts/${id}/acknowledge`),
  notifications: () => api.get('/notifications'),
  readNotification: (id) => api.post(`/notifications/${id}/read`),
};

export const adminApi = {
  stats: () => api.get('/admin/stats'),
  users: () => api.get('/admin/users'),
  updateUserStatus: (id, is_active) => api.patch(`/admin/users/${id}/status`, { is_active }),
  configs: () => api.get('/admin/configs'),
  updateConfig: (key, data) => api.put(`/admin/configs/${key}`, data),
  safetyCatalog: () => api.get('/admin/safety-catalog'),
  addSafetyEntry: (data) => api.post('/admin/safety-catalog', data),
  deleteSafetyEntry: (id) => api.delete(`/admin/safety-catalog/${id}`),
  logs: () => api.get('/admin/logs'),
};

export default api;
