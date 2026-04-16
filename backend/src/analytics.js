/**
 * Analytics Module
 * 
 * Provides exam statistics, performance analytics, and reporting.
 */

const { firebaseGet, firebaseGet: fbGet } = require('./firebase');

/**
 * Get dashboard overview for admin.
 */
async function getDashboardOverview() {
  const [users, exams, sessions] = await Promise.all([
    firebaseGet('/users'),
    firebaseGet('/exams'),
    firebaseGet('/sessions'),
  ]);

  const userList = users ? Object.values(users) : [];
  const examList = exams ? Object.values(exams) : [];

  // Count users by role
  const userStats = {
    total: userList.length,
    siswa: userList.filter(u => u.role === 'siswa').length,
    pengawas: userList.filter(u => u.role === 'pengawas').length,
    guru: userList.filter(u => u.role === 'guru').length,
    active: userList.filter(u => u.status === 'active').length,
    inactive: userList.filter(u => u.status === 'inactive').length,
  };

  // Count exams by status
  const examStats = {
    total: examList.length,
    draft: examList.filter(e => e.status === 'draft').length,
    published: examList.filter(e => e.status === 'published').length,
    active: examList.filter(e => e.status === 'active').length,
    completed: examList.filter(e => e.status === 'completed').length,
  };

  // Count active sessions
  let activeSessions = 0;
  let totalStudentsInActiveSessions = 0;

  if (sessions) {
    for (const [examId, examSessions] of Object.entries(sessions)) {
      for (const session of Object.values(examSessions)) {
        if (session.status === 'active') {
          activeSessions++;
          const studentCount = session.students ? Object.keys(session.students).length : 0;
          totalStudentsInActiveSessions += studentCount;
        }
      }
    }
  }

  return {
    userStats,
    examStats,
    activeSessions,
    totalStudentsInActiveSessions,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Get exam results with scoring.
 */
async function getExamResults(examId) {
  const exam = await firebaseGet(`/exams/${examId}`);
  if (!exam) {
    throw new Error('Exam not found');
  }

  const sessions = await firebaseGet(`/sessions/${examId}`);
  if (!sessions) {
    return { exam, results: [] };
  }

  const results = [];

  for (const [sessionId, session] of Object.entries(sessions)) {
    if (!session.students) continue;

    for (const [uid, student] of Object.entries(session.students)) {
      const answers = student.answers || {};
      const questions = exam.questions || [];

      let correct = 0;
      let wrong = 0;
      let unanswered = 0;

      for (const question of questions) {
        const studentAnswer = answers[question.id];
        if (!studentAnswer || studentAnswer === '') {
          unanswered++;
        } else if (studentAnswer === question.correctAnswer) {
          correct++;
        } else {
          wrong++;
        }
      }

      const total = questions.length;
      const score = total > 0 ? Math.round((correct / total) * 100) : 0;

      results.push({
        sessionId,
        sessionStatus: session.status,
        studentUid: uid,
        studentName: student.name || uid,
        submittedAt: student.submittedAt,
        autoSubmitted: student.autoSubmitted || false,
        score,
        correct,
        wrong,
        unanswered,
        total,
        violationCount: student.violationCount || 0,
      });
    }
  }

  // Sort by score descending
  results.sort((a, b) => b.score - a.score);

  // Calculate statistics
  const scores = results.map(r => r.score);
  const avgScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
  const minScore = scores.length > 0 ? Math.min(...scores) : 0;

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      totalQuestions: exam.totalQuestions,
      duration: exam.duration,
      status: exam.status,
    },
    results,
    statistics: {
      totalStudents: results.length,
      submitted: results.filter(r => r.submittedAt).length,
      avgScore,
      maxScore,
      minScore,
      passRate: results.length > 0 ? Math.round(results.filter(r => r.score >= 60).length / results.length * 100) : 0,
    },
  };
}

/**
 * Get user activity history.
 */
async function getUserActivity(uid) {
  const user = await firebaseGet(`/users/${uid}`);
  if (!user) {
    throw new Error('User not found');
  }

  // Find all sessions the user participated in
  const sessions = await firebaseGet('/sessions');
  const activity = [];

  if (sessions) {
    for (const [examId, examSessions] of Object.entries(sessions)) {
      const exam = await firebaseGet(`/exams/${examId}`);

      for (const [sessionId, session] of Object.entries(examSessions)) {
        if (session.students?.[uid]) {
          const student = session.students[uid];
          activity.push({
            examId,
            examTitle: exam?.title || examId,
            sessionId,
            status: session.status,
            submittedAt: student.submittedAt || null,
            autoSubmitted: student.autoSubmitted || false,
            violationCount: student.violationCount || 0,
            score: student.answers ? calculateQuickScore(student.answers, exam?.questions || []) : null,
          });
        }
      }
    }
  }

  activity.sort((a, b) => (b.submittedAt || b.status).localeCompare(a.submittedAt || a.status));
  return { user, activity };
}

/**
 * Get system analytics (performance metrics).
 */
async function getSystemAnalytics() {
  const overview = await getDashboardOverview();

  // Get recent violations
  const sessions = await firebaseGet('/sessions');
  let totalViolations = 0;
  let recentViolations = [];

  if (sessions) {
    for (const [examId, examSessions] of Object.entries(sessions)) {
      for (const session of Object.values(examSessions)) {
        if (session.students) {
          for (const student of Object.values(session.students)) {
            totalViolations += student.violationCount || 0;
            if (student.lastViolation && student.lastViolationAt) {
              const hoursAgo = (Date.now() - new Date(student.lastViolationAt).getTime()) / 3600000;
              if (hoursAgo < 24) {
                recentViolations.push({
                  ...student.lastViolation,
                  examId,
                  sessionId: session.id,
                  studentUid: student.uid,
                });
              }
            }
          }
        }
      }
    }
  }

  return {
    ...overview,
    violations: {
      total: totalViolations,
      last24h: recentViolations.length,
      recent: recentViolations.slice(0, 20),
    },
  };
}

function calculateQuickScore(answers, questions) {
  if (!questions.length) return 0;
  let correct = 0;
  for (const q of questions) {
    if (answers[q.id] === q.correctAnswer) correct++;
  }
  return Math.round((correct / questions.length) * 100);
}

module.exports = {
  getDashboardOverview,
  getExamResults,
  getUserActivity,
  getSystemAnalytics,
};
