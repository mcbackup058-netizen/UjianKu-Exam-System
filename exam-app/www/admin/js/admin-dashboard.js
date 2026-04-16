/**
 * ============================================
 * Admin Dashboard Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 */

const AdminDashboard = (() => {
  async function render() {
    const content = document.getElementById('adminContent');
    const db = AdminApp.getDb();

    content.innerHTML = `
      <h2 style="margin-bottom:24px;">Dashboard Admin</h2>

      <div class="admin-stats-grid">
        <div class="admin-stat-card">
          <div class="admin-stat-icon primary"><i class="fas fa-users"></i></div>
          <div class="admin-stat-info">
            <h4>Total Pengguna</h4>
            <div class="admin-stat-value" id="dStatUsers"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
        <div class="admin-stat-card">
          <div class="admin-stat-icon success"><i class="fas fa-user-check"></i></div>
          <div class="admin-stat-info">
            <h4>Siswa</h4>
            <div class="admin-stat-value" id="dStatSiswa"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
        <div class="admin-stat-card">
          <div class="admin-stat-icon info"><i class="fas fa-chalkboard-teacher"></i></div>
          <div class="admin-stat-info">
            <h4>Guru</h4>
            <div class="admin-stat-value" id="dStatGuru"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
        <div class="admin-stat-card">
          <div class="admin-stat-icon warning"><i class="fas fa-play-circle"></i></div>
          <div class="admin-stat-info">
            <h4>Ujian Aktif</h4>
            <div class="admin-stat-value" id="dStatActive"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
        <div class="admin-stat-card">
          <div class="admin-stat-icon error"><i class="fas fa-exclamation-triangle"></i></div>
          <div class="admin-stat-info">
            <h4>Pelanggaran Hari Ini</h4>
            <div class="admin-stat-value" id="dStatViolations"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap:16px;">
        <div class="admin-card">
          <div class="admin-card-header">
            <h3><i class="fas fa-exclamation-triangle admin-text-error"></i> Pelanggaran Terbaru</h3>
          </div>
          <div class="admin-card-body" id="recentViolations">
            <div class="admin-skeleton admin-skeleton-card"></div>
          </div>
        </div>

        <div class="admin-card">
          <div class="admin-card-header">
            <h3><i class="fas fa-history admin-text-primary"></i> Aktivitas Terbaru</h3>
          </div>
          <div class="admin-card-body" id="recentActivity">
            <div class="admin-skeleton admin-skeleton-card"></div>
          </div>
        </div>
      </div>

      <div class="admin-card admin-mt-4">
        <div class="admin-card-header">
          <h3><i class="fas fa-bolt admin-text-warning"></i> Aksi Cepat</h3>
        </div>
        <div class="admin-card-body">
          <div class="admin-btn-group">
            <button class="admin-btn admin-btn-primary" onclick="AdminApp.navigateTo('users'); AdminUsers.showAddModal();">
              <i class="fas fa-user-plus"></i> Tambah Pengguna
            </button>
            <button class="admin-btn admin-btn-success" onclick="AdminApp.navigateTo('qr-cards');">
              <i class="fas fa-qrcode"></i> Cetak Kartu QR
            </button>
            <button class="admin-btn admin-btn-info" onclick="AdminApp.navigateTo('security');">
              <i class="fas fa-shield-alt"></i> Lihat Keamanan
            </button>
          </div>
        </div>
      </div>
    `;

    try {
      const [usersSnap, examsSnap, violationsSnap, logsSnap] = await Promise.all([
        db.ref('users').once('value'),
        db.ref('exams').once('value'),
        db.ref('violations').orderByChild('timestamp').limitToLast(20).once('value'),
        db.ref('adminLogs').orderByChild('timestamp').limitToLast(15).once('value')
      ]);

      // Count users by role
      let totalUsers = 0, siswaCount = 0, guruCount = 0;
      usersSnap.forEach(child => {
        totalUsers++;
        const role = child.val().role;
        if (role === 'siswa') siswaCount++;
        else if (role === 'guru') guruCount++;
      });

      // Count active exams
      let activeExams = 0;
      examsSnap.forEach(child => {
        if (child.val().status === 'active') activeExams++;
      });

      // Count violations today
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      let todayViolations = 0;
      const violationTypes = { tab_switch: 'Ganti Tab', screenshot: 'Screenshot', camera: 'Kamera', other: 'Lainnya' };
      const violationList = [];

      violationsSnap.forEach(child => {
        const v = { id: child.key, ...child.val() };
        violationList.push(v);
        if (v.timestamp >= today.getTime()) todayViolations++;
      });
      violationList.reverse();

      // Stats
      document.getElementById('dStatUsers').textContent = totalUsers;
      document.getElementById('dStatSiswa').textContent = siswaCount;
      document.getElementById('dStatGuru').textContent = guruCount;
      document.getElementById('dStatActive').textContent = activeExams;
      document.getElementById('dStatViolations').textContent = todayViolations;

      // Recent violations
      const violationsEl = document.getElementById('recentViolations');
      if (violationList.length === 0) {
        violationsEl.innerHTML = '<p class="admin-text-muted admin-text-center">Belum ada pelanggaran</p>';
      } else {
        violationsEl.innerHTML = violationList.slice(0, 5).map(v => `
          <div class="admin-activity-item">
            <div class="admin-activity-dot error"></div>
            <div class="admin-activity-text">
              <strong>${AdminApp.sanitize(v.nama || 'Anonim')}</strong> - ${violationTypes[v.tipe] || v.tipe}
              ${v.deskripsi ? `<br><small>${AdminApp.sanitize(v.deskripsi)}</small>` : ''}
            </div>
            <span class="admin-activity-time">${AdminApp.formatDate(v.timestamp, 'relative')}</span>
          </div>
        `).join('');
      }

      // Recent activity
      const logsList = [];
      logsSnap.forEach(child => { logsList.push({ id: child.key, ...child.val() }); });
      logsList.reverse();

      const activityEl = document.getElementById('recentActivity');
      if (logsList.length === 0) {
        activityEl.innerHTML = '<p class="admin-text-muted admin-text-center">Belum ada aktivitas</p>';
      } else {
        activityEl.innerHTML = logsList.slice(0, 5).map(l => `
          <div class="admin-activity-item">
            <div class="admin-activity-dot"></div>
            <div class="admin-activity-text">
              <strong>${AdminApp.sanitize(l.nama || l.uid || '-')}</strong> - ${AdminApp.sanitize(l.aksi)}
              ${l.detail ? `<br><small>${AdminApp.sanitize(l.detail)}</small>` : ''}
            </div>
            <span class="admin-activity-time">${AdminApp.formatDate(l.timestamp, 'relative')}</span>
          </div>
        `).join('');
      }
    } catch (error) {
      console.error('[Dashboard] Gagal load:', error);
      AdminApp.showToast('Gagal memuat data dashboard', 'error');
    }
  }

  return { render };
})();
