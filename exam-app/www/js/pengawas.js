/**
 * ============================================
 * Pengawas (Supervisor) Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Dashboard pengawas, monitor ujian real-time,
 * laporan, dan riwayat pengawasan.
 */

const Pengawas = (() => {
  // State untuk monitor
  let monitoredExamId = null;
  let monitoringListener = null;
  let studentStatuses = [];
  let heartbeatInterval = null;

  // ==========================================
  // DASHBOARD
  // ==========================================
  async function renderDashboard() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Dashboard Pengawas</h2>

      <div class="stats-grid" id="pengawasStats">
        <div class="stat-card">
          <div class="stat-icon primary"><i class="fas fa-play-circle"></i></div>
          <div class="stat-info">
            <h4>Ujian Aktif</h4>
            <div class="stat-value" id="pStatActive"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon success"><i class="fas fa-users"></i></div>
          <div class="stat-info">
            <h4>Siswa Online</h4>
            <div class="stat-value" id="pStatOnline"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon warning"><i class="fas fa-exclamation-circle"></i></div>
          <div class="stat-info">
            <h4>Pelanggaran Hari Ini</h4>
            <div class="stat-value" id="pStatViolations"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon info"><i class="fas fa-clock"></i></div>
          <div class="stat-info">
            <h4>Ujian Selesai</h4>
            <div class="stat-value" id="pStatCompleted"><div class="skeleton skeleton-text" style="width:50px;height:28px;"></div></div>
          </div>
        </div>
      </div>

      <!-- Ujian yang sedang berlangsung -->
      <div class="card">
        <div class="card-header">
          <h3><i class="fas fa-signal text-primary"></i> Ujian Berlangsung</h3>
        </div>
        <div class="card-body" id="activeExamsList">
          <div class="skeleton skeleton-card"></div>
        </div>
      </div>
    `;

    try {
      const exams = await Database.Exams.getAll();
      const activeExams = exams.filter(e => e.status === 'active');
      const completedExams = exams.filter(e => e.status === 'completed');
      const violations = await Database.Violations.getAll();

      // Hitung pelanggaran hari ini
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayViolations = violations.filter(v => v.timestamp >= today.getTime());

      document.getElementById('pStatActive').textContent = activeExams.length;
      document.getElementById('pStatCompleted').textContent = completedExams.length;
      document.getElementById('pStatViolations').textContent = todayViolations.length;

      // Ambil data siswa online dari semua sesi aktif
      let totalOnline = 0;
      const activeExamsEl = document.getElementById('activeExamsList');

      if (activeExams.length === 0) {
        activeExamsEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fas fa-coffee"></i></div>
            <h3>Tidak Ada Ujian Aktif</h3>
            <p>Saat ini tidak ada ujian yang sedang berlangsung.</p>
          </div>
        `;
      } else {
        activeExamsEl.innerHTML = activeExams.map(e => `
          <div class="question-card" style="cursor:pointer;" onclick="Pengawas.startMonitoring('${e.examId}')">
            <div class="question-card-header">
              <div>
                <div style="font-weight:700;font-size:16px;">${Utils.sanitize(e.judul)}</div>
                <div style="font-size:13px;color:var(--text-muted);">${Utils.sanitize(e.mataPelajaran || '')} - ${Utils.sanitize(e.guruNama || '')}</div>
              </div>
              <span class="badge badge-success"><i class="fas fa-circle" style="font-size:8px;margin-right:4px;"></i> Aktif</span>
            </div>
            <div class="question-card-meta">
              <span><i class="fas fa-clock"></i> ${e.durasi || 60} menit</span>
              <span><i class="fas fa-list"></i> ${e.jumlahSoal || 0} soal</span>
            </div>
            <div style="margin-top:12px;text-align:right;">
              <span class="text-primary" style="font-size:13px;font-weight:600;">
                <i class="fas fa-desktop"></i> Monitor Sekarang <i class="fas fa-arrow-right"></i>
              </span>
            </div>
          </div>
        `).join('');
      }
    } catch (error) {
      console.error('[Pengawas] Gagal load dashboard:', error);
    }
  }

  // ==========================================
  // LIVE MONITORING
  // ==========================================
  async function renderMonitor() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <div class="flex items-center justify-between mb-3" style="flex-wrap:wrap;gap:12px;">
        <h2>Monitor Ujian</h2>
        <div class="btn-group">
          <select id="monitorExamSelect" class="form-control" style="min-width:200px;">
            <option value="">Pilih ujian...</option>
          </select>
        </div>
      </div>

      <div id="monitorContent">
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-desktop"></i></div>
          <h3>Pilih Ujian untuk Dimonitor</h3>
          <p>Pilih ujian yang sedang berlangsung untuk memantau aktivitas siswa secara real-time.</p>
        </div>
      </div>
    `;

    // Load active exams
    try {
      const activeExams = await Database.Exams.getActive();
      const select = document.getElementById('monitorExamSelect');
      activeExams.forEach(e => {
        const opt = document.createElement('option');
        opt.value = e.examId;
        opt.textContent = `${e.judul} - ${e.mataPelajaran || ''}`;
        select.appendChild(opt);
      });

      select.addEventListener('change', () => {
        if (select.value) {
          startMonitoring(select.value);
        } else {
          stopMonitoring();
          document.getElementById('monitorContent').innerHTML = `
            <div class="empty-state">
              <div class="empty-state-icon"><i class="fas fa-desktop"></i></div>
              <h3>Pilih Ujian untuk Dimonitor</h3>
            </div>
          `;
        }
      });
    } catch (e) {
      console.error('[Pengawas] Gagal load ujian aktif:', e);
    }
  }

  function startMonitoring(examId) {
    // Cleanup previous
    stopMonitoring();

    monitoredExamId = examId;
    Router.navigate('/pengawas/monitor');

    // Set select value
    const select = document.getElementById('monitorExamSelect');
    if (select) select.value = examId;

    loadMonitorView(examId);
  }

  async function loadMonitorView(examId) {
    const content = document.getElementById('monitorContent');
    if (!content) return;

    content.innerHTML = `
      <div class="stats-grid" style="grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));margin-bottom:20px;">
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Total Siswa</h4><div class="stat-value" id="monitorTotal">0</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Online</h4><div class="stat-value" id="monitorOnline" style="color:var(--success);">0</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Mengerjakan</h4><div class="stat-value" id="monitorTaking">0</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Pelanggaran</h4><div class="stat-value" id="monitorViolations" style="color:var(--error);">0</div></div>
        </div>
      </div>

      <div class="flex items-center justify-between mb-2" style="flex-wrap:wrap;gap:8px;">
        <div class="filter-chips">
          <button class="filter-chip active" data-filter="all" onclick="Pengawas.filterStudents('all', this)">Semua</button>
          <button class="filter-chip" data-filter="online" onclick="Pengawas.filterStudents('online', this)">Online</button>
          <button class="filter-chip" data-filter="offline" onclick="Pengawas.filterStudents('offline', this)">Offline</button>
          <button class="filter-chip" data-filter="flagged" onclick="Pengawas.filterStudents('flagged', this)">Ditandai</button>
        </div>
        <div class="btn-group">
          <button class="btn btn-danger btn-sm" onclick="Pengawas.stopExamSession('${examId}')">
            <i class="fas fa-stop"></i> Akhiri Ujian
          </button>
        </div>
      </div>

      <div class="monitor-grid" id="monitorGrid">
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton skeleton-card"></div>
      </div>
    `;

    // Setup real-time listener
    try {
      const exam = await Database.Exams.get(examId);
      const violations = await Database.Violations.getByExam(examId);

      document.getElementById('monitorViolations').textContent = violations.length;

      // Real-time listener untuk student statuses
      Database.Sessions.onStudentStatusChange(examId, (students) => {
        studentStatuses = students;
        updateMonitorGrid(students, violations);
      });

      // Also load exam results for completed students
      const results = await Database.Results.getExamResults(examId);

      // Polling violations count
      heartbeatInterval = setInterval(async () => {
        const v = await Database.Violations.getByExam(examId);
        const vioEl = document.getElementById('monitorViolations');
        if (vioEl) vioEl.textContent = v.length;
      }, 15000);

    } catch (error) {
      console.error('[Pengawas] Gagal load monitor:', error);
      content.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-exclamation-triangle"></i></div>
          <h3>Gagal Memuat Monitor</h3>
          <p>${Utils.sanitize(error.message)}</p>
        </div>
      `;
    }
  }

  function updateMonitorGrid(students, violations) {
    const grid = document.getElementById('monitorGrid');
    const totalEl = document.getElementById('monitorTotal');
    const onlineEl = document.getElementById('monitorOnline');
    const takingEl = document.getElementById('monitorTaking');
    if (!grid) return;

    const now = Date.now();
    const offlineThreshold = 60000; // 60 detik dianggap offline

    const totalStudents = students.length;
    const onlineStudents = students.filter(s => (now - (s.lastSeen || 0)) < offlineThreshold);
    const takingStudents = students.filter(s => s.status === 'taking_exam');

    if (totalEl) totalEl.textContent = totalStudents;
    if (onlineEl) onlineEl.textContent = onlineStudents.length;
    if (takingEl) takingEl.textContent = takingStudents.length;

    if (students.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <div class="empty-state-icon"><i class="fas fa-users"></i></div>
          <h3>Belum Ada Siswa</h3>
          <p>Menunggu siswa bergabung ke sesi ujian.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = students.map(s => {
      const isOnline = (now - (s.lastSeen || 0)) < offlineThreshold;
      const isFlagged = violations.some(v => v.uid === s.uid);
      const progress = s.progress || 0;

      return `
        <div class="student-card" data-uid="${s.uid}" data-status="${isOnline ? 'online' : 'offline'}" data-flagged="${isFlagged}">
          <div class="student-card-header">
            <div class="student-card-avatar">${Utils.getInitials(s.nama || s.uid)}</div>
            <div class="student-card-info">
              <div class="student-card-name">${Utils.sanitize(s.nama || 'Siswa')}</div>
              <div class="student-card-status">
                <span class="status-dot ${isOnline ? 'online' : 'offline'}"></span>
                ${isOnline ? 'Online' : 'Offline'} ${isFlagged ? '· <span class="text-error"><i class="fas fa-flag"></i> Ditandai</span>' : ''}
              </div>
            </div>
          </div>
          <div class="student-card-progress">
            <span>Progress: ${progress}%</span>
            <div class="progress-bar">
              <div class="progress-fill ${progress >= 80 ? 'success' : progress >= 50 ? '' : 'warning'}" style="width:${progress}%"></div>
            </div>
          </div>
          <div class="student-card-meta">
            <div class="student-card-meta-item">
              <i class="fas fa-question-circle"></i> Soal ${s.currentQuestion || 0}
            </div>
            <div class="student-card-meta-item">
              <i class="fas fa-clock"></i> ${s.lastSeen ? Utils.formatDate(s.lastSeen, 'time') : '-'}
            </div>
          </div>
          <div class="student-card-actions">
            <button class="btn btn-warning btn-sm" onclick="Pengawas.flagViolation('${s.uid}','${Utils.sanitize(s.nama || '')}','${examId}')">
              <i class="fas fa-flag"></i> Tandai
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  let currentFilter = 'all';

  function filterStudents(filter, btn) {
    currentFilter = filter;
    document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const cards = document.querySelectorAll('.student-card');
    cards.forEach(card => {
      const status = card.getAttribute('data-status');
      const flagged = card.getAttribute('data-flagged') === 'true';

      let show = true;
      if (filter === 'online') show = status === 'online';
      else if (filter === 'offline') show = status === 'offline';
      else if (filter === 'flagged') show = flagged;

      card.style.display = show ? '' : 'none';
    });
  }

  async function flagViolation(uid, nama, examId) {
    // Tampilkan modal untuk detail pelanggaran
    showModal('flagModal', 'Laporkan Pelanggaran', `
      <div class="form-group">
        <label>Siswa: <strong>${Utils.sanitize(nama)}</strong></label>
      </div>
      <div class="form-group">
        <label>Tipe Pelanggaran</label>
        <select id="flagType" class="form-control">
          <option value="tab_switch">Pergantian Tab/Jendela</option>
          <option value="screenshot">Tangkapan Layar</option>
          <option value="camera">Kamera Terdeteksi</option>
          <option value="other">Lainnya</option>
        </select>
      </div>
      <div class="form-group">
        <label>Catatan (opsional)</label>
        <textarea id="flagNote" class="form-control" rows="3" placeholder="Tambahkan catatan..."></textarea>
      </div>
    `, async () => {
      const tipe = document.getElementById('flagType').value;
      const deskripsi = document.getElementById('flagNote').value.trim();

      const result = await Database.Violations.report(examId, uid, {
        nama,
        tipe,
        deskripsi,
        dilaporkanOleh: Auth.getProfile()?.nama || Auth.getUid()
      });

      if (result.success) {
        Utils.showToast('Pelanggaran berhasil dilaporkan', 'success');
        document.getElementById('flagModal')?.remove();
      } else {
        Utils.showToast('Gagal melaporkan pelanggaran', 'error');
      }
    });
  }

  async function stopExamSession(examId) {
    const confirmed = await Utils.showConfirm(
      'Mengakhiri ujian? Semua siswa yang masih mengerjakan akan otomatis submit.',
      'Akhiri Ujian',
      { type: 'danger', okText: 'Ya, Akhiri' }
    );
    if (!confirmed) return;

    Utils.showLoading('Mengakhiri sesi ujian...');
    const result = await Database.Exams.stopSession(examId);
    Utils.hideLoading();

    if (result.success) {
      Utils.showToast('Sesi ujian berhasil diakhiri', 'success');
      stopMonitoring();
      renderMonitor();
    } else {
      Utils.showToast('Gagal mengakhiri sesi ujian', 'error');
    }
  }

  function stopMonitoring() {
    if (monitoredExamId) {
      Database.Sessions.offStudentStatusChange(monitoredExamId);
      monitoredExamId = null;
    }
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
    studentStatuses = [];
  }

  // ==========================================
  // REPORTS
  // ==========================================
  async function renderReports() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Laporan</h2>
      <div class="card mb-3">
        <div class="card-header">
          <h3>Filter Laporan</h3>
        </div>
        <div class="card-body">
          <div class="form-row">
            <div class="form-group">
              <label>Pilih Ujian</label>
              <select id="reportExamSelect" class="form-control">
                <option value="">Semua Ujian</option>
              </select>
            </div>
            <div class="form-group">
              <label>&nbsp;</label>
              <button class="btn btn-primary" onclick="Pengawas.loadReport()">
                <i class="fas fa-search"></i> Tampilkan
              </button>
            </div>
          </div>
        </div>
      </div>

      <div id="reportResult">
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-chart-bar"></i></div>
          <h3>Pilih Ujian</h3>
          <p>Pilih ujian untuk melihat laporan hasil.</p>
        </div>
      </div>
    `;

    // Load completed exams
    try {
      const exams = await Database.Exams.getAll();
      const select = document.getElementById('reportExamSelect');
      exams.filter(e => e.status === 'completed' || e.status === 'active').forEach(e => {
        const opt = document.createElement('option');
        opt.value = e.examId;
        opt.textContent = e.judul;
        select.appendChild(opt);
      });
    } catch (e) { /* silent */ }
  }

  async function loadReport() {
    const examId = document.getElementById('reportExamSelect')?.value;
    const resultDiv = document.getElementById('reportResult');
    if (!resultDiv) return;

    if (!examId) {
      Utils.showToast('Pilih ujian terlebih dahulu', 'warning');
      return;
    }

    Utils.showLoading('Memuat laporan...');
    const exam = await Database.Exams.get(examId);
    const results = await Database.Results.getExamResults(examId);
    const violations = await Database.Violations.getByExam(examId);
    Utils.hideLoading();

    if (!exam) {
      resultDiv.innerHTML = '<p class="text-center text-muted">Ujian tidak ditemukan</p>';
      return;
    }

    // Calculate stats
    const totalStudents = results.length;
    const avgScore = totalStudents > 0 ? (results.reduce((s, r) => s + (r.skor || 0), 0) / totalStudents).toFixed(1) : 0;
    const passed = results.filter(r => r.skor >= (exam.nilaiKkm || 70)).length;
    const failed = totalStudents - passed;
    const passRate = totalStudents > 0 ? ((passed / totalStudents) * 100).toFixed(1) : 0;

    // Score distribution
    const scoreRanges = { '0-40': 0, '41-60': 0, '61-80': 0, '81-100': 0 };
    results.forEach(r => {
      const s = r.skor || 0;
      if (s <= 40) scoreRanges['0-40']++;
      else if (s <= 60) scoreRanges['41-60']++;
      else if (s <= 80) scoreRanges['61-80']++;
      else scoreRanges['81-100']++;
    });
    const maxCount = Math.max(...Object.values(scoreRanges), 1);

    resultDiv.innerHTML = `
      <div class="card mb-3">
        <div class="card-header"><h3>${Utils.sanitize(exam.judul)}</h3></div>
        <div class="card-body">
          <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr));">
            <div class="stat-card" style="padding:14px;">
              <div class="stat-info"><h4>Peserta</h4><div class="stat-value">${totalStudents}</div></div>
            </div>
            <div class="stat-card" style="padding:14px;">
              <div class="stat-info"><h4>Rata-rata</h4><div class="stat-value">${avgScore}</div></div>
            </div>
            <div class="stat-card" style="padding:14px;">
              <div class="stat-info"><h4>Lulus</h4><div class="stat-value" style="color:var(--success);">${passed}</div></div>
            </div>
            <div class="stat-card" style="padding:14px;">
              <div class="stat-info"><h4>Tidak Lulus</h4><div class="stat-value" style="color:var(--error);">${failed}</div></div>
            </div>
            <div class="stat-card" style="padding:14px;">
              <div class="stat-info"><h4>Tingkat Kelulusan</h4><div class="stat-value">${passRate}%</div></div>
            </div>
            <div class="stat-card" style="padding:14px;">
              <div class="stat-info"><h4>Pelanggaran</h4><div class="stat-value" style="color:var(--error);">${violations.length}</div></div>
            </div>
          </div>

          <h4 class="mt-3 mb-2">Distribusi Nilai</h4>
          <div class="chart-bar">
            ${Object.entries(scoreRanges).map(([range, count]) => `
              <div class="chart-bar-item">
                <div class="chart-bar-value">${count}</div>
                <div class="chart-bar-fill" style="height:${(count / maxCount) * 100}%;background:${range === '81-100' ? 'var(--success)' : range === '0-40' ? 'var(--error)' : 'var(--primary)'}"></div>
                <div class="chart-bar-label">${range}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- Hasil per siswa -->
      <div class="card">
        <div class="card-header"><h3>Hasil Per Siswa</h3></div>
        <div class="card-body">
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>No</th>
                  <th>Nama</th>
                  <th>Skor</th>
                  <th>Benar</th>
                  <th>Salah</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${results.length === 0 ? '<tr><td colspan="6" class="text-center text-muted">Belum ada hasil</td></tr>' :
                results.map((r, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td>${Utils.sanitize(r.nama || '-')}</td>
                    <td><strong>${r.skor || 0}</strong></td>
                    <td class="text-success">${r.jumlahBenar || 0}</td>
                    <td class="text-error">${r.jumlahSalah || 0}</td>
                    <td><span class="badge ${(r.skor || 0) >= (exam.nilaiKkm || 70) ? 'badge-success' : 'badge-error'}">${(r.skor || 0) >= (exam.nilaiKkm || 70) ? 'Lulus' : 'Tidak Lulus'}</span></td>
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
  // HISTORY
  // ==========================================
  async function renderHistory() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Riwayat Pengawasan</h2>
      <div class="card">
        <div class="card-body">
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Ujian</th>
                  <th>Tanggal</th>
                  <th>Peserta</th>
                  <th>Pelanggaran</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody id="historyTableBody">
                <tr><td colspan="5" class="text-center text-muted">Memuat...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    try {
      const exams = await Database.Exams.getAll();
      const tbody = document.getElementById('historyTableBody');

      // Show all exams that have been active or completed
      const supervised = exams.filter(e => e.status === 'active' || e.status === 'completed');

      if (supervised.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5"><div class="empty-state" style="padding:30px;"><p>Belum ada riwayat pengawasan</p></div></td></tr>';
      } else {
        const data = await Promise.all(supervised.map(async e => {
          const results = await Database.Results.getExamResults(e.examId);
          const violations = await Database.Violations.getByExam(e.examId);
          return { ...e, studentCount: results.length, violationCount: violations.length };
        }));

        tbody.innerHTML = data.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(e => `
          <tr>
            <td><strong>${Utils.sanitize(e.judul)}</strong></td>
            <td>${Utils.formatDate(e.createdAt, 'date')}</td>
            <td>${e.studentCount}</td>
            <td>${e.violationCount}</td>
            <td><span class="badge ${Utils.getStatusBadge(e.status)}">${Utils.getStatusLabel(e.status)}</span></td>
          </tr>
        `).join('');
      }
    } catch (e) {
      console.error('[Pengawas] Gagal load history:', e);
    }
  }

  // ==========================================
  // SHARED MODAL HELPER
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
    renderMonitor,
    startMonitoring,
    stopMonitoring,
    filterStudents,
    flagViolation,
    stopExamSession,
    renderReports,
    loadReport,
    renderHistory
  };
})();
