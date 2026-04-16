/**
 * ============================================
 * Guru (Teacher) Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Dashboard guru, bank soal, buat ujian,
 * jadwal ujian, dan hasil ujian.
 */

const Guru = (() => {
  // State
  let questionSearchKeyword = '';
  let questionCurrentPage = 1;
  const questionPerPage = 10;

  // ==========================================
  // DASHBOARD
  // ==========================================
  async function renderDashboard() {
    const content = document.getElementById('pageContent');
    const uid = Auth.getUid();

    content.innerHTML = `
      <h2 class="mb-3">Dashboard Guru</h2>

      <div class="stats-grid" id="guruStats">
        <div class="stat-card">
          <div class="stat-icon primary"><i class="fas fa-file-alt"></i></div>
          <div class="stat-info">
            <h4>Ujian Saya</h4>
            <div class="stat-value" id="gStatExams"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon success"><i class="fas fa-database"></i></div>
          <div class="stat-info">
            <h4>Bank Soal</h4>
            <div class="stat-value" id="gStatQuestions"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon info"><i class="fas fa-chart-line"></i></div>
          <div class="stat-info">
            <h4>Rata-rata Nilai</h4>
            <div class="stat-value" id="gStatAvg"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon warning"><i class="fas fa-calendar-check"></i></div>
          <div class="stat-info">
            <h4>Terjadwal</h4>
            <div class="stat-value" id="gStatScheduled"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
      </div>

      <!-- Ujian Terbaru -->
      <div class="card">
        <div class="card-header">
          <h3><i class="fas fa-file-alt text-primary"></i> Ujian Terbaru</h3>
          <button class="btn btn-primary btn-sm" onclick="Router.navigate('/guru/exams/create')">
            <i class="fas fa-plus"></i> Buat Ujian
          </button>
        </div>
        <div class="card-body" id="recentExams">
          <div class="skeleton skeleton-card"></div>
        </div>
      </div>
    `;

    try {
      const [exams, questions] = await Promise.all([
        Database.Exams.getByGuru(uid),
        Database.Questions.getByGuru(uid)
      ]);

      // Stats
      document.getElementById('gStatExams').textContent = exams.length;
      document.getElementById('gStatQuestions').textContent = questions.length;
      document.getElementById('gStatScheduled').textContent = exams.filter(e => e.status === 'scheduled').length;

      // Calculate average
      let totalScore = 0, totalResults = 0;
      for (const exam of exams) {
        if (exam.status === 'completed' || exam.status === 'active') {
          const results = await Database.Results.getExamResults(exam.examId);
          results.forEach(r => { totalScore += (r.skor || 0); totalResults++; });
        }
      }
      document.getElementById('gStatAvg').textContent = totalResults > 0 ? (totalScore / totalResults).toFixed(0) : '-';

      // Recent exams
      const recentEl = document.getElementById('recentExams');
      if (exams.length === 0) {
        recentEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fas fa-file-alt"></i></div>
            <h3>Belum Ada Ujian</h3>
            <p>Mulai buat ujian pertama Anda.</p>
            <button class="btn btn-primary" onclick="Router.navigate('/guru/exams/create')">
              <i class="fas fa-plus"></i> Buat Ujian
            </button>
          </div>
        `;
      } else {
        recentEl.innerHTML = exams.slice(0, 5).map(e => `
          <div class="question-card">
            <div class="question-card-header">
              <div>
                <div style="font-weight:600;font-size:15px;">${Utils.sanitize(e.judul)}</div>
                <div style="font-size:12px;color:var(--text-muted);">${Utils.sanitize(e.mataPelajaran || '')} · ${e.jumlahSoal || 0} soal · ${e.durasi || 60} menit</div>
              </div>
              <span class="badge ${Utils.getStatusBadge(e.status)}">${Utils.getStatusLabel(e.status)}</span>
            </div>
            <div class="btn-group" style="margin-top:8px;">
              <button class="btn btn-sm btn-outline" onclick="Guru.editExam('${e.examId}')">
                <i class="fas fa-edit"></i> Edit
              </button>
              <button class="btn btn-sm btn-secondary" onclick="Guru.viewExamResults('${e.examId}')">
                <i class="fas fa-chart-pie"></i> Hasil
              </button>
            </div>
          </div>
        `).join('');
      }
    } catch (error) {
      console.error('[Guru] Gagal load dashboard:', error);
    }
  }

  // ==========================================
  // QUESTION BANK
  // ==========================================
  async function renderQuestionBank() {
    const content = document.getElementById('pageContent');
    const uid = Auth.getUid();

    content.innerHTML = `
      <div class="flex items-center justify-between mb-3" style="flex-wrap:wrap;gap:12px;">
        <h2>Bank Soal</h2>
        <button class="btn btn-primary" onclick="Guru.showAddQuestionModal()">
          <i class="fas fa-plus"></i> Tambah Soal
        </button>
      </div>

      <div class="card">
        <div class="card-body">
          <div class="table-toolbar">
            <div class="search-input">
              <i class="fas fa-search"></i>
              <input type="text" id="questionSearchInput" placeholder="Cari soal..." value="${Utils.sanitize(questionSearchKeyword)}">
            </div>
            <select class="form-control" id="questionFilterDifficulty" style="max-width:140px;">
              <option value="">Semua Tingkat</option>
              <option value="mudah">Mudah</option>
              <option value="sedang">Sedang</option>
              <option value="sulit">Sulit</option>
            </select>
            <select class="form-control" id="questionFilterType" style="max-width:140px;">
              <option value="">Semua Tipe</option>
              <option value="pg">Pilihan Ganda</option>
              <option value="essay">Essay</option>
            </select>
          </div>

          <div id="questionsList">
            <div class="skeleton skeleton-card"></div>
            <div class="skeleton skeleton-card"></div>
          </div>

          <div class="table-pagination" id="questionsPagination"></div>
        </div>
      </div>
    `;

    // Event listeners
    document.getElementById('questionSearchInput').addEventListener('input', Utils.debounce(e => {
      questionSearchKeyword = e.target.value;
      questionCurrentPage = 1;
      loadQuestions();
    }, 300));
    document.getElementById('questionFilterDifficulty').addEventListener('change', () => { questionCurrentPage = 1; loadQuestions(); });
    document.getElementById('questionFilterType').addEventListener('change', () => { questionCurrentPage = 1; loadQuestions(); });

    await loadQuestions();
  }

  async function loadQuestions() {
    const difficulty = document.getElementById('questionFilterDifficulty')?.value || '';
    const type = document.getElementById('questionFilterType')?.value || '';
    const listEl = document.getElementById('questionsList');
    const paginationEl = document.getElementById('questionsPagination');
    if (!listEl) return;

    try {
      let questions = await Database.Questions.getByGuru(Auth.getUid());

      // Filter
      if (questionSearchKeyword) {
        const kw = questionSearchKeyword.toLowerCase();
        questions = questions.filter(q =>
          (q.teks && q.teks.toLowerCase().includes(kw)) ||
          (q.kategori && q.kategori.toLowerCase().includes(kw))
        );
      }
      if (difficulty) questions = questions.filter(q => q.tingkatKesulitan === difficulty);
      if (type) questions = questions.filter(q => q.tipe === type);

      // Pagination
      const totalPages = Math.ceil(questions.length / questionPerPage) || 1;
      const start = (questionCurrentPage - 1) * questionPerPage;
      const paginated = questions.slice(start, start + questionPerPage);

      if (paginated.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fas fa-database"></i></div>
            <h3>Tidak Ada Soal</h3>
            <p>Mulai tambahkan soal ke bank soal Anda.</p>
          </div>
        `;
      } else {
        const diffColors = { mudah: 'badge-success', sedang: 'badge-warning', sulit: 'badge-error' };
        const typeLabels = { pg: 'Pilihan Ganda', essay: 'Essay' };

        listEl.innerHTML = paginated.map(q => `
          <div class="question-card">
            <div class="question-card-header">
              <div>
                <span class="badge ${diffColors[q.tingkatKesulitan] || 'badge-muted'}">${Utils.capitalize(q.tingkatKesulitan || 'sedang')}</span>
                <span class="badge badge-info">${typeLabels[q.tipe] || q.tipe}</span>
                ${q.kategori ? `<span class="badge badge-muted">${Utils.sanitize(q.kategori)}</span>` : ''}
              </div>
              <div class="btn-group">
                <button class="btn btn-icon btn-sm" onclick="Guru.showEditQuestionModal('${q.questionId}')"><i class="fas fa-edit"></i></button>
                <button class="btn btn-icon btn-sm text-error" onclick="Guru.deleteQuestion('${q.questionId}')"><i class="fas fa-trash"></i></button>
              </div>
            </div>
            <div class="question-card-text">${Utils.sanitize(q.teks)}</div>
            ${q.tipe === 'pg' ? `
              <div class="question-card-meta">
                <span><i class="fas fa-check-circle"></i> Jawaban: <strong>${Utils.sanitize(q.jawabanBenar)}</strong></span>
                <span><i class="fas fa-star"></i> ${q.poin || 10} poin</span>
              </div>
            ` : `
              <div class="question-card-meta">
                <span><i class="fas fa-star"></i> ${q.poin || 10} poin</span>
              </div>
            `}
          </div>
        `).join('');
      }

      // Pagination
      if (paginationEl) {
        paginationEl.innerHTML = `
          <span class="pagination-info">${start + 1}-${Math.min(start + questionPerPage, questions.length)} dari ${questions.length}</span>
          <div class="pagination-controls">
            <button ${questionCurrentPage <= 1 ? 'disabled' : ''} onclick="Guru.goToQuestionPage(${questionCurrentPage - 1})"><i class="fas fa-chevron-left"></i></button>
            ${Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
              let page;
              if (totalPages <= 5) page = i + 1;
              else if (questionCurrentPage <= 3) page = i + 1;
              else if (questionCurrentPage >= totalPages - 2) page = totalPages - 4 + i;
              else page = questionCurrentPage - 2 + i;
              return `<button class="${page === questionCurrentPage ? 'active' : ''}" onclick="Guru.goToQuestionPage(${page})">${page}</button>`;
            }).join('')}
            <button ${questionCurrentPage >= totalPages ? 'disabled' : ''} onclick="Guru.goToQuestionPage(${questionCurrentPage + 1})"><i class="fas fa-chevron-right"></i></button>
          </div>
        `;
      }
    } catch (e) {
      listEl.innerHTML = '<p class="text-center text-error">Gagal memuat soal</p>';
    }
  }

  function goToQuestionPage(page) {
    questionCurrentPage = page;
    loadQuestions();
  }

  function showAddQuestionModal() {
    showModal('questionModal', 'Tambah Soal Baru', getQuestionFormHtml(), async () => {
      const data = getQuestionFormData();
      if (!data) return;

      data.guruId = Auth.getUid();
      Utils.showLoading('Menyimpan soal...');
      const result = await Database.Questions.create(data);
      Utils.hideLoading();

      if (result.success) {
        Utils.showToast('Soal berhasil ditambahkan', 'success');
        document.getElementById('questionModal')?.remove();
        loadQuestions();
      } else {
        Utils.showToast(result.error, 'error');
      }
    });
  }

  async function showEditQuestionModal(questionId) {
    Utils.showLoading('Memuat...');
    const question = await Database.Questions.get(questionId);
    Utils.hideLoading();

    if (!question) { Utils.showToast('Soal tidak ditemukan', 'error'); return; }

    showModal('questionModal', 'Edit Soal', getQuestionFormHtml(question), async () => {
      const data = getQuestionFormData();
      if (!data) return;

      Utils.showLoading('Menyimpan...');
      const result = await Database.Questions.update(questionId, data);
      Utils.hideLoading();

      if (result.success) {
        Utils.showToast('Soal berhasil diperbarui', 'success');
        document.getElementById('questionModal')?.remove();
        loadQuestions();
      } else {
        Utils.showToast(result.error, 'error');
      }
    });
  }

  function getQuestionFormHtml(question = {}) {
    const isEdit = !!question.questionId;
    const isPg = (question.tipe || 'pg') === 'pg';

    return `
      <div class="form-group">
        <label>Tipe Soal</label>
        <select id="qFormType" class="form-control" onchange="Guru.toggleQuestionOptions()">
          <option value="pg" ${isPg ? 'selected' : ''}>Pilihan Ganda</option>
          <option value="essay" ${!isPg ? 'selected' : ''}>Essay</option>
        </select>
      </div>
      <div class="form-group">
        <label>Teks Soal <span class="required">*</span></label>
        <textarea id="qFormText" class="form-control" rows="4" placeholder="Tulis soal di sini...">${Utils.sanitize(question.teks || '')}</textarea>
      </div>
      <div id="qOptionsContainer" style="${isPg ? '' : 'display:none'}">
        <label style="font-weight:600;font-size:13px;margin-bottom:8px;display:block;">Pilihan Jawaban</label>
        ${['A', 'B', 'C', 'D', 'E'].map(letter => `
          <div class="form-row" style="margin-bottom:8px;align-items:center;">
            <div style="width:30px;font-weight:700;text-align:center;">${letter}</div>
            <input type="text" class="form-control" id="qFormOpt${letter}" value="${Utils.sanitize((question.opsi && question.opsi[letter]) || '')}" placeholder="Pilihan ${letter}">
          </div>
        `).join('')}
        <div class="form-group mt-1">
          <label>Jawaban Benar <span class="required">*</span></label>
          <select id="qFormAnswer" class="form-control" style="max-width:120px;">
            <option value="">Pilih...</option>
            ${['A', 'B', 'C', 'D', 'E'].map(l => `<option value="${l}" ${question.jawabanBenar === l ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Kategori</label>
          <input type="text" id="qFormCategory" class="form-control" value="${Utils.sanitize(question.kategori || '')}" placeholder="Contoh: Aljabar">
        </div>
        <div class="form-group">
          <label>Tingkat Kesulitan</label>
          <select id="qFormDifficulty" class="form-control">
            <option value="mudah" ${question.tingkatKesulitan === 'mudah' ? 'selected' : ''}>Mudah</option>
            <option value="sedang" ${question.tingkatKesulitan === 'sedang' ? 'selected' : ''}>Sedang</option>
            <option value="sulit" ${question.tingkatKesulitan === 'sulit' ? 'selected' : ''}>Sulit</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Mata Pelajaran</label>
          <input type="text" id="qFormSubject" class="form-control" value="${Utils.sanitize(question.mataPelajaran || '')}" placeholder="Mata pelajaran">
        </div>
        <div class="form-group">
          <label>Poin</label>
          <input type="number" id="qFormPoints" class="form-control" value="${question.poin || 10}" min="1" max="100">
        </div>
      </div>
      <div class="form-group">
        <label>Pembahasan (opsional)</label>
        <textarea id="qFormExplanation" class="form-control" rows="2" placeholder="Pembahasan jawaban...">${Utils.sanitize(question.pembahasan || '')}</textarea>
      </div>
    `;
  }

  function toggleQuestionOptions() {
    const type = document.getElementById('qFormType')?.value;
    const container = document.getElementById('qOptionsContainer');
    if (container) container.style.display = type === 'pg' ? '' : 'none';
  }

  function getQuestionFormData() {
    const tipe = document.getElementById('qFormType').value;
    const teks = document.getElementById('qFormText').value.trim();

    if (!teks) {
      Utils.showToast('Teks soal wajib diisi', 'error');
      return null;
    }

    const data = {
      teks,
      tipe,
      kategori: document.getElementById('qFormCategory').value.trim(),
      tingkatKesulitan: document.getElementById('qFormDifficulty').value,
      mataPelajaran: document.getElementById('qFormSubject').value.trim(),
      poin: Number(document.getElementById('qFormPoints').value) || 10,
      pembahasan: document.getElementById('qFormExplanation').value.trim()
    };

    if (tipe === 'pg') {
      const opsi = {};
      ['A', 'B', 'C', 'D', 'E'].forEach(l => {
        const val = document.getElementById(`qFormOpt${l}`).value.trim();
        if (val) opsi[l] = val;
      });

      const jawabanBenar = document.getElementById('qFormAnswer').value;
      if (!jawabanBenar || !opsi[jawabanBenar]) {
        Utils.showToast('Pilih jawaban benar dan isi pilihan jawaban', 'error');
        return null;
      }

      data.opsi = opsi;
      data.jawabanBenar = jawabanBenar;
    }

    return data;
  }

  async function deleteQuestion(questionId) {
    const confirmed = await Utils.showConfirm('Hapus soal ini?', 'Hapus Soal', { type: 'danger' });
    if (!confirmed) return;

    await Database.Questions.delete(questionId);
    Utils.showToast('Soal berhasil dihapus', 'success');
    loadQuestions();
  }

  // ==========================================
  // CREATE EXAM
  // ==========================================
  async function renderCreateExam() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Buat Ujian Baru</h2>
      <div class="card">
        <div class="card-body">
          <div class="form-group">
            <label>Judul Ujian <span class="required">*</span></label>
            <input type="text" id="examJudul" class="form-control" placeholder="Contoh: UTS Matematika Semester 1">
          </div>
          <div class="form-group">
            <label>Deskripsi (opsional)</label>
            <textarea id="examDeskripsi" class="form-control" rows="2" placeholder="Deskripsi ujian..."></textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Mata Pelajaran</label>
              <input type="text" id="examMapel" class="form-control" placeholder="Mata pelajaran">
            </div>
            <div class="form-group">
              <label>Kelas</label>
              <input type="text" id="examKelas" class="form-control" placeholder="Contoh: X IPA 1, X IPA 2">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Durasi (menit) <span class="required">*</span></label>
              <input type="number" id="examDurasi" class="form-control" value="60" min="10" max="300">
            </div>
            <div class="form-group">
              <label>Nilai KKM</label>
              <input type="number" id="examKkm" class="form-control" value="70" min="0" max="100">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Tipe Soal</label>
              <select id="examTipe" class="form-control">
                <option value="pg">Pilihan Ganda</option>
                <option value="essay">Essay</option>
                <option value="campuran">Campuran</option>
              </select>
            </div>
            <div class="form-group">
              <label>&nbsp;</label>
              <div style="display:flex;gap:16px;padding-top:8px;">
                <label class="form-check">
                  <input type="checkbox" id="examAcakSoal"> Acak Soal
                </label>
                <label class="form-check">
                  <input type="checkbox" id="examAcakOpsi"> Acak Opsi
                </label>
              </div>
            </div>
          </div>

          <hr style="margin:20px 0;border:none;border-top:1px solid var(--border-light);">

          <h4 class="mb-2">Pilih Soal dari Bank Soal</h4>
          <div id="examQuestionSelector" style="max-height:400px;overflow-y:auto;">
            <div class="skeleton skeleton-card"></div>
          </div>

          <div class="mt-2">
            <button class="btn btn-success btn-sm" onclick="Guru.addNewQuestionInExam()">
              <i class="fas fa-plus"></i> Buat Soal Baru
            </button>
          </div>

          <div class="form-actions mt-3">
            <button class="btn btn-secondary" onclick="Router.navigate('/guru')">Batal</button>
            <button class="btn btn-primary" onclick="Guru.saveExam()">
              <i class="fas fa-save"></i> Simpan Ujian
            </button>
          </div>
        </div>
      </div>
    `;

    await loadQuestionSelector();
  }

  let selectedQuestionIds = new Set();

  async function loadQuestionSelector() {
    const container = document.getElementById('examQuestionSelector');
    if (!container) return;

    try {
      const questions = await Database.Questions.getByGuru(Auth.getUid());

      if (questions.length === 0) {
        container.innerHTML = '<p class="text-muted text-center">Belum ada soal di bank soal.</p>';
        return;
      }

      container.innerHTML = questions.map(q => `
        <div class="question-card" style="padding:12px 16px;margin-bottom:8px;">
          <label class="form-check" style="width:100%;">
            <input type="checkbox" class="exam-question-checkbox" value="${q.questionId}" onchange="Guru.updateSelectedQuestions()">
            <div style="flex:1;">
              <div style="font-size:14px;">${Utils.sanitize(q.teks).substring(0, 100)}${q.teks.length > 100 ? '...' : ''}</div>
              <div style="font-size:12px;color:var(--text-muted);">
                ${Utils.capitalize(q.tingkatKesulitan || '-')} · ${q.tipe === 'pg' ? 'PG' : 'Essay'} · ${q.poin || 10} poin
              </div>
            </div>
          </label>
        </div>
      `).join('');
    } catch (e) {
      container.innerHTML = '<p class="text-error text-center">Gagal memuat soal</p>';
    }
  }

  function updateSelectedQuestions() {
    selectedQuestionIds = new Set();
    document.querySelectorAll('.exam-question-checkbox:checked').forEach(cb => {
      selectedQuestionIds.add(cb.value);
    });
  }

  function addNewQuestionInExam() {
    showAddQuestionModal();
    // After adding, refresh the selector
    Utils.eventBus.on('question:added', () => {
      loadQuestionSelector();
    });
  }

  async function saveExam() {
    const judul = document.getElementById('examJudul')?.value.trim();
    if (!judul) { Utils.showToast('Judul ujian wajib diisi', 'error'); return; }

    const examData = {
      judul,
      deskripsi: document.getElementById('examDeskripsi')?.value.trim(),
      guruId: Auth.getUid(),
      guruNama: Auth.getProfile()?.nama || '',
      mataPelajaran: document.getElementById('examMapel')?.value.trim(),
      kelas: (document.getElementById('examKelas')?.value || '').split(',').map(s => s.trim()).filter(Boolean),
      durasi: Number(document.getElementById('examDurasi')?.value) || 60,
      nilaiKkm: Number(document.getElementById('examKkm')?.value) || 70,
      tipe: document.getElementById('examTipe')?.value || 'pg',
      acakSoal: document.getElementById('examAcakSoal')?.checked || false,
      acakOpsi: document.getElementById('examAcakOpsi')?.checked || false,
      soalIds: Array.from(selectedQuestionIds),
      jumlahSoal: selectedQuestionIds.size
    };

    Utils.showLoading('Menyimpan ujian...');
    const result = await Database.Exams.create(examData);
    Utils.hideLoading();

    if (result.success) {
      Utils.showToast('Ujian berhasil dibuat', 'success');
      Router.navigate('/guru');

      // Notify
      Database.Logs.add({
        uid: Auth.getUid(),
        nama: Auth.getProfile()?.nama,
        aksi: 'create_exam',
        detail: `Membuat ujian: ${judul}`
      });
    } else {
      Utils.showToast(result.error, 'error');
    }
  }

  // ==========================================
  // EDIT EXAM
  // ==========================================
  async function renderEditExam() {
    const hash = window.location.hash;
    const examId = new URLSearchParams(hash.split('?')[1]).get('id');
    if (!examId) { Router.navigate('/guru'); return; }

    Utils.showLoading('Memuat...');
    const exam = await Database.Exams.get(examId);
    Utils.hideLoading();

    if (!exam) { Utils.showToast('Ujian tidak ditemukan', 'error'); Router.navigate('/guru'); return; }

    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Edit Ujian</h2>
      <div class="card">
        <div class="card-body">
          <div class="form-group">
            <label>Judul Ujian <span class="required">*</span></label>
            <input type="text" id="editExamJudul" class="form-control" value="${Utils.sanitize(exam.judul)}">
          </div>
          <div class="form-group">
            <label>Deskripsi</label>
            <textarea id="editExamDeskripsi" class="form-control" rows="2">${Utils.sanitize(exam.deskripsi || '')}</textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Mata Pelajaran</label>
              <input type="text" id="editExamMapel" class="form-control" value="${Utils.sanitize(exam.mataPelajaran || '')}">
            </div>
            <div class="form-group">
              <label>Durasi (menit)</label>
              <input type="number" id="editExamDurasi" class="form-control" value="${exam.durasi || 60}" min="10" max="300">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Nilai KKM</label>
              <input type="number" id="editExamKkm" class="form-control" value="${exam.nilaiKkm || 70}" min="0" max="100">
            </div>
            <div class="form-group">
              <label>Status</label>
              <select id="editExamStatus" class="form-control">
                <option value="draft" ${exam.status === 'draft' ? 'selected' : ''}>Draft</option>
                <option value="scheduled" ${exam.status === 'scheduled' ? 'selected' : ''}>Terjadwal</option>
              </select>
            </div>
          </div>
          <div class="form-actions mt-3">
            <button class="btn btn-secondary" onclick="Router.navigate('/guru')">Batal</button>
            <button class="btn btn-primary" onclick="Guru.updateExam('${examId}')">
              <i class="fas fa-save"></i> Simpan Perubahan
            </button>
          </div>
        </div>
      </div>
    `;
  }

  async function editExam(examId) {
    Router.navigate(`/guru/exams/edit?id=${examId}`);
  }

  async function updateExam(examId) {
    const judul = document.getElementById('editExamJudul')?.value.trim();
    if (!judul) { Utils.showToast('Judul wajib diisi', 'error'); return; }

    Utils.showLoading('Menyimpan...');
    await Database.Exams.update(examId, {
      judul,
      deskripsi: document.getElementById('editExamDeskripsi')?.value.trim(),
      mataPelajaran: document.getElementById('editExamMapel')?.value.trim(),
      durasi: Number(document.getElementById('editExamDurasi')?.value) || 60,
      nilaiKkm: Number(document.getElementById('editExamKkm')?.value) || 70,
      status: document.getElementById('editExamStatus')?.value || 'draft'
    });
    Utils.hideLoading();

    Utils.showToast('Ujian berhasil diperbarui', 'success');
    Router.navigate('/guru');
  }

  // ==========================================
  // SCHEDULE EXAM
  // ==========================================
  async function renderScheduleExam() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Jadwal Ujian</h2>
      <div class="card">
        <div class="card-body">
          <div id="scheduleList">
            <div class="skeleton skeleton-card"></div>
          </div>
        </div>
      </div>
    `;

    try {
      const exams = await Database.Exams.getByGuru(Auth.getUid());
      const listEl = document.getElementById('scheduleList');

      const scheduledExams = exams.filter(e => e.status === 'draft' || e.status === 'scheduled');

      if (scheduledExams.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fas fa-calendar-plus"></i></div>
            <h3>Tidak Ada Ujian Terjadwal</h3>
            <p>Buat ujian baru atau jadwalkan ujian draft.</p>
            <button class="btn btn-primary" onclick="Router.navigate('/guru/exams/create')">
              <i class="fas fa-plus"></i> Buat Ujian
            </button>
          </div>
        `;
      } else {
        listEl.innerHTML = scheduledExams.map(e => `
          <div class="question-card">
            <div class="question-card-header">
              <div>
                <div style="font-weight:600;">${Utils.sanitize(e.judul)}</div>
                <div style="font-size:12px;color:var(--text-muted);">${Utils.sanitize(e.mataPelajaran || '')} · ${e.jumlahSoal || 0} soal</div>
              </div>
              <span class="badge ${Utils.getStatusBadge(e.status)}">${Utils.getStatusLabel(e.status)}</span>
            </div>
            <div class="form-row" style="margin-top:12px;">
              <div class="form-group" style="margin-bottom:0;">
                <label style="font-size:12px;">Jadwal Mulai</label>
                <input type="datetime-local" class="form-control" id="scheduleStart_${e.examId}" value="${e.jadwalMulai || ''}">
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label style="font-size:12px;">Jadwal Selesai</label>
                <input type="datetime-local" class="form-control" id="scheduleEnd_${e.examId}" value="${e.jadwalSelesai || ''}">
              </div>
            </div>
            <div class="btn-group mt-2">
              <button class="btn btn-success btn-sm" onclick="Guru.scheduleExam('${e.examId}')">
                <i class="fas fa-calendar-check"></i> Simpan Jadwal
              </button>
              <button class="btn btn-primary btn-sm" onclick="Guru.activateExam('${e.examId}')">
                <i class="fas fa-play"></i> Mulai Sekarang
              </button>
            </div>
          </div>
        `).join('');
      }
    } catch (e) {
      console.error('[Guru] Gagal load schedule:', e);
    }
  }

  async function scheduleExam(examId) {
    const jadwalMulai = document.getElementById(`scheduleStart_${examId}`)?.value;
    const jadwalSelesai = document.getElementById(`scheduleEnd_${examId}`)?.value;

    if (!jadwalMulai) { Utils.showToast('Pilih jadwal mulai', 'warning'); return; }

    const startTime = new Date(jadwalMulai).getTime();
    const now = Date.now();

    if (startTime <= now) {
      Utils.showToast('Jadwal mulai harus di masa depan', 'warning');
      return;
    }

    Utils.showLoading('Menyimpan jadwal...');
    await Database.Exams.update(examId, {
      status: 'scheduled',
      jadwalMulai: startTime,
      jadwalSelesai: jadwalSelesai ? new Date(jadwalSelesai).getTime() : null
    });
    Utils.hideLoading();

    Utils.showToast('Jadwal berhasil disimpan', 'success');
  }

  async function activateExam(examId) {
    const confirmed = await Utils.showConfirm('Mulai ujian sekarang? Siswa dapat langsung mengakses ujian.', 'Mulai Ujian');
    if (!confirmed) return;

    Utils.showLoading('Memulai ujian...');
    await Database.Exams.startSession(examId);
    Utils.hideLoading();

    Utils.showToast('Ujian berhasil dimulai!', 'success');
    renderScheduleExam();
  }

  // ==========================================
  // RESULTS
  // ==========================================
  async function renderResults() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Hasil Ujian</h2>
      <div class="card">
        <div class="card-body">
          <div class="table-toolbar">
            <div class="search-input">
              <i class="fas fa-search"></i>
              <input type="text" id="resultExamSearch" placeholder="Cari ujian...">
            </div>
          </div>
          <div id="resultsExamList">
            <div class="skeleton skeleton-card"></div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('resultExamSearch')?.addEventListener('input', Utils.debounce(loadResultsList, 300));
    await loadResultsList();
  }

  async function loadResultsList() {
    const search = document.getElementById('resultExamSearch')?.value || '';
    const container = document.getElementById('resultsExamList');
    if (!container) return;

    try {
      let exams = await Database.Exams.getByGuru(Auth.getUid());

      if (search) {
        const kw = search.toLowerCase();
        exams = exams.filter(e => e.judul.toLowerCase().includes(kw));
      }

      if (exams.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Tidak ada ujian</p></div>';
        return;
      }

      const resultsData = await Promise.all(
        exams.map(async e => {
          const results = await Database.Results.getExamResults(e.examId);
          return { ...e, results };
        })
      );

      container.innerHTML = resultsData.map(e => {
        const total = e.results.length;
        const avg = total > 0 ? (e.results.reduce((s, r) => s + (r.skor || 0), 0) / total).toFixed(1) : '-';
        const passed = total > 0 ? e.results.filter(r => r.skor >= (e.nilaiKkm || 70)).length : 0;

        return `
          <div class="question-card">
            <div class="question-card-header">
              <div>
                <div style="font-weight:600;">${Utils.sanitize(e.judul)}</div>
                <div style="font-size:12px;color:var(--text-muted);">${Utils.sanitize(e.mataPelajaran || '')}</div>
              </div>
              <span class="badge ${Utils.getStatusBadge(e.status)}">${Utils.getStatusLabel(e.status)}</span>
            </div>
            <div style="display:flex;gap:24px;margin-top:8px;font-size:13px;">
              <span><strong>${total}</strong> Peserta</span>
              <span>Rata-rata: <strong>${avg}</strong></span>
              <span class="text-success">Lulus: <strong>${passed}</strong></span>
              <span class="text-error">Tidak: <strong>${total - passed}</strong></span>
            </div>
            <div class="btn-group mt-2">
              <button class="btn btn-sm btn-secondary" onclick="Guru.viewExamResults('${e.examId}')">
                <i class="fas fa-chart-pie"></i> Detail
              </button>
            </div>
          </div>
        `;
      }).join('');
    } catch (e) {
      container.innerHTML = '<p class="text-error">Gagal memuat</p>';
    }
  }

  async function viewExamResults(examId) {
    Router.navigate('/guru/results');

    Utils.showLoading('Memuat hasil...');
    const exam = await Database.Exams.get(examId);
    const results = await Database.Results.getExamResults(examId);
    Utils.hideLoading();

    const content = document.getElementById('pageContent');
    if (!exam) {
      content.innerHTML = '<div class="empty-state"><p>Ujian tidak ditemukan</p></div>';
      return;
    }

    const total = results.length;
    const avg = total > 0 ? (results.reduce((s, r) => s + (r.skor || 0), 0) / total).toFixed(1) : 0;

    content.innerHTML = `
      <div style="margin-bottom:16px;">
        <button class="btn btn-sm btn-secondary" onclick="Guru.renderResults()">
          <i class="fas fa-arrow-left"></i> Kembali
        </button>
      </div>
      <h2 class="mb-3">Hasil: ${Utils.sanitize(exam.judul)}</h2>

      <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));">
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Peserta</h4><div class="stat-value">${total}</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Rata-rata</h4><div class="stat-value">${avg}</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Tertinggi</h4><div class="stat-value" style="color:var(--success);">${total > 0 ? Math.max(...results.map(r => r.skor || 0)) : 0}</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Terendah</h4><div class="stat-value" style="color:var(--error);">${total > 0 ? Math.min(...results.map(r => r.skor || 0)) : 0}</div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-body">
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>No</th>
                  <th>Nama</th>
                  <th>Kelas</th>
                  <th>Skor</th>
                  <th>Benar</th>
                  <th>Salah</th>
                  <th>Waktu</th>
                </tr>
              </thead>
              <tbody>
                ${total === 0 ? '<tr><td colspan="7" class="text-center text-muted">Belum ada yang mengerjakan</td></tr>' :
                results.map((r, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td>${Utils.sanitize(r.nama || '-')}</td>
                    <td>${Utils.sanitize(r.kelas || '-')}</td>
                    <td><strong class="${(r.skor || 0) >= (exam.nilaiKkm || 70) ? 'text-success' : 'text-error'}">${r.skor || 0}</strong></td>
                    <td class="text-success">${r.jumlahBenar || 0}</td>
                    <td class="text-error">${r.jumlahSalah || 0}</td>
                    <td style="font-size:13px;">${Utils.formatDate(r.waktuSelesai, 'time')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  // ==========================================
  // MODAL HELPER
  // ==========================================
  function showModal(id, title, bodyHtml, onSave, size = '') {
    const existing = document.getElementById(id);
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = id;
    modal.className = `modal ${size}`;
    modal.style.display = 'flex';
    modal.innerHTML = `
      <div class="modal-backdrop"></div>
      <div class="modal-container ${size}">
        <div class="modal-header">
          <h3>${title}</h3>
          <button class="modal-close" onclick="document.getElementById('${id}').remove()"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${onSave ? `
          <div class="modal-footer">
            <button class="btn btn-secondary" onclick="document.getElementById('${id}').remove()">Batal</button>
            <button class="btn btn-primary" id="${id}SaveBtn"><i class="fas fa-save"></i> Simpan</button>
          </div>
        ` : ''}
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('.modal-backdrop').addEventListener('click', () => modal.remove());
    if (onSave) document.getElementById(`${id}SaveBtn`).addEventListener('click', onSave);
  }

  // Public API
  return {
    renderDashboard,
    renderQuestionBank,
    showAddQuestionModal,
    showEditQuestionModal,
    toggleQuestionOptions,
    deleteQuestion,
    goToQuestionPage,
    renderCreateExam,
    updateSelectedQuestions,
    addNewQuestionInExam,
    saveExam,
    renderEditExam,
    editExam,
    updateExam,
    renderScheduleExam,
    scheduleExam,
    activateExam,
    renderResults,
    viewExamResults
  };
})();
