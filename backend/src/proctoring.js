/**
 * Proctoring & Violation Logs Module
 * 
 * Tracks and manages exam violations:
 * - Screen capture violations (screenshot taken during exam)
 * - App switch violations (left exam app)
 * - Device integrity violations (emulator, root, VPN detected)
 * - Face detection violations (no face detected / multiple faces)
 * - Location violations (outside allowed area)
 */

const {
  firebaseGet, firebasePush, firebaseUpdate, firebaseSet,
} = require('./firebase');

// Violation types and severity levels
const VIOLATION_TYPES = {
  SCREEN_CAPTURE: { code: 'SCREEN_CAPTURE', severity: 'high', label: 'Screenshot Detected' },
  APP_SWITCH: { code: 'APP_SWITCH', severity: 'high', label: 'App Switch Detected' },
  EMULATOR: { code: 'EMULATOR', severity: 'critical', label: 'Emulator Detected' },
  ROOTED: { code: 'ROOTED', severity: 'critical', label: 'Rooted Device Detected' },
  VPN_ACTIVE: { code: 'VPN_ACTIVE', severity: 'high', label: 'VPN Detected' },
  NO_FACE: { code: 'NO_FACE', severity: 'medium', label: 'No Face Detected' },
  MULTIPLE_FACES: { code: 'MULTIPLE_FACES', severity: 'high', label: 'Multiple Faces Detected' },
  LOCATION_OUTSIDE: { code: 'LOCATION_OUTSIDE', severity: 'medium', label: 'Outside Allowed Location' },
  SCREEN_PINNING_BROKEN: { code: 'SCREEN_PINNING_BROKEN', severity: 'critical', label: 'Screen Pinning Broken' },
  DEBUG_MODE: { code: 'DEBUG_MODE', severity: 'high', label: 'Debug Mode Detected' },
  NETWORK_CHANGE: { code: 'NETWORK_CHANGE', severity: 'low', label: 'Network Changed' },
  SUSPICIOUS_ACTIVITY: { code: 'SUSPICIOUS_ACTIVITY', severity: 'medium', label: 'Suspicious Activity' },
};

/**
 * Log a violation event.
 */
async function logViolation(examId, sessionId, uid, violationData) {
  const {
    type, // violation code string
    details = '',
    screenshot = null, // base64 encoded
    metadata = {},
  } = violationData;

  const violationType = Object.values(VIOLATION_TYPES).find(v => v.code === type);
  if (!violationType) {
    throw new Error(`Unknown violation type: ${type}`);
  }

  // Get current violation count
  const violationPath = `/sessions/${examId}/${sessionId}/students/${uid}/violations`;
  const existingViolations = await firebaseGet(violationPath);
  const violationCount = existingViolations ? Object.keys(existingViolations).length : 0;

  const violation = {
    id: `vio_${Date.now()}`,
    type: violationType.code,
    severity: violationType.severity,
    label: violationType.label,
    details,
    screenshot: screenshot ? `data:image/jpeg;base64,${screenshot}` : null,
    metadata,
    timestamp: new Date().toISOString(),
    count: violationCount + 1,
  };

  await firebasePush(violationPath, violation);

  // Update student violation summary
  await firebaseUpdate(
    `/sessions/${examId}/${sessionId}/students/${uid}`,
    {
      violationCount: violationCount + 1,
      lastViolation: violation,
      lastViolationAt: new Date().toISOString(),
    }
  );

  // Check auto-submit threshold
  const settings = await firebaseGet('/settings/system');
  const maxViolations = settings?.maxViolation || 3;

  if (violationCount + 1 >= maxViolations && settings?.autoSubmit) {
    console.log(`[Proctor] Auto-submit triggered for student ${uid} (violations: ${violationCount + 1})`);
    // Mark student as auto-submitted
    await firebaseUpdate(
      `/sessions/${examId}/${sessionId}/students/${uid}`,
      { autoSubmitted: true, autoSubmittedAt: new Date().toISOString() }
    );
    violation.autoSubmitted = true;
  }

  console.log(`[Proctor] Violation: ${type} for student ${uid} in session ${sessionId}`);
  return violation;
}

/**
 * Get violation logs for a session.
 */
async function getSessionViolations(examId, sessionId) {
  const session = await firebaseGet(`/sessions/${examId}/${sessionId}`);
  if (!session) {
    throw new Error('Session not found');
  }

  const students = session.students || {};
  const violations = [];

  for (const [uid, studentData] of Object.entries(students)) {
    if (studentData.violations) {
      for (const vio of Object.values(studentData.violations)) {
        violations.push({ ...vio, studentUid: uid, studentName: studentData.name });
      }
    }
  }

  // Sort by timestamp descending
  violations.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  return violations;
}

/**
 * Get violation summary for a student.
 */
async function getStudentViolations(examId, sessionId, uid) {
  const studentData = await firebaseGet(`/sessions/${examId}/${sessionId}/students/${uid}`);
  if (!studentData) {
    throw new Error('Student not found in session');
  }

  return {
    violationCount: studentData.violationCount || 0,
    violations: studentData.violations ? Object.values(studentData.violations) : [],
    lastViolation: studentData.lastViolation || null,
    autoSubmitted: studentData.autoSubmitted || false,
  };
}

/**
 * Log a proctoring event (heartbeats, selfie captures, etc.)
 */
async function logProctorEvent(examId, sessionId, uid, eventType, data = {}) {
  const event = {
    type: eventType,
    data,
    timestamp: new Date().toISOString(),
  };

  const eventPath = `/sessions/${examId}/${sessionId}/students/${uid}/proctorLogs`;
  await firebasePush(eventPath, event);

  return event;
}

/**
 * Save selfie capture during exam.
 */
async function saveSelfie(examId, sessionId, uid, selfieBase64) {
  const selfie = {
    image: `data:image/jpeg;base64,${selfieBase64}`,
    timestamp: new Date().toISOString(),
  };

  const selfiePath = `/sessions/${examId}/${sessionId}/students/${uid}/selfies`;
  await firebasePush(selfiePath, selfie);

  return { success: true, timestamp: selfie.timestamp };
}

/**
 * Get all proctoring logs for a session.
 */
async function getSessionProctorLogs(examId, sessionId) {
  const session = await firebaseGet(`/sessions/${examId}/${sessionId}`);
  if (!session) {
    throw new Error('Session not found');
  }

  const students = session.students || {};
  const logs = [];

  for (const [uid, studentData] of Object.entries(students)) {
    if (studentData.proctorLogs) {
      for (const log of Object.values(studentData.proctorLogs)) {
        logs.push({ ...log, studentUid: uid, studentName: studentData.name });
      }
    }
  }

  logs.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  return logs;
}

/**
 * Save a device integrity report.
 */
async function saveDeviceReport(examId, sessionId, uid, report) {
  const deviceReport = {
    ...report,
    timestamp: new Date().toISOString(),
  };

  await firebaseUpdate(
    `/sessions/${examId}/${sessionId}/students/${uid}`,
    { deviceReport }
  );

  return { success: true };
}

module.exports = {
  VIOLATION_TYPES,
  logViolation,
  getSessionViolations,
  getStudentViolations,
  logProctorEvent,
  saveSelfie,
  getSessionProctorLogs,
  saveDeviceReport,
};
