/**
 * ============================================
 * Siswa (Student) Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Dashboard siswa, ambil ujian, lihat hasil,
 * riwayat, dan profil.
 */

const Siswa = (() => {
  // Exam state
  let examState = {
    examId: null,
    examData: null,
    questions: [],
    answers: {},
    flagged: new Set(),
    currentIndex: 0,
    timeRemaining: 0,
    timerInterval: null,
    autoSaveInterval: null,
    startTime: null,
    violationCount: 0,
    submitted: false
  };

  // ==========================================
  // DASHBOARD
  // ==========================================
  async function renderDashboard() {
    const content = document.getElementById('pageContent');
    const uid = Auth.getUid();
    const profile = Auth.getProfile();

    content.innerHTML = `
      <h2 class="mb-3">Halo, ${Utils.sanitize(profile?.nama || 'Siswa')}! 👋</h2>

      <div class="stats-grid" id="siswaStats">
        <div class="stat-card">
          <div class="stat-icon primary"><i class="fas fa-file-alt"></i></div>
          <div class="stat-info">
            <h4>Ujian Tersedia</h4>
            <div class="stat-value" id="sStatAvailable"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon success"><i class="fas fa-check-circle"></i></div>
          <div class="stat-info">
            <h4>Ujian Selesai</h4>
            <div class="stat-value" id="sStatCompleted"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon warning"><i class="fas fa-bell"></i></div>
          <div class="stat-info">
            <h4>Notifikasi</h4>
            <div class="stat-value" id="sStatNotif"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
      </div>

      <!-- Ujian yang tersedia -->
      <div class="card mb-3">
        <div class="card-header">
          <h3><i class="fas fa-clipboard-list text-primary"></i> Ujian Tersedia</h3>
        </div>
        <div class="card-body" id="availableExams">
          <div class="skeleton skeleton-card"></div>
        </div>
      </div>

      <!-- Hasil terbaru -->
      <div class="card">
        <div class="card-header">
          <h3><i class="fas fa-history text-muted"></i> Hasil Terbaru</h3>
        </div>
        <div class="card-body" id="recentResults">
          <div class="skeleton skeleton-card"></div>
        </div>
      </div>
    `;

    try {
      const [allExams, history, notifications] = await Promise.all([
        Database.Exams.getActive(),
        Database.Results.getStudentHistory(uid),
        Database.Notifications.get(uid, 5)
      ]);

      // Filter exams for this student's class
      const myClass = profile?.kelas || '';
      const availableExams = allExams.filter(e => {
        if (!e.kelas || !Array.isArray(e.kelas)) return true;
        return e.kelas.some(k => k.toLowerCase() === myClass.toLowerCase());
      });

      // Check which exams are already completed
      const completedExamIds = new Set(history.map(h => h.examId));

      // Stats
      document.getElementById('sStatAvailable').textContent = availableExams.filter(e => !completedExamIds.has(e.examId)).length;
      document.getElementById('sStatCompleted').textContent = history.length;
      document.getElementById('sStatNotif').textContent = notifications.filter(n => !n.dibaca).length;

      // Available exams
      const availableEl = document.getElementById('availableExams');
      const notStarted = availableExams.filter(e => !completedExamIds.has(e.examId));

      if (notStarted.length === 0) {
        availableEl.innerHTML = `
          <div class="empty-state" style="padding:30px;">
            <div class="empty-state-icon"><i class="fas fa-coffee"></i></div>
            <h3>Tidak Ada Ujian</h3>
            <p>Saat ini tidak ada ujian yang tersedia untuk Anda.</p>
          </div>
        `;
      } else {
        availableEl.innerHTML = notStarted.map(e => `
          <div class="question-card">
            <div class="question-card-header">
              <div>
                <div style="font-weight:600;font-size:15px;">${Utils.sanitize(e.judul)}</div>
                <div style="font-size:12px;color:var(--text-muted);">${Utils.sanitize(e.mataPelajaran || '')}</div>
              </div>
              <span class="badge badge-success"><i class="fas fa-circle" style="font-size:8px;margin-right:4px;"></i> Tersedia</span>
            </div>
            <div class="question-card-meta">
              <span><i class="fas fa-clock"></i> ${e.durasi || 60} menit</span>
              <span><i class="fas fa-list"></i> ${e.jumlahSoal || 0} soal</span>
              <span><i class="fas fa-star"></i> KKM: ${e.nilaiKkm || 70}</span>
            </div>
            <div style="margin-top:12px;text-align:right;">
              <button class="btn btn-primary btn-sm" onclick="Siswa.startExam('${e.examId}')">
                <i class="fas fa-play"></i> Mulai Ujian
              </button>
            </div>
          </div>
        `).join('');
      }

      // Recent results
      const resultsEl = document.getElementById('recentResults');
      if (history.length === 0) {
        resultsEl.innerHTML = `
          <div class="empty-state" style="padding:30px;">
            <p class="text-muted">Belum ada riwayat ujian</p>
          </div>
        `;
      } else {
        resultsEl.innerHTML = history.slice(0, 5).map(r => {
          const score = r.skor || 0;
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--border-light);gap:12px;">
              <div style="flex:1;min-width:0;">
                <div style="font-weight:600;font-size:14px;" class="truncate">${r.examId || '-'}</div>
                <div style="font-size:12px;color:var(--text-muted);">${Utils.formatDate(r.waktuSelesai || r.createdAt, 'short')}</div>
              </div>
              <div style="text-align:right;">
                <div style="font-size:20px;font-weight:700;" class="${score >= 70 ? 'text-success' : 'text-error'}">${score}</div>
                <div style="font-size:11px;color:var(--text-muted);">${score >= 70 ? 'Lulus' : 'Tidak Lulus'}</div>
              </div>
            </div>
          `;
        }).join('');
      }
    } catch (error) {
      console.error('[Siswa] Gagal load dashboard:', error);
    }
  }

  // ==========================================
  // TAKE EXAM
  // ==========================================
  async function renderTakeExam() {
    const hash = window.location.hash;
    const examId = new URLSearchParams(hash.split('?')[1]).get('id');

    if (!examId) {
      Router.navigate('/siswa');
      return;
    }

    // Check if already submitted
    const existingResult = await Database.Results.getStudentResult(examId, Auth.getUid());
    if (existingResult) {
      // Already completed - show result
      showExamResult(examId, existingResult);
      return;
    }

    // Load exam data
    Utils.showLoading('Memuat ujian...');
    const exam = await Database.Exams.get(examId);
    Utils.hideLoading();

    if (!exam) {
      document.getElementById('pageContent').innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-exclamation-triangle"></i></div>
          <h3>Ujian Tidak Ditemukan</h3>
          <p>Ujian yang Anda cari tidak tersedia.</p>
          <button class="btn btn-primary" onclick="Router.navigate('/siswa')">Kembali</button>
        </div>
      `;
      return;
    }

    // Check exam status
    if (exam.status !== 'active') {
      document.getElementById('pageContent').innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-lock"></i></div>
          <h3>Ujian Tidak Aktif</h3>
          <p>Ujian ini belum dimulai atau sudah selesai.</p>
          <button class="btn btn-primary" onclick="Router.navigate('/siswa')">Kembali</button>
        </div>
      `;
      return;
    }

    // Load questions
    let questions = [];
    if (exam.soalIds && exam.soalIds.length > 0) {
      const questionPromises = exam.soalIds.map(id => Database.Questions.get(id));
      const loadedQuestions = await Promise.all(questionPromises);
      questions = loadedQuestions.filter(Boolean);

      // Shuffle questions if enabled
      if (exam.acakSoal) {
        questions = Utils.shuffleArray(questions);
      }
    }

    if (questions.length === 0) {
      document.getElementById('pageContent').innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-clipboard"></i></div>
          <h3>Tidak Ada Soal</h3>
          <p>Ujian ini belum memiliki soal.</p>
        </div>
      `;
      return;
    }

    // Initialize exam state
    examState = {
      examId,
      examData: exam,
      questions,
      answers: {},
      flagged: new Set(),
      currentIndex: 0,
      timeRemaining: (exam.durasi || 60) * 60, // Convert to seconds
      timerInterval: null,
      autoSaveInterval: null,
      startTime: Date.now(),
      violationCount: 0,
      submitted: false
    };

    // Check for saved answers
    const savedAnswers = Utils.storage.get(`exam_answers_${examId}`);
    if (savedAnswers) {
      examState.answers = savedAnswers.answers || {};
      examState.currentIndex = savedAnswers.currentIndex || 0;
    }

    // Setup exam UI
    setupExamUI(exam, questions);

    // Start timer
    startTimer();

    // Start auto-save
    startAutoSave();

    // Setup anti-cheat
    setupAntiCheat(examId);

    // Register student in session
    await Database.Sessions.updateStudentStatus(examId, Auth.getUid(), {
      status: 'taking_exam',
      progress: 0,
      currentQuestion: 0
    });

    // Heartbeat
    examState.heartbeatInterval = setInterval(() => {
      Database.Sessions.heartbeat(examId, Auth.getUid());
      // Update progress
      const answered = Object.keys(examState.answers).length;
      const progress = Math.round((answered / questions.length) * 100);
      Database.Sessions.updateStudentStatus(examId, Auth.getUid(), {
        status: 'taking_exam',
        progress,
        currentQuestion: examState.currentIndex
      });
    }, 10000);
  }

  function setupExamUI(exam, questions) {
    // Hide main app shell elements during exam
    document.getElementById('sidebar').style.display = 'none';
    document.querySelector('.main-content').style.marginLeft = '0';

    const content = document.getElementById('pageContent');
    content.className = '';
    content.style.padding = '0';

    content.innerHTML = `
      <div class="exam-container">
        <!-- Exam Header -->
        <div class="exam-header">
          <div class="exam-title-bar">${Utils.sanitize(exam.judul)}</div>
          <div class="exam-timer" id="examTimer">
            <i class="fas fa-clock"></i>
            <span id="examTimerText">${Utils.formatDuration(examState.timeRemaining)}</span>
          </div>
        </div>

        <!-- Exam Body -->
        <div class="exam-body">
          <div class="exam-question-area" id="examQuestionArea">
            <!-- Question rendered here -->
          </div>
          <div class="exam-navigator" id="examNavigator">
            <!-- Navigator rendered here -->
          </div>
        </div>

        <!-- Exam Bottom Actions -->
        <div class="exam-bottom-actions">
          <button class="btn btn-secondary" id="prevQuestionBtn" onclick="Siswa.prevQuestion()">
            <i class="fas fa-arrow-left"></i> Sebelumnya
          </button>
          <button class="btn btn-warning btn-sm" id="flagQuestionBtn" onclick="Siswa.toggleFlag()">
            <i class="fas fa-flag"></i> <span id="flagBtnText">Tandai</span>
          </button>
          <button class="btn btn-primary" id="nextQuestionBtn" onclick="Siswa.nextQuestion()">
            Selanjutnya <i class="fas fa-arrow-right"></i>
          </button>
          <button class="btn btn-success" onclick="Siswa.submitExam()">
            <i class="fas fa-paper-plane"></i> Selesai
          </button>
        </div>
      </div>
    `;

    // Render first question
    renderQuestion(examState.currentIndex);

    // Render navigator
    renderNavigator(questions);
  }

  function renderQuestion(index) {
    const question = examState.questions[index];
    if (!question) return;

    examState.currentIndex = index;

    // Update progress in session
    if (examState.examId && Auth.getUid()) {
      const progress = Math.round((Object.keys(examState.answers).length / examState.questions.length) * 100);
      Database.Sessions.updateStudentStatus(examState.examId, Auth.getUid(), {
        status: 'taking_exam',
        progress,
        currentQuestion: index
      });
    }

    const isFlagged = examState.flagged.has(index);
    const currentAnswer = examState.answers[index];

    const questionArea = document.getElementById('examQuestionArea');
    questionArea.scrollTop = 0;

    let html = `
      <div class="exam-question-card">
        <div class="exam-question-number">${index + 1}</div>
        <div class="exam-question-text">${Utils.sanitize(question.teks)}</div>
        ${question.gambar ? `<img src="${question.gambar}" alt="Gambar soal" style="max-width:100%;border-radius:8px;margin-bottom:16px;">` : ''}
    `;

    if (question.tipe === 'pg' && question.opsi) {
      // Get options and optionally shuffle
      let options = Object.entries(question.opsi);
      if (examState.examData.acakOpsi) {
        options = Utils.shuffleArray(options);
      }

      html += `
        <div class="exam-options">
          ${options.map(([letter, text], optIdx) => {
            // Map shuffled index back to original letter for answer storage
            const originalLetter = letter;
            const isSelected = currentAnswer === originalLetter;
            return `
              <div class="exam-option ${isSelected ? 'selected' : ''} ${isFlagged ? 'exam-option-flagged' : ''}" onclick="Siswa.selectOption(${index}, '${originalLetter}')">
                <div class="exam-option-letter">${letter}</div>
                <div class="exam-option-text">${Utils.sanitize(text)}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (question.tipe === 'essay') {
      html += `
        <textarea class="exam-essay-input" placeholder="Tulis jawaban Anda di sini..." id="essayAnswer" oninput="Siswa.saveEssayAnswer(${index}, this.value)">${currentAnswer || ''}</textarea>
      `;
    }

    html += '</div>';

    questionArea.innerHTML = html;

    // Update navigation buttons
    const prevBtn = document.getElementById('prevQuestionBtn');
    const nextBtn = document.getElementById('nextQuestionBtn');
    const flagBtnText = document.getElementById('flagBtnText');
    const flagBtn = document.getElementById('flagQuestionBtn');

    if (prevBtn) prevBtn.disabled = index === 0;
    if (nextBtn) {
      nextBtn.style.display = index === examState.questions.length - 1 ? 'none' : '';
    }

    if (flagBtnText) flagBtnText.textContent = isFlagged ? 'Hapus Tanda' : 'Tandai';
    if (flagBtn) {
      flagBtn.className = `btn btn-sm ${isFlagged ? 'btn-warning' : 'btn-secondary'}`;
    }

    // Update navigator highlight
    updateNavigatorHighlight();
  }

  function renderNavigator(questions) {
    const navigator = document.getElementById('examNavigator');
    if (!navigator) return;

    const answeredCount = Object.keys(examState.answers).length;

    navigator.innerHTML = `
      <div class="exam-navigator-header">
        <span>${answeredCount} / ${questions.length} dijawab</span>
      </div>
      <div class="exam-nav-grid">
        ${questions.map((_, i) => {
          const isAnswered = examState.answers[i] !== undefined && examState.answers[i] !== '';
          const isFlagged = examState.flagged.has(i);
          const isCurrent = i === examState.currentIndex;
          return `
            <button class="exam-nav-btn ${isAnswered ? 'answered' : ''} ${isFlagged ? 'flagged' : ''} ${isCurrent ? 'current' : ''}"
              onclick="Siswa.goToQuestion(${i})" title="Soal ${i + 1}">
              ${i + 1}
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  function updateNavigatorHighlight() {
    const buttons = document.querySelectorAll('.exam-nav-btn');
    buttons.forEach((btn, i) => {
      btn.classList.toggle('current', i === examState.currentIndex);
    });

    // Update answered count
    const header = document.querySelector('.exam-navigator-header span');
    if (header) {
      const answeredCount = Object.keys(examState.answers).length;
      header.textContent = `${answeredCount} / ${examState.questions.length} dijawab`;
    }
  }

  function selectOption(questionIndex, letter) {
    if (examState.submitted) return;
    examState.answers[questionIndex] = letter;
    renderQuestion(questionIndex);
    renderNavigator(examState.questions);
  }

  function saveEssayAnswer(questionIndex, text) {
    if (examState.submitted) return;
    examState.answers[questionIndex] = text;
  }

  function prevQuestion() {
    if (examState.currentIndex > 0) {
      renderQuestion(examState.currentIndex - 1);
    }
  }

  function nextQuestion() {
    if (examState.currentIndex < examState.questions.length - 1) {
      renderQuestion(examState.currentIndex + 1);
    }
  }

  function goToQuestion(index) {
    renderQuestion(index);
  }

  function toggleFlag() {
    const index = examState.currentIndex;
    if (examState.flagged.has(index)) {
      examState.flagged.delete(index);
    } else {
      examState.flagged.add(index);
    }
    renderQuestion(index);
    renderNavigator(examState.questions);
  }

  // Timer
  function startTimer() {
    updateTimerDisplay();

    examState.timerInterval = setInterval(() => {
      examState.timeRemaining--;

      if (examState.timeRemaining <= 0) {
        examState.timeRemaining = 0;
        clearInterval(examState.timerInterval);
        Utils.showToast('Waktu habis! Ujian otomatis dikumpulkan.', 'warning', 5000);
        autoSubmitExam('Waktu habis');
        return;
      }

      updateTimerDisplay();
    }, 1000);
  }

  function updateTimerDisplay() {
    const timerText = document.getElementById('examTimerText');
    const timerContainer = document.getElementById('examTimer');
    if (!timerText || !timerContainer) return;

    timerText.textContent = Utils.formatDuration(examState.timeRemaining);

    // Color changes
    const minutes = Math.floor(examState.timeRemaining / 60);
    timerContainer.classList.remove('warning', 'danger');
    if (minutes <= 1) {
      timerContainer.classList.add('danger');
    } else if (minutes <= 5) {
      timerContainer.classList.add('warning');
    }
  }

  // Auto-save
  function startAutoSave() {
    examState.autoSaveInterval = setInterval(() => {
      if (!examState.submitted) {
        Utils.storage.set(`exam_answers_${examState.examId}`, {
          answers: examState.answers,
          currentIndex: examState.currentIndex
        });
      }
    }, 30000); // Save every 30 seconds
  }

  // Anti-cheat
  function setupAntiCheat(examId) {
    // Visibility change detection (tab switching)
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Window blur detection
    window.addEventListener('blur', handleWindowBlur);
  }

  async function handleVisibilityChange() {
    if (document.hidden && !examState.submitted) {
      examState.violationCount++;
      const profile = Auth.getProfile();

      await Database.Violations.report(examState.examId, Auth.getUid(), {
        nama: profile?.nama || '',
        tipe: 'tab_switch',
        deskripsi: `Pergantian tab terdeteksi (${examState.violationCount}x)`,
        dilaporkanOleh: 'system'
      });

      if (examState.violationCount >= 1) {
        Utils.showToast('⚠️ Peringatan: Jangan meninggalkan halaman ujian!', 'error', 5000);
      }

      // Check max violations setting
      try {
        const settings = await Database.Settings.get();
        const maxViolations = settings.maxViolations || 5;
        if (examState.violationCount >= maxViolations) {
          Utils.showToast(`Pelanggaran melebihi batas (${maxViolations}). Ujian otomatis dikumpulkan.`, 'error', 8000);
          autoSubmitExam('Batas pelanggaran tercapai');
        }
      } catch (e) { /* silent */ }
    }
  }

  function handleWindowBlur() {
    if (!examState.submitted) {
      handleVisibilityChange();
    }
  }

  // Submit exam
  async function submitExam() {
    if (examState.submitted) return;

    const unanswered = examState.questions.length - Object.keys(examState.answers).filter(k => examState.answers[k] !== undefined && examState.answers[k] !== '').length;
    const flagged = examState.flagged.size;

    let message = 'Apakah Anda yakin ingin mengumpulkan ujian?';
    if (unanswered > 0) {
      message += ` Masih ada ${unanswered} soal yang belum dijawab.`;
    }
    if (flagged > 0) {
      message += ` ${flagged} soal masih ditandai untuk ditinjau.`;
    }

    const confirmed = await Utils.showConfirm(message, 'Kumpulkan Ujian', { okText: 'Ya, Kumpulkan' });
    if (!confirmed) return;

    await doSubmit();
  }

  async function autoSubmitExam(reason) {
    if (examState.submitted) return;
    Utils.showToast(`Ujian dikumpulkan otomatis: ${reason}`, 'warning', 6000);
    await doSubmit();
  }

  async function doSubmit() {
    examState.submitted = true;

    // Cleanup intervals
    clearInterval(examState.timerInterval);
    clearInterval(examState.autoSaveInterval);
    clearInterval(examState.heartbeatInterval);

    // Remove anti-cheat listeners
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('blur', handleWindowBlur);

    // Calculate score for PG questions
    let jumlahBenar = 0;
    let jumlahSalah = 0;
    let jumlahKosong = 0;
    let totalPoin = 0;
    let maxPoin = 0;

    examState.questions.forEach((q, i) => {
      const answer = examState.answers[i];
      maxPoin += (q.poin || 10);

      if (!answer && answer !== 0) {
        jumlahKosong++;
        return;
      }

      if (q.tipe === 'pg') {
        if (answer === q.jawabanBenar) {
          jumlahBenar++;
          totalPoin += (q.poin || 10);
        } else {
          jumlahSalah++;
        }
      } else {
        // Essay - manual grading needed
        jumlahBenar = 0; // Will be graded by teacher
        jumlahSalah = 0;
      }
    });

    const skor = maxPoin > 0 ? Math.round((totalPoin / maxPoin) * 100) : 0;
    const durasi = Math.round((Date.now() - examState.startTime) / 1000);
    const profile = Auth.getProfile();

    // Submit to database
    Utils.showLoading('Mengumpulkan ujian...');

    try {
      await Database.Results.submitExam(examState.examId, Auth.getUid(), examState.answers, {
        nama: profile?.nama || '',
        kelas: profile?.kelas || '',
        waktuMulai: examState.startTime,
        durasi,
        jumlahBenar,
        jumlahSalah,
        jumlahKosong: examState.questions.length - jumlahBenar - jumlahSalah,
        skor,
        status: examState.violationCount > 3 ? 'flagged' : 'completed',
        autoGraded: examState.examData.tipe !== 'essay'
      });

      // Clear local storage
      Utils.storage.remove(`exam_answers_${examState.examId}`);

      // Update student session
      await Database.Sessions.updateStudentStatus(examState.examId, Auth.getUid(), {
        status: 'finished',
        progress: 100,
        currentQuestion: examState.questions.length
      });

      Utils.hideLoading();
      Utils.showToast('Ujian berhasil dikumpulkan!', 'success');

      // Show result
      const result = await Database.Results.getStudentResult(examState.examId, Auth.getUid());
      showExamResult(examState.examId, result);
    } catch (error) {
      Utils.hideLoading();
      Utils.showToast('Gagal mengumpulkan ujian. Coba lagi.', 'error');
      console.error('[Siswa] Submit error:', error);
      examState.submitted = false;
    }
  }

  // ==========================================
  // VIEW RESULT
  // ==========================================
  async function showExamResult(examId, result) {
    // Restore app shell
    document.getElementById('sidebar').style.display = '';
    document.querySelector('.main-content').style.marginLeft = '';

    const content = document.getElementById('pageContent');
    content.className = 'page-content';
    content.style.padding = '';

    if (!result) {
      content.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-file-alt"></i></div>
          <h3>Hasil Belum Tersedia</h3>
          <button class="btn btn-primary" onclick="Router.navigate('/siswa')">Kembali ke Dashboard</button>
        </div>
      `;
      return;
    }

    const score = result.skor || 0;
    const scoreClass = score >= 80 ? 'excellent' : score >= 60 ? 'good' : score >= 40 ? 'average' : 'poor';

    content.innerHTML = `
      <div style="margin-bottom:16px;">
        <button class="btn btn-sm btn-secondary" onclick="Router.navigate('/siswa')">
          <i class="fas fa-arrow-left"></i> Kembali
        </button>
      </div>

      <div class="card">
        <div class="card-body">
          <div class="score-display">
            <div class="score-circle ${scoreClass}">
              <div class="score-value">${score}</div>
              <div class="score-label">Skor</div>
            </div>

            <div class="score-details">
              <div class="score-detail correct">
                <div class="score-detail-value">${result.jumlahBenar || 0}</div>
                <div class="score-detail-label">Benar</div>
              </div>
              <div class="score-detail wrong">
                <div class="score-detail-value">${result.jumlahSalah || 0}</div>
                <div class="score-detail-label">Salah</div>
              </div>
              <div class="score-detail unanswered">
                <div class="score-detail-value">${result.jumlahKosong || 0}</div>
                <div class="score-detail-label">Kosong</div>
              </div>
            </div>
          </div>

          <div style="text-align:center;margin-top:24px;padding:16px;background:var(--bg);border-radius:var(--radius-sm);">
            <div style="font-size:13px;color:var(--text-muted);">Status</div>
            <div style="font-size:18px;font-weight:700;margin-top:4px;" class="${score >= 70 ? 'text-success' : 'text-error'}">
              ${score >= 70 ? '✅ Lulus' : '❌ Tidak Lulus'}
            </div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:8px;">
              Durasi pengerjaan: ${Utils.formatDuration(result.durasi || 0)}
            </div>
          </div>

          ${result.status === 'flagged' ? `
            <div style="margin-top:16px;padding:12px;background:var(--warning-light);border-radius:var(--radius-sm);color:var(--warning);font-size:13px;">
              <i class="fas fa-exclamation-triangle"></i> Ujian ini ditandai karena terdeteksi pelanggaran.
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  async function startExam(examId) {
    const confirmed = await Utils.showConfirm(
      'Apakah Anda siap memulai ujian? Pastikan koneksi internet stabil.',
      'Mulai Ujian',
      { okText: 'Ya, Mulai' }
    );
    if (!confirmed) return;

    Router.navigate(`/siswa/exam?id=${examId}`);
  }

  // ==========================================
  // RESULTS PAGE
  // ==========================================
  async function renderResults() {
    Router.navigate('/siswa/history');
  }

  // ==========================================
  // HISTORY
  // ==========================================
  async function renderHistory() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Riwayat Ujian</h2>
      <div class="card">
        <div class="card-body">
          <div class="table-toolbar">
            <div class="search-input">
              <i class="fas fa-search"></i>
              <input type="text" id="historySearch" placeholder="Cari riwayat...">
            </div>
          </div>
          <div id="historyList">
            <div class="skeleton skeleton-card"></div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('historySearch')?.addEventListener('input', Utils.debounce(loadHistory, 300));
    await loadHistory();
  }

  async function loadHistory() {
    const search = document.getElementById('historySearch')?.value || '';
    const container = document.getElementById('historyList');
    if (!container) return;

    try {
      let history = await Database.Results.getStudentHistory(Auth.getUid());

      if (search) {
        const kw = search.toLowerCase();
        history = history.filter(h => (h.examId || '').toLowerCase().includes(kw));
      }

      if (history.length === 0) {
        container.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fas fa-history"></i></div>
            <h3>Belum Ada Riwayat</h3>
            <p>Anda belum pernah mengerjakan ujian.</p>
          </div>
        `;
      } else {
        container.innerHTML = history.map(h => {
          const score = h.skor || 0;
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 0;border-bottom:1px solid var(--border-light);cursor:pointer;" onclick="Siswa.viewHistoryResult('${h.examId}')">
              <div style="flex:1;min-width:0;">
                <div style="font-weight:600;">${Utils.sanitize(h.examId || 'Ujian')}</div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
                  ${Utils.formatDate(h.createdAt, 'datetime')}
                  ${h.status === 'flagged' ? ' · <span class="text-warning"><i class="fas fa-flag"></i> Ditandai</span>' : ''}
                </div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
                  Benar: ${h.jumlahBenar || 0} · Salah: ${h.jumlahSalah || 0} · Kosong: ${h.jumlahKosong || 0}
                </div>
              </div>
              <div style="text-align:center;padding:0 16px;">
                <div class="score-circle ${Utils.getScoreColor(score)}" style="width:56px;height:56px;border-width:3px;margin:0;">
                  <div class="score-value" style="font-size:20px;">${score}</div>
                </div>
                <div style="font-size:11px;margin-top:4px;color:var(--text-muted);">${score >= 70 ? 'Lulus' : 'Tidak Lulus'}</div>
              </div>
              <i class="fas fa-chevron-right" style="color:var(--text-light);"></i>
            </div>
          `;
        }).join('');
      }
    } catch (e) {
      container.innerHTML = '<p class="text-error text-center">Gagal memuat riwayat</p>';
    }
  }

  async function viewHistoryResult(examId) {
    const result = await Database.Results.getStudentResult(examId, Auth.getUid());
    showExamResult(examId, result);
  }

  // ==========================================
  // PROFILE
  // ==========================================
  async function renderProfile() {
    const content = document.getElementById('pageContent');
    const profile = Auth.getProfile();

    content.innerHTML = `
      <h2 class="mb-3">Profil Saya</h2>
      <div class="card">
        <div class="card-body">
          <div class="profile-card">
            <div class="profile-avatar" id="profileAvatarDisplay">
              ${profile?.photoUrl ? `<img src="${profile.photoUrl}" alt="">` : Utils.getInitials(profile?.nama || '?')}
            </div>
            <div class="profile-name">${Utils.sanitize(profile?.nama || '-')}</div>
            <div class="profile-role">
              <span class="badge badge-primary">${Utils.capitalize(profile?.role || 'siswa')}</span>
              ${profile?.kelas ? ` · Kelas ${Utils.sanitize(profile.kelas)}` : ''}
            </div>

            <div class="profile-info">
              <div class="profile-info-item">
                <i class="fas fa-envelope"></i>
                <span>${Utils.sanitize(profile?.email || '-')}</span>
              </div>
              ${profile?.nisn ? `
                <div class="profile-info-item">
                  <i class="fas fa-id-card"></i>
                  <span>NISN: ${Utils.sanitize(profile.nisn)}</span>
                </div>
              ` : ''}
              ${profile?.kelas ? `
                <div class="profile-info-item">
                  <i class="fas fa-chalkboard"></i>
                  <span>Kelas: ${Utils.sanitize(profile.kelas)}</span>
                </div>
              ` : ''}
              <div class="profile-info-item">
                <i class="fas fa-calendar"></i>
                <span>Bergabung: ${Utils.formatDate(profile?.createdAt, 'date')}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // Public API
  return {
    renderDashboard,
    renderTakeExam,
    startExam,
    selectOption,
    saveEssayAnswer,
    prevQuestion,
    nextQuestion,
    goToQuestion,
    toggleFlag,
    submitExam,
    renderResults,
    renderHistory,
    viewHistoryResult,
    renderProfile
  };
})();
