/**
 * Exam Management Module
 * 
 * CRUD for exams, sessions, submissions, location tracking.
 */

const crypto = require('crypto');
const {
  firebaseGet, firebaseSet, firebasePush, firebaseUpdate, firebaseDelete,
} = require('./firebase');
const { generateExamId, generateSessionId } = require('./qr');

// ─── Exam CRUD ────────────────────────────────────────────────────────────────

async function listExams({ status, createdBy } = {}) {
  const exams = await firebaseGet('/exams');
  if (!exams) return [];

  let result = Object.values(exams);

  if (status) {
    result = result.filter(e => e.status === status);
  }
  if (createdBy) {
    result = result.filter(e => e.createdBy === createdBy);
  }

  result.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return result;
}

async function getExam(examId) {
  const exam = await firebaseGet(`/exams/${examId}`);
  if (!exam) {
    throw new Error('Exam not found');
  }
  return exam;
}

async function createExam(examData, createdBy) {
  const examId = generateExamId();
  const now = new Date().toISOString();

  const exam = {
    id: examId,
    title: examData.title,
    subject: examData.subject || '',
    description: examData.description || '',
    duration: examData.duration || 60,
    totalQuestions: examData.questions?.length || 0,
    questions: examData.questions || [],
    createdBy,
    status: 'draft',
    allowedLocations: examData.allowedLocations || [],
    schedule: examData.schedule || null,
    createdAt: now,
    updatedAt: now,
  };

  await firebaseSet(`/exams/${examId}`, exam);

  console.log(`[Exam] Created: ${examId} by ${createdBy}`);
  return exam;
}

async function updateExam(examId, updates) {
  const existing = await getExam(examId);

  // Prevent updating immutable fields
  delete updates.id;
  delete updates.createdBy;
  delete updates.createdAt;

  if (updates.questions) {
    updates.totalQuestions = updates.questions.length;
    updates.questions = updates.questions.map((q, i) => ({
      ...q,
      id: q.id || `q_${i + 1}`,
    }));
  }

  updates.updatedAt = new Date().toISOString();
  const updated = { ...existing, ...updates };

  await firebaseSet(`/exams/${examId}`, updated);

  console.log(`[Exam] Updated: ${examId}`);
  return updated;
}

async function deleteExam(examId) {
  const existing = await getExam(examId);

  if (existing.status === 'active') {
    throw new Error('Cannot delete an active exam');
  }

  await firebaseDelete(`/exams/${examId}`);

  // Clean up sessions
  const sessions = await firebaseGet(`/sessions/${examId}`);
  if (sessions) {
    for (const sessionId of Object.keys(sessions)) {
      await firebaseDelete(`/sessions/${examId}/${sessionId}`);
    }
  }

  console.log(`[Exam] Deleted: ${examId}`);
  return { success: true };
}

async function publishExam(examId) {
  const exam = await getExam(examId);
  if (exam.status !== 'draft') {
    throw new Error('Only draft exams can be published');
  }

  return updateExam(examId, { status: 'published' });
}

// ─── Exam Sessions ────────────────────────────────────────────────────────────

async function startExamSession(examId) {
  const exam = await getExam(examId);
  if (exam.status !== 'published') {
    throw new Error('Only published exams can be started');
  }

  const sessionId = generateSessionId();
  const now = new Date().toISOString();

  const session = {
    id: sessionId,
    examId,
    startedAt: now,
    endedAt: null,
    status: 'active',
    students: {},
  };

  await firebaseSet(`/sessions/${examId}/${sessionId}`, session);
  await firebaseUpdate(`/exams/${examId}`, { status: 'active' });

  console.log(`[Session] Started: ${sessionId} for exam ${examId}`);
  return { session, exam };
}

async function endExamSession(examId, sessionId) {
  const session = await firebaseGet(`/sessions/${examId}/${sessionId}`);
  if (!session) {
    throw new Error('Session not found');
  }

  if (session.status !== 'active') {
    throw new Error('Session is not active');
  }

  const now = new Date().toISOString();
  await firebaseUpdate(`/sessions/${examId}/${sessionId}`, {
    status: 'completed',
    endedAt: now,
  });

  // Check if all sessions completed
  const allSessions = await firebaseGet(`/sessions/${examId}`);
  if (allSessions) {
    const allCompleted = Object.values(allSessions).every(s => s.status === 'completed');
    if (allCompleted) {
      await firebaseUpdate(`/exams/${examId}`, { status: 'completed' });
    }
  }

  console.log(`[Session] Ended: ${sessionId} for exam ${examId}`);
  return { success: true };
}

async function getExamSessions(examId) {
  const sessions = await firebaseGet(`/sessions/${examId}`);
  if (!sessions) return [];
  return Object.values(sessions).filter(s => s.status === 'active');
}

async function getSessionStudents(examId, sessionId) {
  const session = await firebaseGet(`/sessions/${examId}/${sessionId}`);
  if (!session) {
    throw new Error('Session not found');
  }
  return session.students || {};
}

// ─── Student Submission ──────────────────────────────────────────────────────

async function encryptAnswers(answers, encryptionKey) {
  const iv = crypto.randomBytes(12);
  const key = Buffer.from(encryptionKey, 'hex');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let ciphertext = cipher.update(JSON.stringify(answers), 'utf8');
  ciphertext = Buffer.concat([ciphertext, cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    iv: iv.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

async function submitExamAnswers(examId, sessionId, uid, answers) {
  const session = await firebaseGet(`/sessions/${examId}/${sessionId}`);
  if (!session) {
    throw new Error('Session not found');
  }

  if (session.status !== 'active') {
    throw new Error('Session is not active');
  }

  if (session.students?.[uid]?.submittedAt) {
    throw new Error('Answers already submitted');
  }

  const now = new Date().toISOString();
  const submissionData = {
    submittedAt: now,
    answers,
  };

  // Optional: encrypt answers
  const encKey = process.env.ANSWER_ENCRYPTION_KEY;
  if (encKey) {
    submissionData.encrypted = await encryptAnswers(answers, encKey);
  }

  const studentPath = `/sessions/${examId}/${sessionId}/students/${uid}`;
  await firebaseUpdate(studentPath, {
    ...session.students?.[uid],
    ...submissionData,
  });

  console.log(`[Submit] exam=${examId} session=${sessionId} student=${uid}`);
  return { success: true, submittedAt: now };
}

// ─── Location Tracking ───────────────────────────────────────────────────────

async function reportLocation(examId, sessionId, uid, location) {
  const session = await firebaseGet(`/sessions/${examId}/${sessionId}`);
  if (!session) {
    throw new Error('Session not found');
  }

  if (session.status !== 'active') {
    throw new Error('Session is not active');
  }

  const locationRecord = {
    lat: location.lat,
    lng: location.lng,
    accuracy: location.accuracy || null,
    timestamp: new Date().toISOString(),
  };

  // Push to location history
  const locationPath = `/sessions/${examId}/${sessionId}/students/${uid}/locations`;
  await firebasePush(locationPath, locationRecord);

  // Update last location
  await firebaseUpdate(
    `/sessions/${examId}/${sessionId}/students/${uid}`,
    { lastLocation: locationRecord }
  );

  return { success: true };
}

module.exports = {
  listExams,
  getExam,
  createExam,
  updateExam,
  deleteExam,
  publishExam,
  startExamSession,
  endExamSession,
  getExamSessions,
  getSessionStudents,
  submitExamAnswers,
  reportLocation,
};
