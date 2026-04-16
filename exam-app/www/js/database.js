/**
 * ============================================
 * Database Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * CRUD operations untuk semua data di Firebase RTDB.
 * Mendukung real-time listeners, batch operations, dan validasi.
 */

const Database = (() => {
  let db = null;

  function init() {
    try {
      db = FirebaseConfig.getDb();
      console.log('[Database] Modul database siap');
    } catch (e) {
      console.error('[Database] Gagal inisialisasi:', e);
    }
  }

  /**
   * Helper: buat referensi database
   */
  function ref(path) {
    return db.ref(path);
  }

  /**
   * Helper: simpan data dengan timestamp
   */
  function withTimestamp(data) {
    return {
      ...data,
      createdAt: firebase.database.ServerValue.TIMESTAMP,
      updatedAt: firebase.database.ServerValue.TIMESTAMP
    };
  }

  /**
   * Helper: update timestamp saja
   */
  function withUpdatedTimestamp(data) {
    return {
      ...data,
      updatedAt: firebase.database.ServerValue.TIMESTAMP
    };
  }

  // ==========================================
  // USER OPERATIONS
  // ==========================================

  const Users = {
    /**
     * Buat profil pengguna baru di database
     */
    async create(uid, data) {
      try {
        const sanitized = {
          uid: uid,
          nama: Utils.sanitizeInput(data.nama),
          email: Utils.sanitizeInput(data.email),
          role: data.role || 'siswa',
          kelas: data.kelas || '',
          nisn: data.nisn || '',
          nip: data.nip || '',
          mataPelajaran: data.mataPelajaran || '',
          photoUrl: data.photoUrl || '',
          status: data.status || 'active',
          ...withTimestamp(data)
        };

        await ref(`users/${uid}`).set(sanitized);
        return { success: true, data: sanitized };
      } catch (e) {
        console.error('[Users] Gagal membuat user:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Ambil data pengguna berdasarkan UID
     */
    async get(uid) {
      try {
        const snapshot = await ref(`users/${uid}`).once('value');
        return snapshot.val();
      } catch (e) {
        console.error('[Users] Gagal mengambil user:', e);
        return null;
      }
    },

    /**
     * Ambil semua pengguna
     */
    async getAll() {
      try {
        const snapshot = await ref('users').orderByChild('createdAt').once('value');
        const users = [];
        snapshot.forEach(child => {
          users.push({ uid: child.key, ...child.val() });
        });
        return users;
      } catch (e) {
        console.error('[Users] Gagal mengambil semua user:', e);
        return [];
      }
    },

    /**
     * Ambil pengguna berdasarkan role
     */
    async getByRole(role) {
      try {
        const snapshot = await ref('users').orderByChild('role').equalTo(role).once('value');
        const users = [];
        snapshot.forEach(child => {
          users.push({ uid: child.key, ...child.val() });
        });
        return users;
      } catch (e) {
        console.error('[Users] Gagal mengambil user by role:', e);
        return [];
      }
    },

    /**
     * Update data pengguna
     */
    async update(uid, data) {
      try {
        const sanitized = {};
        Object.keys(data).forEach(key => {
          if (key !== 'uid' && key !== 'createdAt') {
            sanitized[key] = typeof data[key] === 'string' ? Utils.sanitizeInput(data[key]) : data[key];
          }
        });
        sanitized.updatedAt = firebase.database.ServerValue.TIMESTAMP;

        await ref(`users/${uid}`).update(sanitized);
        return { success: true };
      } catch (e) {
        console.error('[Users] Gagal update user:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Hapus pengguna
     */
    async delete(uid) {
      try {
        await ref(`users/${uid}`).remove();
        return { success: true };
      } catch (e) {
        console.error('[Users] Gagal hapus user:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Cari pengguna berdasarkan nama atau email
     */
    async search(keyword) {
      try {
        const all = await this.getAll();
        const kw = keyword.toLowerCase();
        return all.filter(u =>
          (u.nama && u.nama.toLowerCase().includes(kw)) ||
          (u.email && u.email.toLowerCase().includes(kw)) ||
          (u.nisn && u.nisn.includes(kw)) ||
          (u.nip && u.nip.includes(kw))
        );
      } catch (e) {
        console.error('[Users] Gagal search user:', e);
        return [];
      }
    }
  };

  // ==========================================
  // EXAM OPERATIONS
  // ==========================================

  const Exams = {
    /**
     * Buat ujian baru
     */
    async create(data) {
      try {
        const sanitized = {
          judul: Utils.sanitizeInput(data.judul),
          deskripsi: Utils.sanitizeInput(data.deskripsi || ''),
          guruId: data.guruId,
          guruNama: Utils.sanitizeInput(data.guruNama || ''),
          mataPelajaran: Utils.sanitizeInput(data.mataPelajaran || ''),
          kelas: data.kelas || [],
          durasi: Number(data.durasi) || 60, // dalam menit
          nilaiKkm: Number(data.nilaiKkm) || 70,
          acakSoal: Boolean(data.acakSoal),
          acakOpsi: Boolean(data.acakOpsi),
          jumlahSoal: Number(data.jumlahSoal) || 0,
          tipe: data.tipe || 'pg', // 'pg' (pilihan ganda), 'essay', 'campuran'
          status: 'draft', // draft, scheduled, active, completed
          jadwalMulai: data.jadwalMulai || null,
          jadwalSelesai: data.jadwalSelesai || null,
          soalIds: data.soalIds || [],
          createdAt: null,
          updatedAt: null,
          ...withTimestamp()
        };

        const newRef = ref('exams').push();
        await newRef.set(sanitized);

        return { success: true, id: newRef.key, data: sanitized };
      } catch (e) {
        console.error('[Exams] Gagal membuat ujian:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Ambil data ujian berdasarkan ID
     */
    async get(examId) {
      try {
        const snapshot = await ref(`exams/${examId}`).once('value');
        return snapshot.val() ? { examId, ...snapshot.val() } : null;
      } catch (e) {
        console.error('[Exams] Gagal mengambil ujian:', e);
        return null;
      }
    },

    /**
     * Ambil semua ujian
     */
    async getAll() {
      try {
        const snapshot = await ref('exams').orderByChild('createdAt').once('value');
        const exams = [];
        snapshot.forEach(child => {
          exams.push({ examId: child.key, ...child.val() });
        });
        return exams.reverse(); // Terbaru di atas
      } catch (e) {
        console.error('[Exams] Gagal mengambil semua ujian:', e);
        return [];
      }
    },

    /**
     * Ambil ujian berdasarkan guru
     */
    async getByGuru(guruId) {
      try {
        const snapshot = await ref('exams').orderByChild('guruId').equalTo(guruId).once('value');
        const exams = [];
        snapshot.forEach(child => {
          exams.push({ examId: child.key, ...child.val() });
        });
        return exams.reverse();
      } catch (e) {
        console.error('[Exams] Gagal mengambil ujian by guru:', e);
        return [];
      }
    },

    /**
     * Ambil ujian yang aktif / berlangsung
     */
    async getActive() {
      try {
        const snapshot = await ref('exams').orderByChild('status').equalTo('active').once('value');
        const exams = [];
        snapshot.forEach(child => {
          exams.push({ examId: child.key, ...child.val() });
        });
        return exams;
      } catch (e) {
        console.error('[Exams] Gagal mengambil ujian aktif:', e);
        return [];
      }
    },

    /**
     * Update ujian
     */
    async update(examId, data) {
      try {
        const sanitized = {};
        Object.keys(data).forEach(key => {
          if (key !== 'examId' && key !== 'createdAt') {
            sanitized[key] = typeof data[key] === 'string' ? Utils.sanitizeInput(data[key]) : data[key];
          }
        });
        sanitized.updatedAt = firebase.database.ServerValue.TIMESTAMP;

        await ref(`exams/${examId}`).update(sanitized);
        return { success: true };
      } catch (e) {
        console.error('[Exams] Gagal update ujian:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Hapus ujian
     */
    async delete(examId) {
      try {
        await ref(`exams/${examId}`).remove();
        return { success: true };
      } catch (e) {
        console.error('[Exams] Gagal hapus ujian:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Mulai sesi ujian
     */
    async startSession(examId) {
      try {
        const sessionData = {
          examId,
          status: 'active',
          startedAt: firebase.database.ServerValue.TIMESTAMP,
          studentCount: 0
        };
        await ref(`sessions/${examId}`).set(sessionData);
        await this.update(examId, { status: 'active' });
        return { success: true };
      } catch (e) {
        console.error('[Exams] Gagal memulai sesi:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Hentikan sesi ujian
     */
    async stopSession(examId) {
      try {
        await ref(`sessions/${examId}/status`).set('completed');
        await ref(`sessions/${examId}/endedAt`).set(firebase.database.ServerValue.TIMESTAMP);
        await this.update(examId, { status: 'completed' });
        return { success: true };
      } catch (e) {
        console.error('[Exams] Gagal menghentikan sesi:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Real-time listener untuk sesi ujian
     */
    onSessionChange(examId, callback) {
      return ref(`sessions/${examId}`).on('value', snapshot => {
        callback(snapshot.val());
      });
    },

    offSessionChange(examId) {
      ref(`sessions/${examId}`).off();
    }
  };

  // ==========================================
  // QUESTION OPERATIONS
  // ==========================================

  const Questions = {
    /**
     * Buat soal baru
     */
    async create(data) {
      try {
        const sanitized = {
          teks: Utils.sanitizeInput(data.teks),
          tipe: data.tipe || 'pg', // pg, essay
          kategori: Utils.sanitizeInput(data.kategori || ''),
          mataPelajaran: Utils.sanitizeInput(data.mataPelajaran || ''),
          tingkatKesulitan: data.tingkatKesulitan || 'sedang', // mudah, sedang, sulit
          guruId: data.guruId,
          opsi: data.opsi || {}, // { A: '...', B: '...', C: '...', D: '...', E: '...' }
          jawabanBenar: Utils.sanitizeInput(data.jawabanBenar || ''),
          poin: Number(data.poin) || 10,
          pembahasan: Utils.sanitizeInput(data.pembahasan || ''),
          gambar: data.gambar || '',
          ...withTimestamp()
        };

        const newRef = ref('questions').push();
        await newRef.set(sanitized);

        return { success: true, id: newRef.key, data: sanitized };
      } catch (e) {
        console.error('[Questions] Gagal membuat soal:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Ambil soal berdasarkan ID
     */
    async get(questionId) {
      try {
        const snapshot = await ref(`questions/${questionId}`).once('value');
        return snapshot.val() ? { questionId, ...snapshot.val() } : null;
      } catch (e) {
        console.error('[Questions] Gagal mengambil soal:', e);
        return null;
      }
    },

    /**
     * Ambil semua soal
     */
    async getAll() {
      try {
        const snapshot = await ref('questions').once('value');
        const questions = [];
        snapshot.forEach(child => {
          questions.push({ questionId: child.key, ...child.val() });
        });
        return questions;
      } catch (e) {
        console.error('[Questions] Gagal mengambil semua soal:', e);
        return [];
      }
    },

    /**
     * Ambil soal berdasarkan guru
     */
    async getByGuru(guruId) {
      try {
        const snapshot = await ref('questions').orderByChild('guruId').equalTo(guruId).once('value');
        const questions = [];
        snapshot.forEach(child => {
          questions.push({ questionId: child.key, ...child.val() });
        });
        return questions;
      } catch (e) {
        console.error('[Questions] Gagal mengambil soal by guru:', e);
        return [];
      }
    },

    /**
     * Update soal
     */
    async update(questionId, data) {
      try {
        const sanitized = {};
        Object.keys(data).forEach(key => {
          if (key !== 'questionId' && key !== 'createdAt') {
            sanitized[key] = typeof data[key] === 'string' ? Utils.sanitizeInput(data[key]) : data[key];
          }
        });
        sanitized.updatedAt = firebase.database.ServerValue.TIMESTAMP;

        await ref(`questions/${questionId}`).update(sanitized);
        return { success: true };
      } catch (e) {
        console.error('[Questions] Gagal update soal:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Hapus soal
     */
    async delete(questionId) {
      try {
        await ref(`questions/${questionId}`).remove();
        return { success: true };
      } catch (e) {
        console.error('[Questions] Gagal hapus soal:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Cari soal berdasarkan kata kunci
     */
    async search(keyword) {
      try {
        const all = await this.getAll();
        const kw = keyword.toLowerCase();
        return all.filter(q =>
          (q.teks && q.teks.toLowerCase().includes(kw)) ||
          (q.kategori && q.kategori.toLowerCase().includes(kw)) ||
          (q.mataPelajaran && q.mataPelajaran.toLowerCase().includes(kw))
        );
      } catch (e) {
        console.error('[Questions] Gagal search soal:', e);
        return [];
      }
    }
  };

  // ==========================================
  // RESULT OPERATIONS
  // ==========================================

  const Results = {
    /**
     * Simpan jawaban siswa saat mengerjakan ujian
     */
    async saveAnswer(examId, uid, questionId, answer) {
      try {
        // Enkripsi jawaban sebelum menyimpan
        const encryptedAnswer = Utils.encrypt(JSON.stringify(answer));
        await ref(`examAnswers/${examId}/${uid}/${questionId}`).set({
          answer: encryptedAnswer,
          timestamp: firebase.database.ServerValue.TIMESTAMP
        });
        return { success: true };
      } catch (e) {
        console.error('[Results] Gagal simpan jawaban:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Submit seluruh ujian (batch)
     */
    async submitExam(examId, uid, answers, meta) {
      try {
        // Simpan semua jawaban terenkripsi
        const updates = {};
        Object.entries(answers).forEach(([questionId, answer]) => {
          updates[`examAnswers/${examId}/${uid}/${questionId}`] = {
            answer: Utils.encrypt(JSON.stringify(answer)),
            timestamp: firebase.database.ServerValue.TIMESTAMP
          };
        });

        // Buat record hasil
        const resultData = {
          examId,
          uid,
          nama: Utils.sanitizeInput(meta.nama || ''),
          kelas: meta.kelas || '',
          waktuMulai: meta.waktuMulai,
          waktuSelesai: firebase.database.ServerValue.TIMESTAMP,
          durasi: meta.durasi || 0,
          jumlahBenar: meta.jumlahBenar || 0,
          jumlahSalah: meta.jumlahSalah || 0,
          jumlahKosong: meta.jumlahKosong || 0,
          skor: meta.skor || 0,
          status: meta.status || 'completed', // completed, flagged
          autoGraded: meta.autoGraded !== false,
          ...withTimestamp()
        };

        updates[`results/${examId}/${uid}`] = resultData;

        await ref().update(updates);
        return { success: true };
      } catch (e) {
        console.error('[Results] Gagal submit ujian:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Ambil hasil ujian siswa
     */
    async getStudentResult(examId, uid) {
      try {
        const snapshot = await ref(`results/${examId}/${uid}`).once('value');
        return snapshot.val() ? { examId, uid, ...snapshot.val() } : null;
      } catch (e) {
        console.error('[Results] Gagal mengambil hasil:', e);
        return null;
      }
    },

    /**
     * Ambil semua hasil untuk sebuah ujian
     */
    async getExamResults(examId) {
      try {
        const snapshot = await ref(`results/${examId}`).once('value');
        const results = [];
        snapshot.forEach(child => {
          results.push({ uid: child.key, examId, ...child.val() });
        });
        return results;
      } catch (e) {
        console.error('[Results] Gagal mengambil semua hasil:', e);
        return [];
      }
    },

    /**
     * Ambil semua hasil siswa (riwayat)
     */
    async getStudentHistory(uid) {
      try {
        // Ambil dari semua ujian
        const snapshot = await ref('results').once('value');
        const results = [];
        snapshot.forEach(examSnapshot => {
          const examId = examSnapshot.key;
          const studentResult = examSnapshot.child(uid);
          if (studentResult.exists()) {
            results.push({
              examId,
              uid,
              ...studentResult.val()
            });
          }
        });
        return results.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      } catch (e) {
        console.error('[Results] Gagal mengambil riwayat:', e);
        return [];
      }
    },

    /**
     * Update skor (untuk guru grading essay)
     */
    async updateScore(examId, uid, data) {
      try {
        const updates = {
          skor: Number(data.skor) || 0,
          jumlahBenar: data.jumlahBenar || 0,
          jumlahSalah: data.jumlahSalah || 0,
          status: data.status || 'completed',
          manualGraded: true,
          gradedBy: data.gradedBy || '',
          gradedAt: firebase.database.ServerValue.TIMESTAMP,
          updatedAt: firebase.database.ServerValue.TIMESTAMP
        };
        await ref(`results/${examId}/${uid}`).update(updates);
        return { success: true };
      } catch (e) {
        console.error('[Results] Gagal update skor:', e);
        return { success: false, error: e.message };
      }
    }
  };

  // ==========================================
  // VIOLATION OPERATIONS
  // ==========================================

  const Violations = {
    /**
     * Laporkan pelanggaran
     */
    async report(examId, uid, data) {
      try {
        const violation = {
          examId,
          uid,
          nama: Utils.sanitizeInput(data.nama || ''),
          tipe: data.tipe || 'tab_switch', // tab_switch, screenshot, camera, other
          deskripsi: Utils.sanitizeInput(data.deskripsi || ''),
          timestamp: firebase.database.ServerValue.TIMESTAMP,
          dilaporkanOleh: data.dilaporkanOleh || 'system'
        };

        const newRef = ref('violations').push();
        await newRef.set(violation);

        // Update violation count di sesi
        ref(`sessions/${examId}/violationCount`).transaction(count => (count || 0) + 1);

        return { success: true, id: newRef.key };
      } catch (e) {
        console.error('[Violations] Gagal melaporkan:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Ambil semua pelanggaran
     */
    async getAll() {
      try {
        const snapshot = await ref('violations').orderByChild('timestamp').once('value');
        const violations = [];
        snapshot.forEach(child => {
          violations.push({ id: child.key, ...child.val() });
        });
        return violations.reverse();
      } catch (e) {
        console.error('[Violations] Gagal mengambil semua pelanggaran:', e);
        return [];
      }
    },

    /**
     * Ambil pelanggaran berdasarkan ujian
     */
    async getByExam(examId) {
      try {
        const snapshot = await ref('violations').orderByChild('examId').equalTo(examId).once('value');
        const violations = [];
        snapshot.forEach(child => {
          violations.push({ id: child.key, ...child.val() });
        });
        return violations.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      } catch (e) {
        console.error('[Violations] Gagal mengambil pelanggaran by exam:', e);
        return [];
      }
    },

    /**
     * Ambil pelanggaran berdasarkan siswa
     */
    async getByStudent(uid) {
      try {
        const snapshot = await ref('violations').orderByChild('uid').equalTo(uid).once('value');
        const violations = [];
        snapshot.forEach(child => {
          violations.push({ id: child.key, ...child.val() });
        });
        return violations;
      } catch (e) {
        console.error('[Violations] Gagal mengambil pelanggaran by student:', e);
        return [];
      }
    },

    /**
     * Hapus pelanggaran
     */
    async delete(id) {
      try {
        await ref(`violations/${id}`).remove();
        return { success: true };
      } catch (e) {
        console.error('[Violations] Gagal hapus pelanggaran:', e);
        return { success: false, error: e.message };
      }
    }
  };

  // ==========================================
  // LOG OPERATIONS
  // ==========================================

  const Logs = {
    /**
     * Tambah log aktivitas
     */
    async add(data) {
      try {
        const log = {
          uid: data.uid || '',
          nama: Utils.sanitizeInput(data.nama || ''),
      aksi: data.aksi || '', // login, logout, create_exam, submit_exam, dll
      detail: Utils.sanitizeInput(data.detail || ''),
      timestamp: firebase.database.ServerValue.TIMESTAMP
        };

        const newRef = ref('logs').push();
        await newRef.set(log);
        return { success: true, id: newRef.key };
      } catch (e) {
        console.error('[Logs] Gagal menambah log:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Ambil semua log
     */
    async getAll(limit = 100) {
      try {
        const snapshot = await ref('logs').orderByChild('timestamp').limitToLast(limit).once('value');
        const logs = [];
        snapshot.forEach(child => {
          logs.push({ id: child.key, ...child.val() });
        });
        return logs.reverse();
      } catch (e) {
        console.error('[Logs] Gagal mengambil log:', e);
        return [];
      }
    },

    /**
     * Ambil log berdasarkan pengguna
     */
    async getByUser(uid, limit = 50) {
      try {
        const snapshot = await ref('logs').orderByChild('uid').equalTo(uid).limitToLast(limit).once('value');
        const logs = [];
        snapshot.forEach(child => {
          logs.push({ id: child.key, ...child.val() });
        });
        return logs.reverse();
      } catch (e) {
        console.error('[Logs] Gagal mengambil log by user:', e);
        return [];
      }
    }
  };

  // ==========================================
  // SESSION TRACKING (for real-time monitoring)
  // ==========================================

  const Sessions = {
    /**
     * Update status siswa dalam sesi ujian
     */
    async updateStudentStatus(examId, uid, status) {
      try {
        await ref(`examSessions/${examId}/${uid}`).update({
          status: status.status || 'online', // online, offline, taking_exam, finished
          lastSeen: firebase.database.ServerValue.TIMESTAMP,
          progress: status.progress || 0,
          currentQuestion: status.currentQuestion || 0
        });
        return { success: true };
      } catch (e) {
        console.error('[Sessions] Gagal update status:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Listener untuk monitoring siswa secara real-time
     */
    onStudentStatusChange(examId, callback) {
      return ref(`examSessions/${examId}`).on('value', snapshot => {
        const students = [];
        snapshot.forEach(child => {
          students.push({ uid: child.key, ...child.val() });
        });
        callback(students);
      });
    },

    offStudentStatusChange(examId) {
      ref(`examSessions/${examId}`).off();
    },

    /**
     * Update last seen siswa (heartbeat)
     */
    async heartbeat(examId, uid) {
      try {
        await ref(`examSessions/${examId}/${uid}/lastSeen`).set(firebase.database.ServerValue.TIMESTAMP);
      } catch (e) {
        // Silent fail untuk heartbeat
      }
    }
  };

  // ==========================================
  // SETTINGS
  // ==========================================

  const Settings = {
    /**
     * Ambil pengaturan sistem
     */
    async get() {
      try {
        const snapshot = await ref('settings').once('value');
        return snapshot.val() || {};
      } catch (e) {
        console.error('[Settings] Gagal mengambil pengaturan:', e);
        return {};
      }
    },

    /**
     * Simpan pengaturan sistem
     */
    async save(data) {
      try {
        await ref('settings').update({
          ...data,
          updatedAt: firebase.database.ServerValue.TIMESTAMP
        });
        return { success: true };
      } catch (e) {
        console.error('[Settings] Gagal menyimpan pengaturan:', e);
        return { success: false, error: e.message };
      }
    }
  };

  // ==========================================
  // NOTIFICATIONS
  // ==========================================

  const Notifications = {
    /**
     * Tambah notifikasi untuk pengguna
     */
    async add(uid, data) {
      try {
        const notification = {
          judul: Utils.sanitizeInput(data.judul || ''),
      pesan: Utils.sanitizeInput(data.pesan || ''),
      tipe: data.tipe || 'info', // info, warning, exam, result
      dibaca: false,
      examId: data.examId || '',
      timestamp: firebase.database.ServerValue.TIMESTAMP
        };

        const newRef = ref(`notifications/${uid}`).push();
        await newRef.set(notification);
        return { success: true, id: newRef.key };
      } catch (e) {
        console.error('[Notifications] Gagal menambah notifikasi:', e);
        return { success: false, error: e.message };
      }
    },

    /**
     * Ambil notifikasi pengguna
     */
    async get(uid, limit = 20) {
      try {
        const snapshot = await ref(`notifications/${uid}`).orderByChild('timestamp').limitToLast(limit).once('value');
        const notifications = [];
        snapshot.forEach(child => {
          notifications.push({ id: child.key, ...child.val() });
        });
        return notifications.reverse();
      } catch (e) {
        console.error('[Notifications] Gagal mengambil notifikasi:', e);
        return [];
      }
    },

    /**
     * Tandai notifikasi sebagai dibaca
     */
    async markRead(uid, notifId) {
      try {
        await ref(`notifications/${uid}/${notifId}/dibaca`).set(true);
        return { success: true };
      } catch (e) {
        return { success: false, error: e.message };
      }
    },

    /**
     * Tandai semua notifikasi sebagai dibaca
     */
    async markAllRead(uid) {
      try {
        const snapshot = await ref(`notifications/${uid}`).once('value');
        const updates = {};
        snapshot.forEach(child => {
          if (!child.val().dibaca) {
            updates[`${child.key}/dibaca`] = true;
          }
        });
        if (Object.keys(updates).length > 0) {
          await ref(`notifications/${uid}`).update(updates);
        }
        return { success: true };
      } catch (e) {
        return { success: false, error: e.message };
      }
    },

    /**
     * Hitung notifikasi yang belum dibaca
     */
    async getUnreadCount(uid) {
      try {
        const snapshot = await ref(`notifications/${uid}`).orderByChild('dibaca').equalTo(false).once('value');
        return snapshot.numChildren();
      } catch (e) {
        return 0;
      }
    },

    /**
     * Listener untuk notifikasi baru
     */
    onNewNotification(uid, callback) {
      return ref(`notifications/${uid}`).orderByChild('timestamp').limitToLast(1).on('child_added', snapshot => {
        callback(snapshot.val());
      });
    },

    offNotification(uid) {
      ref(`notifications/${uid}`).off();
    }
  };

  // Public API
  return {
    init,
    ref,
    Users,
    Exams,
    Questions,
    Results,
    Violations,
    Logs,
    Sessions,
    Settings,
    Notifications
  };
})();
