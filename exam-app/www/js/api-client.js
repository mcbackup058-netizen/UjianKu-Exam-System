/**
 * ============================================
 * UjianKu API Client v2.0.0
 * ============================================
 * 
 * Connects to UjianKu API Server on VPS.
 * Replaces direct Firebase access with REST API calls.
 * 
 * Base URL: http://47.128.235.65/api
 */

const API = (() => {
  // ─── Configuration ──────────────────────────────────────────────────────────
  const BASE_URL = 'http://47.128.235.65/api';
  const WS_URL = 'ws://47.128.235.65/ws';

  // ─── State ──────────────────────────────────────────────────────────────────
  let authToken = null;
  let currentUser = null;
  let refreshTimer = null;

  // ─── HTTP Helper ────────────────────────────────────────────────────────────

  async function request(method, path, body = null) {
    const headers = { 'Content-Type': 'application/json' };
    
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    const options = {
      method,
      headers,
    };

    if (body && method !== 'GET') {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(`${BASE_URL}${path}`, options);
    const data = await response.json();

    if (!data.success) {
      const error = new Error(data.error || 'API Error');
      error.status = response.status;
      throw error;
    }

    return data.data;
  }

  // ─── Auth Methods ───────────────────────────────────────────────────────────

  /**
   * Admin login step 1: username + password
   * Returns: { requires2FA, tempToken } OR { token, user }
   */
  async function adminLogin(username, password) {
    const result = await request('POST', '/auth/admin-login', { username, password });
    
    if (result.requires2FA) {
      return result; // Need 2FA step
    }

    // Direct login (no 2FA)
    setSession(result.token, result.user);
    return result;
  }

  /**
   * Setup 2FA for admin (returns otpauth_url and secret)
   */
  async function setup2FA(tempToken) {
    return await request('POST', '/auth/setup-2fa', { tempToken });
  }

  /**
   * Verify 2FA code
   */
  async function verify2FA(tempToken, code) {
    const result = await request('POST', '/auth/verify-2fa', { tempToken, code });
    setSession(result.token, result.user);
    return result;
  }

  /**
   * QR Code login for pengawas/guru/siswa
   */
  async function verifyQRLogin(qrData) {
    const result = await request('POST', '/auth/verify-qr', { qrData });
    setSession(result.token, result.user);
    return result;
  }

  /**
   * Refresh session token
   */
  async function refreshToken() {
    try {
      const result = await request('POST', '/auth/refresh');
      authToken = result.token;
      saveSessionToStorage();
      return result.token;
    } catch (e) {
      clearSession();
      throw e;
    }
  }

  // ─── Session Management ─────────────────────────────────────────────────────

  function setSession(token, user) {
    authToken = token;
    currentUser = user;
    saveSessionToStorage();
    
    // Auto-refresh token every 23 hours
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => refreshToken(), 23 * 60 * 60 * 1000);
  }

  function clearSession() {
    authToken = null;
    currentUser = null;
    localStorage.removeItem('ujianku_token');
    localStorage.removeItem('ujianku_user');
    if (refreshTimer) clearInterval(refreshTimer);
  }

  function saveSessionToStorage() {
    if (authToken) localStorage.setItem('ujianku_token', authToken);
    if (currentUser) localStorage.setItem('ujianku_user', JSON.stringify(currentUser));
  }

  function loadSessionFromStorage() {
    authToken = localStorage.getItem('ujianku_token');
    const userStr = localStorage.getItem('ujianku_user');
    if (userStr) {
      try {
        currentUser = JSON.parse(userStr);
      } catch {
        currentUser = null;
      }
    }
    
    if (authToken && currentUser) {
      refreshTimer = setInterval(() => refreshToken(), 23 * 60 * 60 * 1000);
      return true;
    }
    return false;
  }

  // ─── User Methods ───────────────────────────────────────────────────────────

  async function getUsers() {
    return await request('GET', '/users');
  }

  async function createUser(userData) {
    return await request('POST', '/users', userData);
  }

  async function getUser(userId) {
    return await request('GET', `/users/${userId}`);
  }

  async function updateUser(userId, updates) {
    return await request('PUT', `/users/${userId}`, updates);
  }

  async function deleteUser(userId) {
    return await request('DELETE', `/users/${userId}`);
  }

  async function regenerateQR(userId) {
    return await request('POST', `/users/${userId}/regenerate-qr`);
  }

  // ─── Exam Methods ───────────────────────────────────────────────────────────

  async function getExams(params = {}) {
    const query = new URLSearchParams(params).toString();
    return await request('GET', `/exams${query ? '?' + query : ''}`);
  }

  async function getExam(examId) {
    return await request('GET', `/exams/${examId}`);
  }

  async function createExam(examData) {
    return await request('POST', '/exams', examData);
  }

  async function updateExam(examId, updates) {
    return await request('PUT', `/exams/${examId}`, updates);
  }

  async function deleteExam(examId) {
    return await request('DELETE', `/exams/${examId}`);
  }

  async function publishExam(examId) {
    return await request('POST', `/exams/${examId}/publish`);
  }

  async function startExam(examId) {
    return await request('POST', `/exams/${examId}/start`);
  }

  async function endExam(examId, sessionId) {
    return await request('POST', `/exams/${examId}/end`, { sessionId });
  }

  async function submitExam(examId, sessionId, answers) {
    return await request('POST', `/exams/${examId}/submit`, { sessionId, answers });
  }

  async function reportLocation(examId, sessionId, lat, lng, accuracy) {
    return await request('POST', `/exams/${examId}/location`, { sessionId, lat, lng, accuracy });
  }

  // ─── Session Methods ────────────────────────────────────────────────────────

  async function getExamSessions(examId) {
    return await request('GET', `/sessions/${examId}`);
  }

  async function getSessionStudents(examId, sessionId) {
    return await request('GET', `/sessions/${examId}/students?sessionId=${sessionId}`);
  }

  async function joinExam(examId, sessionId, deviceInfo = {}) {
    return await request('POST', `/exams/${examId}/sessions/${sessionId}/join`, { deviceInfo });
  }

  // ─── Proctoring Methods ─────────────────────────────────────────────────────

  async function logViolation(examId, sessionId, violationData) {
    return await request('POST', `/exams/${examId}/sessions/${sessionId}/violations`, violationData);
  }

  async function getSessionViolations(examId, sessionId) {
    return await request('GET', `/exams/${examId}/sessions/${sessionId}/violations`);
  }

  async function uploadSelfie(examId, sessionId, imageBase64) {
    return await request('POST', `/exams/${examId}/sessions/${sessionId}/selfie`, { image: imageBase64 });
  }

  async function sendDeviceReport(examId, sessionId, report) {
    return await request('POST', `/exams/${examId}/sessions/${sessionId}/device-report`, report);
  }

  async function logProctorEvent(examId, sessionId, eventType, data = {}) {
    return await request('POST', `/exams/${examId}/sessions/${sessionId}/proctor`, { eventType, data });
  }

  // ─── Analytics Methods ──────────────────────────────────────────────────────

  async function getDashboard() {
    return await request('GET', '/analytics/dashboard');
  }

  async function getExamResults(examId) {
    return await request('GET', `/analytics/exams/${examId}/results`);
  }

  async function getUserActivity(uid) {
    return await request('GET', `/analytics/users/${uid}/activity`);
  }

  async function getSystemAnalytics() {
    return await request('GET', '/analytics/system');
  }

  // ─── Settings Methods ───────────────────────────────────────────────────────

  async function getSettings() {
    return await request('GET', '/settings');
  }

  async function updateSettings(settings) {
    return await request('PUT', '/settings', settings);
  }

  // ─── Health Check ───────────────────────────────────────────────────────────

  async function healthCheck() {
    return await request('GET', '/health');
  }

  // ─── WebSocket Connection ───────────────────────────────────────────────────

  function connectWebSocket(onMessage) {
    const ws = new WebSocket(WS_URL);
    
    ws.onopen = () => {
      console.log('[WS] Connected');
      // Authenticate
      if (authToken) {
        ws.send(JSON.stringify({ type: 'authenticate', token: authToken }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (onMessage) onMessage(data);
      } catch (e) {
        console.error('[WS] Parse error:', e);
      }
    };

    ws.onerror = (error) => {
      console.error('[WS] Error:', error);
    };

    ws.onclose = () => {
      console.log('[WS] Disconnected');
      // Auto-reconnect after 5 seconds
      setTimeout(() => connectWebSocket(onMessage), 5000);
    };

    return ws;
  }

  function subscribeSession(ws, sessionId) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'subscribe_session', sessionId }));
    }
  }

  // ─── Public API ─────────────────────────────────────────────────────────────

  return {
    // Config
    BASE_URL,
    WS_URL,

    // State
    get token() { return authToken; },
    get user() { return currentUser; },
    get isAuthenticated() { return !!authToken && !!currentUser; },

    // Auth
    adminLogin,
    setup2FA,
    verify2FA,
    verifyQRLogin,
    refreshToken,

    // Session
    setSession,
    clearSession,
    loadSessionFromStorage,

    // Users
    getUsers,
    createUser,
    getUser,
    updateUser,
    deleteUser,
    regenerateQR,

    // Exams
    getExams,
    getExam,
    createExam,
    updateExam,
    deleteExam,
    publishExam,
    startExam,
    endExam,
    submitExam,
    reportLocation,

    // Sessions
    getExamSessions,
    getSessionStudents,
    joinExam,

    // Proctoring
    logViolation,
    getSessionViolations,
    uploadSelfie,
    sendDeviceReport,
    logProctorEvent,

    // Analytics
    getDashboard,
    getExamResults,
    getUserActivity,
    getSystemAnalytics,

    // Settings
    getSettings,
    updateSettings,

    // Health
    healthCheck,

    // WebSocket
    connectWebSocket,
    subscribeSession,

    // Raw request
    request,
  };
})();
