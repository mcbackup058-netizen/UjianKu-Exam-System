/**
 * UjianKu API Server v2.0.0
 * 
 * Main Express server with all routes, WebSocket support,
 * proctoring, analytics, and real-time monitoring.
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const http = require('http');
const path = require('path');

// Modules
const { initDefaultAdmin, authenticateRequest, requireAdmin, requireRoles } = require('./auth');
const { generateQRToken, generateUserId } = require('./qr');
const {
  listExams, getExam, createExam, updateExam, deleteExam, publishExam,
  startExamSession, endExamSession, getExamSessions, getSessionStudents,
  submitExamAnswers, reportLocation,
} = require('./exam');
const {
  logViolation, getSessionViolations, getStudentViolations,
  logProctorEvent, saveSelfie, getSessionProctorLogs, saveDeviceReport, VIOLATION_TYPES,
} = require('./proctoring');
const { getDashboardOverview, getExamResults, getUserActivity, getSystemAnalytics } = require('./analytics');
const wsModule = require('./websocket');
const initializeWebSocket = wsModule.initializeWebSocket;
const broadcastStudentJoined = wsModule.broadcastStudentJoined;
const broadcastStudentSubmitted = wsModule.broadcastStudentSubmitted;
const broadcastViolation = wsModule.broadcastViolation;
const broadcastLocationUpdate = wsModule.broadcastLocationUpdate;
const broadcastSessionEnded = wsModule.broadcastSessionEnded;
const broadcastToMonitors = wsModule.broadcastToMonitors;
const getWSStats = wsModule.getStats;

const app = express();
const PORT = process.env.PORT || 3000;
const VERSION = process.env.API_VERSION || '2.0.0';

// ─── Middleware ────────────────────────────────────────────────────────────────

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));
app.use(cors({
  origin: process.env.CORS_ORIGINS === '*' ? '*' : process.env.CORS_ORIGINS?.split(','),
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '10mb' })); // 10mb for selfie uploads
app.use(morgan('combined'));

// Rate limiting
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: { success: false, error: 'Rate limit exceeded. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Stricter rate limit for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { success: false, error: 'Too many auth attempts. Try again later.' },
});
app.use('/api/auth/', authLimiter);

// ─── Response Helpers ─────────────────────────────────────────────────────────

function success(data, status = 200) {
  return res => res.status(status).json({ success: true, data });
}

function error(message, status = 400) {
  return res => res.status(status).json({ success: false, error: message });
}

function wrap(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res, next);
    } catch (err) {
      console.error(`[Error] ${req.method} ${req.path}:`, err.message);
      const status = err.message.includes('not found') ? 404 :
                     err.message.includes('denied') || err.message.includes('required') ? 403 : 500;
      res.status(status).json({
        success: false,
        error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
      });
    }
  };
}

// ─── Health Check ─────────────────────────────────────────────────────────────

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: VERSION,
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      websocket: getWSStats ? getWSStats() : null,
    },
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// AUTH ROUTES
// ═══════════════════════════════════════════════════════════════════════════════

app.post('/api/auth/admin-login', wrap(async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ success: false, error: 'Username and password are required' });
  }
  const result = await require('./auth').adminLogin(username, password);
  res.json({ success: true, data: result });
}));

app.post('/api/auth/setup-2fa', wrap(async (req, res) => {
  const { tempToken } = req.body;
  if (!tempToken) {
    return res.status(400).json({ success: false, error: 'tempToken is required' });
  }
  const result = await require('./auth').setup2FA(tempToken);
  res.json({ success: true, data: result });
}));

app.post('/api/auth/verify-2fa', wrap(async (req, res) => {
  const { tempToken, code } = req.body;
  if (!tempToken || !code) {
    return res.status(400).json({ success: false, error: 'tempToken and code are required' });
  }
  const result = await require('./auth').verify2FA(tempToken, code);
  res.json({ success: true, data: result });
}));

app.post('/api/auth/verify-qr', wrap(async (req, res) => {
  const { qrData } = req.body;
  if (!qrData) {
    return res.status(400).json({ success: false, error: 'qrData is required' });
  }
  const result = await require('./auth').verifyQRLogin(qrData);
  res.json({ success: true, data: result });
}));

app.post('/api/auth/refresh', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) {
    return res.status(401).json({ success: false, error: auth.error });
  }
  const newToken = require('./auth').createSessionJWT(auth.user);
  res.json({ success: true, data: { token: newToken } });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// USER ROUTES
// ═══════════════════════════════════════════════════════════════════════════════

app.get('/api/users', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const users = await require('./firebase').firebaseGet('/users');
  res.json({ success: true, data: users ? Object.values(users) : [] });
}));

app.post('/api/users', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const { name, role, school, kelas } = req.body;
  if (!name || !role) {
    return res.status(400).json({ success: false, error: 'Name and role are required' });
  }
  if (!['siswa', 'pengawas', 'guru'].includes(role)) {
    return res.status(400).json({ success: false, error: 'Invalid role. Must be: siswa, pengawas, or guru' });
  }

  const uid = generateUserId(role);
  const now = new Date().toISOString();

  const user = {
    uid, name, role,
    school: school || '',
    kelas: kelas || '',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };

  const qrToken = generateQRToken({ uid, role, name, school: user.school, kelas: user.kelas });
  user.qrToken = qrToken;

  await require('./firebase').firebaseSet(`/users/${uid}`, user);
  res.json({ success: true, data: user });
}));

app.get('/api/users/:id', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  if (auth.user.role !== 'admin' && auth.user.uid !== req.params.id) {
    return res.status(403).json({ success: false, error: 'Access denied' });
  }

  const user = await require('./firebase').firebaseGet(`/users/${req.params.id}`);
  if (!user) return res.status(404).json({ success: false, error: 'User not found' });
  res.json({ success: true, data: user });
}));

app.put('/api/users/:id', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const { name, school, kelas, status } = req.body;
  const existing = await require('./firebase').firebaseGet(`/users/${req.params.id}`);
  if (!existing) return res.status(404).json({ success: false, error: 'User not found' });

  const updates = { updatedAt: new Date().toISOString() };
  if (name !== undefined) updates.name = name;
  if (school !== undefined) updates.school = school;
  if (kelas !== undefined) updates.kelas = kelas;
  if (status !== undefined) updates.status = status;

  const updated = { ...existing, ...updates };
  await require('./firebase').firebaseSet(`/users/${req.params.id}`, updated);
  res.json({ success: true, data: updated });
}));

app.delete('/api/users/:id', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const existing = await require('./firebase').firebaseGet(`/users/${req.params.id}`);
  if (!existing) return res.status(404).json({ success: false, error: 'User not found' });

  await require('./firebase').firebaseDelete(`/users/${req.params.id}`);
  res.json({ success: true, data: { success: true } });
}));

app.post('/api/users/:id/regenerate-qr', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const existing = await require('./firebase').firebaseGet(`/users/${req.params.id}`);
  if (!existing) return res.status(404).json({ success: false, error: 'User not found' });

  const qrToken = generateQRToken({
    uid: existing.uid, role: existing.role, name: existing.name,
    school: existing.school, kelas: existing.kelas,
  });

  await require('./firebase').firebaseUpdate(`/users/${req.params.id}`, {
    qrToken, updatedAt: new Date().toISOString(),
  });

  res.json({ success: true, data: { uid: existing.uid, qrToken } });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// EXAM ROUTES
// ═══════════════════════════════════════════════════════════════════════════════

app.get('/api/exams', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  const status = req.query.status;
  const createdBy = auth.user.role === 'admin' ? req.query.createdBy : auth.user.uid;
  const exams = await listExams({ status, createdBy });
  res.json({ success: true, data: exams });
}));

app.post('/api/exams', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const exam = await createExam(req.body, auth.user.uid);
  res.json({ success: true, data: exam });
}));

app.get('/api/exams/:id', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  const exam = await getExam(req.params.id);
  res.json({ success: true, data: exam });
}));

app.put('/api/exams/:id', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const exam = await updateExam(req.params.id, req.body);
  res.json({ success: true, data: exam });
}));

app.delete('/api/exams/:id', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const result = await deleteExam(req.params.id);
  res.json({ success: true, data: result });
}));

app.post('/api/exams/:id/publish', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const exam = await publishExam(req.params.id);
  res.json({ success: true, data: exam });
}));

app.post('/api/exams/:id/start', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru', 'pengawas']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const result = await startExamSession(req.params.id);
  res.json({ success: true, data: result });
}));

app.post('/api/exams/:id/end', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru', 'pengawas']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const { sessionId } = req.body;
  if (!sessionId) return res.status(400).json({ success: false, error: 'sessionId is required' });

  const result = await endExamSession(req.params.id, sessionId);
  broadcastSessionEnded(sessionId, req.params.id);
  res.json({ success: true, data: result });
}));

app.post('/api/exams/:id/submit', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['siswa']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const { sessionId, answers } = req.body;
  if (!sessionId || !answers) return res.status(400).json({ success: false, error: 'sessionId and answers are required' });

  const result = await submitExamAnswers(req.params.id, sessionId, auth.user.uid, answers);
  broadcastStudentSubmitted(sessionId, auth.user.uid, req.params.id);
  res.json({ success: true, data: result });
}));

app.post('/api/exams/:id/location', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['siswa']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const { sessionId, lat, lng, accuracy } = req.body;
  if (!sessionId || lat === undefined || lng === undefined) {
    return res.status(400).json({ success: false, error: 'sessionId, lat, and lng are required' });
  }

  const result = await reportLocation(req.params.id, sessionId, auth.user.uid, { lat, lng, accuracy });
  broadcastLocationUpdate(sessionId, auth.user.uid, { lat, lng, accuracy });
  res.json({ success: true, data: result });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// SESSION ROUTES
// ═══════════════════════════════════════════════════════════════════════════════

app.get('/api/sessions/:examId', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru', 'pengawas']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const sessions = await getExamSessions(req.params.examId);
  res.json({ success: true, data: sessions });
}));

app.get('/api/sessions/:examId/students', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru', 'pengawas']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const sessionId = req.query.sessionId;
  if (!sessionId) return res.status(400).json({ success: false, error: 'sessionId query parameter is required' });

  const students = await getSessionStudents(req.params.examId, sessionId);
  res.json({ success: true, data: students });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// PROCTORING ROUTES (NEW)
// ═══════════════════════════════════════════════════════════════════════════════

// Log a violation
app.post('/api/exams/:examId/sessions/:sessionId/violations', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  // Only students can report their own violations, or admin/pengawas can report for any student
  let uid = req.body.uid || auth.user.uid;
  if (auth.user.role !== 'admin' && auth.user.role !== 'pengawas') {
    uid = auth.user.uid;
  }

  const violation = await logViolation(req.params.examId, req.params.sessionId, uid, req.body);
  broadcastViolation(req.params.sessionId, violation, uid);
  res.json({ success: true, data: violation });
}));

// Get violations for a session
app.get('/api/exams/:examId/sessions/:sessionId/violations', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'pengawas', 'guru']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const violations = await getSessionViolations(req.params.examId, req.params.sessionId);
  res.json({ success: true, data: violations });
}));

// Get violations for a specific student
app.get('/api/exams/:examId/sessions/:sessionId/violations/:uid', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  if (auth.user.role !== 'admin' && auth.user.role !== 'pengawas' && auth.user.uid !== req.params.uid) {
    return res.status(403).json({ success: false, error: 'Access denied' });
  }

  const violations = await getStudentViolations(req.params.examId, req.params.sessionId, req.params.uid);
  res.json({ success: true, data: violations });
}));

// Log proctoring event (heartbeat, selfie trigger, etc.)
app.post('/api/exams/:examId/sessions/:sessionId/proctor', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  const { eventType, data } = req.body;
  const event = await logProctorEvent(req.params.examId, req.params.sessionId, auth.user.uid, eventType, data);
  res.json({ success: true, data: event });
}));

// Upload selfie
app.post('/api/exams/:examId/sessions/:sessionId/selfie', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  const { image } = req.body;
  if (!image) return res.status(400).json({ success: false, error: 'image is required' });

  const result = await saveSelfie(req.params.examId, req.params.sessionId, auth.user.uid, image);
  res.json({ success: true, data: result });
}));

// Get proctor logs for a session
app.get('/api/exams/:examId/sessions/:sessionId/proctor-logs', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'pengawas', 'guru']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const logs = await getSessionProctorLogs(req.params.examId, req.params.sessionId);
  res.json({ success: true, data: logs });
}));

// Save device integrity report
app.post('/api/exams/:examId/sessions/:sessionId/device-report', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  const result = await saveDeviceReport(req.params.examId, req.params.sessionId, auth.user.uid, req.body);
  res.json({ success: true, data: result });
}));

// Get available violation types
app.get('/api/proctoring/violation-types', wrap(async (req, res) => {
  res.json({ success: true, data: Object.values(VIOLATION_TYPES) });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// ANALYTICS ROUTES (NEW)
// ═══════════════════════════════════════════════════════════════════════════════

// Dashboard overview
app.get('/api/analytics/dashboard', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const overview = await getDashboardOverview();
  res.json({ success: true, data: overview });
}));

// Exam results with scoring
app.get('/api/analytics/exams/:examId/results', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['admin', 'guru', 'pengawas']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const results = await getExamResults(req.params.examId);
  res.json({ success: true, data: results });
}));

// User activity history
app.get('/api/analytics/users/:uid/activity', wrap(async (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.valid) return res.status(401).json({ success: false, error: auth.error });

  if (auth.user.role !== 'admin' && auth.user.uid !== req.params.uid) {
    return res.status(403).json({ success: false, error: 'Access denied' });
  }

  const activity = await getUserActivity(req.params.uid);
  res.json({ success: true, data: activity });
}));

// System-wide analytics
app.get('/api/analytics/system', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const analytics = await getSystemAnalytics();
  res.json({ success: true, data: analytics });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// SETTINGS ROUTES (NEW)
// ═══════════════════════════════════════════════════════════════════════════════

app.get('/api/settings', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const settings = await require('./firebase').firebaseGet('/settings');
  res.json({ success: true, data: settings || {} });
}));

app.put('/api/settings', wrap(async (req, res) => {
  const auth = requireAdmin(authenticateRequest(req));
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  await require('./firebase').firebaseUpdate('/settings', {
    system: req.body,
    updatedAt: new Date().toISOString(),
  });
  res.json({ success: true, data: req.body });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// Student Join Exam (NEW)
// ═══════════════════════════════════════════════════════════════════════════════

app.post('/api/exams/:examId/sessions/:sessionId/join', wrap(async (req, res) => {
  const auth = requireRoles(authenticateRequest(req), ['siswa']);
  if (!auth.allowed) return res.status(auth.status).json({ success: false, error: auth.error });

  const session = await require('./firebase').firebaseGet(`/sessions/${req.params.examId}/${req.params.sessionId}`);
  if (!session) return res.status(404).json({ success: false, error: 'Session not found' });
  if (session.status !== 'active') return res.status(400).json({ success: false, error: 'Session is not active' });

  // Register student in session
  const studentData = {
    uid: auth.user.uid,
    name: auth.user.name,
    joinedAt: new Date().toISOString(),
    deviceInfo: req.body.deviceInfo || {},
  };

  await require('./firebase').firebaseUpdate(
    `/sessions/${req.params.examId}/${req.params.sessionId}/students/${auth.user.uid}`,
    studentData
  );

  broadcastStudentJoined(req.params.sessionId, studentData);
  res.json({ success: true, data: studentData });
}));

// ─── 404 Handler ──────────────────────────────────────────────────────────────

app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: 'Not Found' });
});

// ─── Start Server ─────────────────────────────────────────────────────────────

async function start() {
  // Validate required environment variables
  const required = ['JWT_SECRET', 'QR_SECRET', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'];
  const missing = required.filter(key => !process.env[key] || process.env[key].includes('REPLACE_WITH'));

  if (missing.length > 0) {
    console.warn(`[WARN] Missing environment variables: ${missing.join(', ')}`);
    console.warn('[WARN] Server will start in DEMO mode (Firebase operations disabled)');
  } else {
    // Initialize default admin
    await initDefaultAdmin();
  }

  // Create HTTP server
  const server = http.createServer(app);

  // Initialize WebSocket
  initializeWebSocket(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('╔══════════════════════════════════════════════════╗');
    console.log('║         UjianKu API Server v2.0.0              ║');
    console.log('╠══════════════════════════════════════════════════╣');
    console.log(`║  HTTP:    http://0.0.0.0:${PORT}               ║`);
    console.log('║  WebSocket: ws://0.0.0.0:3000/ws              ║');
    console.log(`║  Env:     ${process.env.NODE_ENV || 'development'}                            ║`);
    console.log(`║  Firebase: ${process.env.FIREBASE_PROJECT_ID}                    ║`);
    console.log('╚══════════════════════════════════════════════════╝');
    console.log('');
  });
}

start().catch(err => {
  console.error('[FATAL] Failed to start server:', err);
  process.exit(1);
});

module.exports = app;
