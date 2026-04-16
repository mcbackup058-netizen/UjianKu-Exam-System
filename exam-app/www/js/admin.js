/**
 * ============================================
 * Admin Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Dashboard admin, kelola pengguna, kelola ujian,
 * log pelanggaran, pengaturan, dan log audit.
 */

const Admin = (() => {

  // ==========================================
  // DASHBOARD
  // ==========================================
  async function renderDashboard() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Dashboard Admin</h2>
      
      <div class="stats-grid" id="adminStats">
        <div class="stat-card">
          <div class="stat-icon primary"><i class="fas fa-users"></i></div>
          <div class="stat-info">
            <h4>Total Pengguna</h4>
            <div class="stat-value" id="statUsers"><div class="skeleton skeleton-text" style="width:60px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon success"><i class="fas fa-file-alt"></i></div>
          <div class="stat-info">
            <h4>Total Ujian</h4>
            <div class="stat-value" id="statExams"><div class="skeleton skeleton-text" style="width:60px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon warning"><i class="fas fa-play-circle"></i></div>
          <div class="stat-info">
            <h4>Sesi Aktif</h4>
            <div class="stat-value" id="statActive"><div class="skeleton skeleton-text" style="width:60px;height:28px;"></div></div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon error"><i class="fas fa-exclamation-triangle"></i></div>
          <div class="stat-info">
            <h4>Pelanggaran</h4>
            <div class="stat-value" id="statViolations"><div class="skeleton skeleton-text" style="width:60px;height:28px;"></div></div>
          </div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap:16px;">
        <!-- Pelanggaran Terbaru -->
        <div class="card">
          <div class="card-header">
            <h3><i class="fas fa-exclamation-triangle text-error"></i> Pelanggaran Terbaru</h3>
          </div>
          <div class="card-body" id="recentViolations">
            <div class="skeleton skeleton-text"></div>
            <div class="skeleton skeleton-text short"></div>
            <div class="skeleton skeleton-text medium"></div>
          </div>
        </div>

        <!-- Aktivitas Terbaru -->
        <div class="card">
          <div class="card-header">
            <h3><i class="fas fa-history text-primary"></i> Aktivitas Terbaru</h3>
          </div>
          <div class="card-body" id="recentLogs">
            <div class="skeleton skeleton-text"></div>
            <div class="skeleton skeleton-text short"></div>
            <div class="skeleton skeleton-text medium"></div>
          </div>
        </div>
      </div>
    `;

    try {
      // Load stats secara paralel
      const [users, exams, violations, logs] = await Promise.all([
        Database.Users.getAll(),
        Database.Exams.getAll(),
        Database.Violations.getAll(),
        Database.Logs.getAll(10)
      ]);

      // Stats
      document.getElementById('statUsers').textContent = Utils.formatNumber(users.length);
      document.getElementById('statExams').textContent = Utils.formatNumber(exams.length);
      document.getElementById('statActive').textContent = Utils.formatNumber(exams.filter(e => e.status === 'active').length);
      document.getElementById('statViolations').textContent = Utils.formatNumber(violations.length);

      // Recent violations
      const violationTypes = {
        tab_switch: 'Pergantian Tab',
        screenshot: 'Tangkapan Layar',
        camera: 'Kamera Terdeteksi',
        other: 'Lainnya'
      };

      const violationsEl = document.getElementById('recentViolations');
      if (violations.length === 0) {
        violationsEl.innerHTML = '<p class="text-muted text-center">Belum ada pelanggaran</p>';
      } else {
        violationsEl.innerHTML = violations.slice(0, 5).map(v => `
          <div class="timeline-item">
            <div class="timeline-dot error"></div>
            <div class="timeline-content">
              <div class="timeline-time">${Utils.formatDate(v.timestamp, 'relative')}</div>
              <div class="timeline-text">
                <strong>${Utils.sanitize(v.nama || 'Anonim')}</strong> - 
                ${violationTypes[v.tipe] || v.tipe}
                ${v.deskripsi ? `<br><small class="text-muted">${Utils.sanitize(v.deskripsi)}</small>` : ''}
              </div>
            </div>
          </div>
        `).join('');
      }

      // Recent logs
      const logsEl = document.getElementById('recentLogs');
      if (logs.length === 0) {
        logsEl.innerHTML = '<p class="text-muted text-center">Belum ada aktivitas</p>';
      } else {
        logsEl.innerHTML = logs.slice(0, 5).map(log => `
          <div class="timeline-item">
            <div class="timeline-dot"></div>
            <div class="timeline-content">
              <div class="timeline-time">${Utils.formatDate(log.timestamp, 'relative')}</div>
              <div class="timeline-text">
                <strong>${Utils.sanitize(log.nama || log.uid)}</strong> - ${Utils.sanitize(log.aksi)}
                ${log.detail ? `<br><small class="text-muted">${Utils.sanitize(log.detail)}</small>` : ''}
              </div>
            </div>
          </div>
        `).join('');
      }
    } catch (error) {
      console.error('[Admin] Gagal load dashboard:', error);
    }
  }

  // ==========================================
  // USER MANAGEMENT
  // ==========================================
  let userSearchKeyword = '';
  let userCurrentPage = 1;
  const userPerPage = 10;

  async function renderUsers() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <div class="flex items-center justify-between mb-3" style="flex-wrap:wrap;gap:12px;">
        <h2>Kelola Pengguna</h2>
        <button class="btn btn-primary" onclick="Admin.showAddUserModal()">
          <i class="fas fa-plus"></i> Tambah Pengguna
        </button>
      </div>

      <div class="card">
        <div class="card-body">
          <div class="table-toolbar">
            <div class="search-input">
              <i class="fas fa-search"></i>
              <input type="text" id="userSearchInput" placeholder="Cari pengguna..." value="${Utils.sanitize(userSearchKeyword)}">
            </div>
            <select class="form-control" id="userRoleFilter" style="max-width:160px;">
              <option value="">Semua Role</option>
              <option value="admin">Admin</option>
              <option value="pengawas">Pengawas</option>
              <option value="guru">Guru</option>
              <option value="siswa">Siswa</option>
            </select>
          </div>

          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody id="usersTableBody">
                <tr><td colspan="5" class="text-center text-muted">Memuat data...</td></tr>
              </tbody>
            </table>
          </div>

          <div class="table-pagination" id="usersPagination"></div>
        </div>
      </div>
    `;

    // Event listeners
    document.getElementById('userSearchInput').addEventListener('input', Utils.debounce((e) => {
      userSearchKeyword = e.target.value;
      userCurrentPage = 1;
      loadUsers();
    }, 300));

    document.getElementById('userRoleFilter').addEventListener('change', () => {
      userCurrentPage = 1;
      loadUsers();
    });

    await loadUsers();
  }

  async function loadUsers() {
    const roleFilter = document.getElementById('userRoleFilter')?.value || '';
    const tbody = document.getElementById('usersTableBody');
    const paginationEl = document.getElementById('usersPagination');
    if (!tbody) return;

    try {
      let users;
      if (roleFilter) {
        users = await Database.Users.getByRole(roleFilter);
      } else {
        users = await Database.Users.getAll();
      }

      // Search filter
      if (userSearchKeyword) {
        const kw = userSearchKeyword.toLowerCase();
        users = users.filter(u =>
          (u.nama && u.nama.toLowerCase().includes(kw)) ||
          (u.email && u.email.toLowerCase().includes(kw)) ||
          (u.nisn && u.nisn.includes(kw)) ||
          (u.nip && u.nip.includes(kw))
        );
      }

      // Pagination
      const totalPages = Math.ceil(users.length / userPerPage) || 1;
      const start = (userCurrentPage - 1) * userPerPage;
      const paginatedUsers = users.slice(start, start + userPerPage);

      if (paginatedUsers.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state" style="padding:30px;">
          <i class="fas fa-users" style="font-size:24px;color:var(--text-light);margin-bottom:8px;"></i>
          <p>Tidak ada pengguna ditemukan</p>
        </div></td></tr>`;
      } else {
        tbody.innerHTML = paginatedUsers.map(u => `
          <tr>
            <td>
              <div class="flex items-center gap-1">
                <div style="width:32px;height:32px;border-radius:50%;background:var(--primary);color:#fff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;flex-shrink:0;">
                  ${u.photoUrl ? `<img src="${u.photoUrl}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">` : Utils.getInitials(u.nama)}
                </div>
                <div>
                  <div style="font-weight:600;font-size:14px;">${Utils.sanitize(u.nama)}</div>
                  <div style="font-size:11px;color:var(--text-muted);">${u.nisn || u.nip || '-'}</div>
                </div>
              </div>
            </td>
            <td>${Utils.sanitize(u.email)}</td>
            <td><span class="badge badge-primary">${Utils.capitalize(u.role)}</span></td>
            <td><span class="badge ${Utils.getStatusBadge(u.status)}">${Utils.getStatusLabel(u.status)}</span></td>
            <td>
              <div class="table-actions">
                <button class="btn btn-icon btn-sm" title="Edit" onclick="Admin.showEditUserModal('${u.uid}')">
                  <i class="fas fa-edit"></i>
                </button>
                <button class="btn btn-icon btn-sm text-error" title="Hapus" onclick="Admin.deleteUser('${u.uid}','${Utils.sanitize(u.nama)}')">
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            </td>
          </tr>
        `).join('');
      }

      // Pagination
      if (paginationEl) {
        paginationEl.innerHTML = `
          <span class="pagination-info">Menampilkan ${start + 1}-${Math.min(start + userPerPage, users.length)} dari ${users.length}</span>
          <div class="pagination-controls">
            <button ${userCurrentPage <= 1 ? 'disabled' : ''} onclick="Admin.goToUserPage(${userCurrentPage - 1})">
              <i class="fas fa-chevron-left"></i>
            </button>
            ${Array.from({ length: totalPages }, (_, i) => `
              <button class="${i + 1 === userCurrentPage ? 'active' : ''}" onclick="Admin.goToUserPage(${i + 1})">
                ${i + 1}
              </button>
            `).join('')}
            <button ${userCurrentPage >= totalPages ? 'disabled' : ''} onclick="Admin.goToUserPage(${userCurrentPage + 1})">
              <i class="fas fa-chevron-right"></i>
            </button>
          </div>
        `;
      }
    } catch (error) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-error">Gagal memuat data</td></tr>`;
      console.error('[Admin] Gagal load users:', error);
    }
  }

  function goToUserPage(page) {
    userCurrentPage = page;
    loadUsers();
  }

  function showAddUserModal() {
    showModal('userModal', 'Tambah Pengguna Baru', getUserFormHtml(), async () => {
      const nama = document.getElementById('userFormNama').value.trim();
      const email = document.getElementById('userFormEmail').value.trim();
      const password = document.getElementById('userFormPassword').value;
      const role = document.getElementById('userFormRole').value;
      const kelas = document.getElementById('userFormKelas').value.trim();
      const nisn = document.getElementById('userFormNisn').value.trim();
      const nip = document.getElementById('userFormNip').value.trim();
      const mapel = document.getElementById('userFormMapel').value.trim();

      // Validasi
      const errors = Utils.validateForm([
        { field: 'nama', value: nama, label: 'Nama', rules: ['required'] },
        { field: 'email', value: email, label: 'Email', rules: ['required', 'email'] },
        { field: 'password', value: password, label: 'Kata sandi', rules: ['required', 'password'] }
      ]);

      if (errors.length > 0) {
        Utils.showToast(errors[0].message, 'error');
        return;
      }

      Utils.showLoading('Mendaftarkan pengguna...');
      const result = await Auth.register({ nama, email, password, role, kelas, nisn, nip, mataPelajaran: mapel });
      Utils.hideLoading();

      if (result.success) {
        Utils.showToast('Pengguna berhasil didaftarkan', 'success');
        loadUsers();
      } else {
        Utils.showToast(result.error, 'error');
      }
    });
  }

  async function showEditUserModal(uid) {
    Utils.showLoading('Memuat data...');
    const user = await Database.Users.get(uid);
    Utils.hideLoading();

    if (!user) {
      Utils.showToast('Pengguna tidak ditemukan', 'error');
      return;
    }

    showModal('userModal', 'Edit Pengguna', getUserFormHtml(user), async () => {
      const data = {
        nama: document.getElementById('userFormNama').value.trim(),
        email: document.getElementById('userFormEmail').value.trim(),
        role: document.getElementById('userFormRole').value,
        kelas: document.getElementById('userFormKelas').value.trim(),
        nisn: document.getElementById('userFormNisn').value.trim(),
        nip: document.getElementById('userFormNip').value.trim(),
        mataPelajaran: document.getElementById('userFormMapel').value.trim(),
        status: document.getElementById('userFormStatus').value
      };

      const errors = Utils.validateForm([
        { field: 'nama', value: data.nama, label: 'Nama', rules: ['required'] },
        { field: 'email', value: data.email, label: 'Email', rules: ['required', 'email'] }
      ]);

      if (errors.length > 0) {
        Utils.showToast(errors[0].message, 'error');
        return;
      }

      Utils.showLoading('Menyimpan perubahan...');
      const result = await Database.Users.update(uid, data);
      Utils.hideLoading();

      if (result.success) {
        Utils.showToast('Data pengguna berhasil diperbarui', 'success');
        loadUsers();
      } else {
        Utils.showToast(result.error, 'error');
      }
    });
  }

  function getUserFormHtml(user = {}) {
    const isEdit = !!user.uid;
    return `
      <div class="form-row">
        <div class="form-group">
          <label>Nama <span class="required">*</span></label>
          <input type="text" id="userFormNama" class="form-control" value="${Utils.sanitize(user.nama || '')}" placeholder="Nama lengkap">
        </div>
        <div class="form-group">
          <label>Email <span class="required">*</span></label>
          <input type="email" id="userFormEmail" class="form-control" value="${Utils.sanitize(user.email || '')}" placeholder="Email" ${isEdit ? 'readonly style="background:var(--bg)"' : ''}>
        </div>
      </div>
      ${!isEdit ? `
        <div class="form-group">
          <label>Kata Sandi <span class="required">*</span></label>
          <input type="password" id="userFormPassword" class="form-control" placeholder="Minimal 6 karakter">
        </div>
      ` : ''}
      <div class="form-row">
        <div class="form-group">
          <label>Role</label>
          <select id="userFormRole" class="form-control">
            <option value="siswa" ${user.role === 'siswa' ? 'selected' : ''}>Siswa</option>
            <option value="guru" ${user.role === 'guru' ? 'selected' : ''}>Guru</option>
            <option value="pengawas" ${user.role === 'pengawas' ? 'selected' : ''}>Pengawas</option>
            <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin</option>
          </select>
        </div>
        <div class="form-group">
          <label>Status</label>
          <select id="userFormStatus" class="form-control">
            <option value="active" ${(user.status || 'active') === 'active' ? 'selected' : ''}>Aktif</option>
            <option value="inactive" ${user.status === 'inactive' ? 'selected' : ''}>Tidak Aktif</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>NISN <small class="text-muted">(Siswa)</small></label>
          <input type="text" id="userFormNisn" class="form-control" value="${Utils.sanitize(user.nisn || '')}" placeholder="NISN">
        </div>
        <div class="form-group">
          <label>NIP <small class="text-muted">(Guru/Pengawas)</small></label>
          <input type="text" id="userFormNip" class="form-control" value="${Utils.sanitize(user.nip || '')}" placeholder="NIP">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Kelas <small class="text-muted">(Siswa)</small></label>
          <input type="text" id="userFormKelas" class="form-control" value="${Utils.sanitize(user.kelas || '')}" placeholder="Contoh: X IPA 1">
        </div>
        <div class="form-group">
          <label>Mata Pelajaran <small class="text-muted">(Guru)</small></label>
          <input type="text" id="userFormMapel" class="form-control" value="${Utils.sanitize(user.mataPelajaran || '')}" placeholder="Mata pelajaran">
        </div>
      </div>
    `;
  }

  async function deleteUser(uid, nama) {
    const confirmed = await Utils.showConfirm(
      `Apakah Anda yakin ingin menghapus pengguna "${nama}"? Tindakan ini tidak dapat dibatalkan.`,
      'Hapus Pengguna',
      { type: 'danger', okText: 'Ya, Hapus' }
    );

    if (!confirmed) return;

    Utils.showLoading('Menghapus pengguna...');
    const result = await Database.Users.delete(uid);
    Utils.hideLoading();

    if (result.success) {
      Utils.showToast('Pengguna berhasil dihapus', 'success');
      loadUsers();
    } else {
      Utils.showToast(result.error, 'error');
    }
  }

  // ==========================================
  // EXAM MANAGEMENT
  // ==========================================
  async function renderExams() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Kelola Ujian</h2>
      <div class="card">
        <div class="card-body">
          <div class="table-toolbar">
            <div class="search-input">
              <i class="fas fa-search"></i>
              <input type="text" id="examSearchInput" placeholder="Cari ujian...">
            </div>
            <select class="form-control" id="examStatusFilter" style="max-width:160px;">
              <option value="">Semua Status</option>
              <option value="draft">Draft</option>
              <option value="scheduled">Terjadwal</option>
              <option value="active">Aktif</option>
              <option value="completed">Selesai</option>
            </select>
          </div>

          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Judul</th>
                  <th>Guru</th>
                  <th>Durasi</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody id="examsTableBody">
                <tr><td colspan="5" class="text-center text-muted">Memuat data...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('examSearchInput').addEventListener('input', Utils.debounce(loadExams, 300));
    document.getElementById('examStatusFilter').addEventListener('change', loadExams);
    await loadExams();
  }

  async function loadExams() {
    const search = document.getElementById('examSearchInput')?.value || '';
    const statusFilter = document.getElementById('examStatusFilter')?.value || '';
    const tbody = document.getElementById('examsTableBody');
    if (!tbody) return;

    try {
      let exams = await Database.Exams.getAll();

      if (statusFilter) {
        exams = exams.filter(e => e.status === statusFilter);
      }
      if (search) {
        const kw = search.toLowerCase();
        exams = exams.filter(e =>
          (e.judul && e.judul.toLowerCase().includes(kw)) ||
          (e.guruNama && e.guruNama.toLowerCase().includes(kw)) ||
          (e.mataPelajaran && e.mataPelajaran.toLowerCase().includes(kw))
        );
      }

      if (exams.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state" style="padding:30px;">
          <i class="fas fa-file-alt" style="font-size:24px;color:var(--text-light);margin-bottom:8px;"></i>
          <p>Tidak ada ujian ditemukan</p>
        </div></td></tr>`;
      } else {
        tbody.innerHTML = exams.map(e => `
          <tr>
            <td>
              <div style="font-weight:600;">${Utils.sanitize(e.judul)}</div>
              <div style="font-size:12px;color:var(--text-muted);">${Utils.sanitize(e.mataPelajaran || '-')} | ${e.jumlahSoal || 0} soal</div>
            </td>
            <td>${Utils.sanitize(e.guruNama || '-')}</td>
            <td>${e.durasi || 60} menit</td>
            <td><span class="badge ${Utils.getStatusBadge(e.status)}">${Utils.getStatusLabel(e.status)}</span></td>
            <td>
              <div class="table-actions">
                <button class="btn btn-icon btn-sm" title="Detail" onclick="Admin.viewExamDetail('${e.examId}')">
                  <i class="fas fa-eye"></i>
                </button>
                <button class="btn btn-icon btn-sm text-error" title="Hapus" onclick="Admin.deleteExam('${e.examId}','${Utils.sanitize(e.judul)}')">
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            </td>
          </tr>
        `).join('');
      }
    } catch (error) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-error">Gagal memuat data</td></tr>`;
    }
  }

  async function viewExamDetail(examId) {
    Utils.showLoading('Memuat detail...');
    const exam = await Database.Exams.get(examId);
    Utils.hideLoading();

    if (!exam) {
      Utils.showToast('Ujian tidak ditemukan', 'error');
      return;
    }

    const results = await Database.Results.getExamResults(examId);
    const violations = await Database.Violations.getByExam(examId);

    showModal('examDetailModal', exam.judul, `
      <div class="form-row mb-3">
        <div>
          <div class="text-muted" style="font-size:12px;">Mata Pelajaran</div>
          <div style="font-weight:600;">${Utils.sanitize(exam.mataPelajaran || '-')}</div>
        </div>
        <div>
          <div class="text-muted" style="font-size:12px;">Guru</div>
          <div style="font-weight:600;">${Utils.sanitize(exam.guruNama || '-')}</div>
        </div>
        <div>
          <div class="text-muted" style="font-size:12px;">Durasi</div>
          <div style="font-weight:600;">${exam.durasi || 60} menit</div>
        </div>
      </div>
      <div class="form-row mb-3">
        <div>
          <div class="text-muted" style="font-size:12px;">Jumlah Soal</div>
          <div style="font-weight:600;">${exam.jumlahSoal || 0}</div>
        </div>
        <div>
          <div class="text-muted" style="font-size:12px;">KKM</div>
          <div style="font-weight:600;">${exam.nilaiKkm || 70}</div>
        </div>
        <div>
          <div class="text-muted" style="font-size:12px;">Status</div>
          <span class="badge ${Utils.getStatusBadge(exam.status)}">${Utils.getStatusLabel(exam.status)}</span>
        </div>
      </div>
      <div class="mb-2">
        <div class="text-muted" style="font-size:12px;">Dibuat</div>
        <div>${Utils.formatDate(exam.createdAt, 'datetime')}</div>
      </div>
      <hr style="margin:16px 0;border:none;border-top:1px solid var(--border-light);">
      <div class="stats-grid" style="grid-template-columns:repeat(3,1fr);gap:12px;">
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Peserta</h4><div class="stat-value">${results.length}</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Rata-rata</h4><div class="stat-value">${results.length ? (results.reduce((s, r) => s + (r.skor || 0), 0) / results.length).toFixed(0) : 0}</div></div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info"><h4>Pelanggaran</h4><div class="stat-value">${violations.length}</div></div>
        </div>
      </div>
    `, null, 'modal-lg');
  }

  async function deleteExam(examId, judul) {
    const confirmed = await Utils.showConfirm(
      `Hapus ujian "${judul}"? Semua hasil terkait juga akan dihapus.`,
      'Hapus Ujian',
      { type: 'danger', okText: 'Ya, Hapus' }
    );
    if (!confirmed) return;

    Utils.showLoading('Menghapus ujian...');
    await Database.Exams.delete(examId);
    Utils.hideLoading();

    Utils.showToast('Ujian berhasil dihapus', 'success');
    loadExams();
  }

  // ==========================================
  // VIOLATIONS
  // ==========================================
  async function renderViolations() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Log Pelanggaran</h2>
      <div class="card">
        <div class="card-body">
          <div class="table-toolbar">
            <div class="search-input">
              <i class="fas fa-search"></i>
              <input type="text" id="violationSearch" placeholder="Cari pelanggaran...">
            </div>
          </div>
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Siswa</th>
                  <th>Tipe</th>
                  <th>Keterangan</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody id="violationsTableBody">
                <tr><td colspan="5" class="text-center text-muted">Memuat...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('violationSearch')?.addEventListener('input', Utils.debounce(loadViolations, 300));
    await loadViolations();
  }

  async function loadViolations() {
    const search = document.getElementById('violationSearch')?.value || '';
    const tbody = document.getElementById('violationsTableBody');
    if (!tbody) return;

    try {
      let violations = await Database.Violations.getAll();
      if (search) {
        const kw = search.toLowerCase();
        violations = violations.filter(v =>
          (v.nama && v.nama.toLowerCase().includes(kw)) ||
          (v.deskripsi && v.deskripsi.toLowerCase().includes(kw))
        );
      }

      const types = { tab_switch: 'Ganti Tab', screenshot: 'Screenshot', camera: 'Kamera', other: 'Lainnya' };

      if (violations.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state" style="padding:30px;">
          <i class="fas fa-check-circle" style="font-size:24px;color:var(--success);margin-bottom:8px;"></i>
          <p>Tidak ada pelanggaran</p>
        </div></td></tr>`;
      } else {
        tbody.innerHTML = violations.map(v => `
          <tr>
            <td style="font-size:13px;">${Utils.formatDate(v.timestamp, 'short')}</td>
            <td>${Utils.sanitize(v.nama || '-')}</td>
            <td><span class="badge badge-error">${types[v.tipe] || v.tipe}</span></td>
            <td style="font-size:13px;max-width:200px;" class="truncate">${Utils.sanitize(v.deskripsi || '-')}</td>
            <td>
              <button class="btn btn-icon btn-sm text-error" onclick="Admin.deleteViolation('${v.id}')">
                <i class="fas fa-trash"></i>
              </button>
            </td>
          </tr>
        `).join('');
      }
    } catch (e) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-error">Gagal memuat</td></tr>`;
    }
  }

  async function deleteViolation(id) {
    const confirmed = await Utils.showConfirm('Hapus catatan pelanggaran ini?', 'Hapus Pelanggaran', { type: 'danger' });
    if (!confirmed) return;
    await Database.Violations.delete(id);
    Utils.showToast('Pelanggaran dihapus', 'success');
    loadViolations();
  }

  // ==========================================
  // SETTINGS
  // ==========================================
  async function renderSettings() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Pengaturan Sistem</h2>
      <div class="card">
        <div class="card-header"><h3>Umum</h3></div>
        <div class="card-body">
          <div class="form-group">
            <label>Nama Sekolah</label>
            <input type="text" id="settingSchoolName" class="form-control" placeholder="Nama sekolah">
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Durasi Ujian Default (menit)</label>
              <input type="number" id="settingDefaultDuration" class="form-control" value="60" min="10" max="300">
            </div>
            <div class="form-group">
              <label>KKM Default</label>
              <input type="number" id="settingDefaultKkm" class="form-control" value="70" min="0" max="100">
            </div>
          </div>
        </div>
      </div>
      <div class="card mt-3">
        <div class="card-header"><h3>Keamanan</h3></div>
        <div class="card-body">
          <div class="form-check">
            <input type="checkbox" id="settingAntiCheat" checked>
            <label for="settingAntiCheat">Aktifkan deteksi kecurangan (pergantian tab)</label>
          </div>
          <div class="form-check">
            <input type="checkbox" id="settingFullscreen" checked>
            <label for="settingFullscreen">Wajib mode layar penuh saat ujian</label>
          </div>
          <div class="form-check">
            <input type="checkbox" id="settingAutoSave">
            <label for="settingAutoSave">Auto-save jawaban setiap 30 detik</label>
          </div>
          <div class="form-group mt-2">
            <label>Batas Pelanggaran Sebelum Auto-submit</label>
            <input type="number" id="settingMaxViolations" class="form-control" value="5" min="1" max="20" style="max-width:200px;">
          </div>
        </div>
      </div>
      <div class="form-actions mt-3">
        <button class="btn btn-primary" onclick="Admin.saveSettings()">
          <i class="fas fa-save"></i> Simpan Pengaturan
        </button>
      </div>
    `;

    // Load existing settings
    try {
      const settings = await Database.Settings.get();
      if (settings.namaSekolah) document.getElementById('settingSchoolName').value = settings.namaSekolah;
      if (settings.defaultDuration) document.getElementById('settingDefaultDuration').value = settings.defaultDuration;
      if (settings.defaultKkm) document.getElementById('settingDefaultKkm').value = settings.defaultKkm;
      if (settings.antiCheat !== undefined) document.getElementById('settingAntiCheat').checked = settings.antiCheat;
      if (settings.fullscreen !== undefined) document.getElementById('settingFullscreen').checked = settings.fullscreen;
      if (settings.autoSave !== undefined) document.getElementById('settingAutoSave').checked = settings.autoSave;
      if (settings.maxViolations) document.getElementById('settingMaxViolations').value = settings.maxViolations;
    } catch (e) { /* silent */ }
  }

  async function saveSettings() {
    const data = {
      namaSekolah: document.getElementById('settingSchoolName').value.trim(),
      defaultDuration: Number(document.getElementById('settingDefaultDuration').value),
      defaultKkm: Number(document.getElementById('settingDefaultKkm').value),
      antiCheat: document.getElementById('settingAntiCheat').checked,
      fullscreen: document.getElementById('settingFullscreen').checked,
      autoSave: document.getElementById('settingAutoSave').checked,
      maxViolations: Number(document.getElementById('settingMaxViolations').value)
    };

    Utils.showLoading('Menyimpan...');
    const result = await Database.Settings.save(data);
    Utils.hideLoading();

    if (result.success) {
      Utils.showToast('Pengaturan berhasil disimpan', 'success');
    } else {
      Utils.showToast('Gagal menyimpan pengaturan', 'error');
    }
  }

  // ==========================================
  // AUDIT LOG
  // ==========================================
  async function renderLogs() {
    const content = document.getElementById('pageContent');
    content.innerHTML = `
      <h2 class="mb-3">Log Audit</h2>
      <div class="card">
        <div class="card-body">
          <div class="table-toolbar">
            <div class="search-input">
              <i class="fas fa-search"></i>
              <input type="text" id="logSearchInput" placeholder="Cari log...">
            </div>
          </div>
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Pengguna</th>
                  <th>Aksi</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody id="logsTableBody">
                <tr><td colspan="4" class="text-center text-muted">Memuat...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('logSearchInput')?.addEventListener('input', Utils.debounce(loadLogs, 300));
    await loadLogs();
  }

  async function loadLogs() {
    const search = document.getElementById('logSearchInput')?.value || '';
    const tbody = document.getElementById('logsTableBody');
    if (!tbody) return;

    try {
      let logs = await Database.Logs.getAll(50);
      if (search) {
        const kw = search.toLowerCase();
        logs = logs.filter(l =>
          (l.nama && l.nama.toLowerCase().includes(kw)) ||
          (l.aksi && l.aksi.toLowerCase().includes(kw)) ||
          (l.detail && l.detail.toLowerCase().includes(kw))
        );
      }

      if (logs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4"><div class="empty-state" style="padding:30px;"><p>Tidak ada log</p></div></td></tr>`;
      } else {
        tbody.innerHTML = logs.map(l => `
          <tr>
            <td style="font-size:13px;white-space:nowrap;">${Utils.formatDate(l.timestamp, 'short')}</td>
            <td>${Utils.sanitize(l.nama || l.uid || '-')}</td>
            <td><span class="badge badge-info">${Utils.sanitize(l.aksi)}</span></td>
            <td style="font-size:13px;max-width:300px;" class="truncate">${Utils.sanitize(l.detail || '-')}</td>
          </tr>
        `).join('');
      }
    } catch (e) {
      tbody.innerHTML = `<tr><td colspan="4" class="text-center text-error">Gagal memuat</td></tr>`;
    }
  }

  // ==========================================
  // SHARED MODAL HELPER
  // ==========================================
  function showModal(id, title, bodyHtml, onSave, size = '') {
    // Remove existing modal with same id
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
          <button class="modal-close" onclick="document.getElementById('${id}').remove()">
            <i class="fas fa-times"></i>
          </button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${onSave ? `
          <div class="modal-footer">
            <button class="btn btn-secondary" onclick="document.getElementById('${id}').remove()">Batal</button>
            <button class="btn btn-primary" id="${id}SaveBtn">
              <i class="fas fa-save"></i> Simpan
            </button>
          </div>
        ` : ''}
      </div>
    `;

    document.body.appendChild(modal);

    // Backdrop close
    modal.querySelector('.modal-backdrop').addEventListener('click', () => modal.remove());

    // Save button
    if (onSave) {
      document.getElementById(`${id}SaveBtn`).addEventListener('click', onSave);
    }
  }

  // Public API
  return {
    renderDashboard,
    renderUsers,
    showAddUserModal,
    showEditUserModal,
    deleteUser,
    goToUserPage,
    renderExams,
    viewExamDetail,
    deleteExam,
    renderViolations,
    deleteViolation,
    renderSettings,
    saveSettings,
    renderLogs
  };
})();
