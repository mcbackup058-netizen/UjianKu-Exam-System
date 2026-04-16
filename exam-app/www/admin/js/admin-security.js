/**
 * ============================================
 * Admin Security & Logs Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 */

const AdminSecurity = (() => {
  async function render() {
    const content = document.getElementById('adminContent');
    content.innerHTML = `
      <h2 style="margin-bottom:24px;">Log Keamanan</h2>

      <div class="admin-stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); margin-bottom:24px;">
        <div class="admin-stat-card">
          <div class="admin-stat-icon error"><i class="fas fa-exclamation-triangle"></i></div>
          <div class="admin-stat-info">
            <h4>Pelanggaran Hari Ini</h4>
            <div class="admin-stat-value" id="secViolationsToday"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
        <div class="admin-stat-card">
          <div class="admin-stat-icon warning"><i class="fas fa-sign-in-alt"></i></div>
          <div class="admin-info">
            <h4>Login Hari Ini</h4>
            <div class="admin-stat-value" id="secLoginsToday"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
        <div class="admin-stat-card">
          <div class="admin-stat-icon info"><i class="fas fa-mobile-alt"></i></div>
          <div class="admin-stat-info">
            <h4>Gagal Login</h4>
            <div class="admin-stat-value" id="secFailedToday"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
        <div class="admin-stat-card">
          <div class="admin-stat-icon primary"><i class="fas fa-shield-alt"></i></div>
          <div class="admin-stat-info">
            <h4>Perangkat Terdaftar</h4>
            <div class="admin-stat-value" id="secDevices"><div class="admin-skeleton admin-skeleton-text short"></div></div>
          </div>
        </div>
      </div>

      <div class="admin-card admin-mb-3">
        <div class="admin-card-header">
          <h3><i class="fas fa-list admin-text-primary"></i> Semua Log Keamanan</h3>
          <div class="admin-table-toolbar" style="margin-bottom:0;border:none;padding:0;">
            <select class="admin-form-control" id="logTypeFilter" style="max-width:160px;">
              <option value="">Semua Tipe</option>
              <option value="login">Login</option>
              <option value="logout">Logout</option>
              <option value="violation">Pelanggaran</option>
              <option value="device_change">Ganti Perangkat</option>
              <option value="qr_login">QR Login</option>
            </select>
          </div>
        </div>
        <div class="admin-card-body" style="padding-top:16px;">
          <div class="admin-table-wrapper" style="max-height:500px;overflow-y:auto;">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Pengguna</th>
                  <th>Tipe</th>
                  <th>Detail</th>
                  <th>Perangkat</th>
                </tr>
              </thead>
              <tbody id="securityLogsBody">
                <tr><td colspan="5" class="admin-text-muted admin-text-center">Memuat...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('logTypeFilter')?.addEventListener('change', loadLogs);
    await loadLogs();
    await loadStats();
  }

  async function loadStats() {
    const db = AdminApp.getDb();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    try {
      const [violSnap, logsSnap, devicesSnap] = await Promise.all([
        db.ref('violations').once('value'),
        db.ref('adminLogs').once('value'),
        db.ref('userDevices').once('value')
      ]);

      let violationsToday = 0, loginsToday = 0, failedToday = 0, deviceCount = 0;

      violSnap.forEach(child => {
        if (child.val().timestamp >= today.getTime()) violationsToday++;
      });

      logsSnap.forEach(child => {
        const l = child.val();
        if (l.timestamp >= today.getTime()) {
          if (l.aksi === 'login') loginsToday++;
          if (l.aksi === 'failed_login') failedToday++;
        }
      });

      if (devicesSnap) {
        devicesSnap.forEach(() => deviceCount++);
      }

      document.getElementById('secViolationsToday').textContent = violationsToday;
      document.getElementById('secLoginsToday').textContent = loginsToday;
      document.getElementById('secFailedToday').textContent = failedToday;
      document.getElementById('secDevices').textContent = deviceCount;
    } catch (e) {
      console.error('[Security] Gagal load stats:', e);
    }
  }

  async function loadLogs() {
    const db = AdminApp.getDb();
    const typeFilter = document.getElementById('logTypeFilter')?.value || '';
    const tbody = document.getElementById('securityLogsBody');
    if (!tbody) return;

    try {
      const snap = await db.ref('adminLogs').orderByChild('timestamp').limitToLast(100).once('value');
      let logs = [];
      snap.forEach(child => { logs.push({ id: child.key, ...child.val() }); });
      logs.reverse();

      if (typeFilter) {
        logs = logs.filter(l => l.aksi === typeFilter);
      }

      const typeIcons = {
        login: ['admin-text-success', 'fas fa-sign-in-alt'],
        logout: ['admin-text-muted', 'fas fa-sign-out-alt'],
        violation: ['admin-text-error', 'fas fa-exclamation-triangle'],
        device_change: ['admin-text-warning', 'fas fa-mobile-alt'],
        qr_login: ['admin-text-primary', 'fas fa-qrcode'],
        create_user: ['admin-text-info', 'fas fa-user-plus'],
        update_user: ['admin-text-info', 'fas fa-user-edit'],
        delete_user: ['admin-text-error', 'fas fa-user-minus'],
        failed_login: ['admin-text-error', 'fas fa-times-circle']
      };

      if (logs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="admin-text-muted admin-text-center">Tidak ada log</td></tr>';
      } else {
        tbody.innerHTML = logs.map(l => {
          const typeInfo = typeIcons[l.aksi] || ['admin-text-muted', 'fas fa-circle'];
          return `
            <tr>
              <td style="font-size:13px;white-space:nowrap;">${AdminApp.formatDate(l.timestamp, 'short')}</td>
              <td style="font-weight:600;">${AdminApp.sanitize(l.nama || l.uid || '-')}</td>
              <td><span class="admin-badge ${typeInfo[0]}">${AdminApp.capitalize(l.aksi || '-')}</span></td>
              <td style="font-size:13px;max-width:250px;" class="admin-truncate">${AdminApp.sanitize(l.detail || '-')}</td>
              <td style="font-size:12px;color:var(--admin-text-dark);">${AdminApp.sanitize(l.deviceInfo || '-')}</td>
            </tr>
          `;
        }).join('');
      }
    } catch (e) {
      tbody.innerHTML = '<tr><td colspan="5" class="admin-text-error admin-text-center">Gagal memuat log</td></tr>';
    }
  }

  return { render };
})();
