/**
 * ============================================
 * SPA Router
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Hash-based routing dengan route guards dan
 * animasi transisi halaman.
 */

const Router = (() => {
  let routes = {};
  let currentRoute = null;
  let beforeEachGuard = null;

  /**
   * Daftarkan route
   */
  function addRoute(path, handler, options = {}) {
    routes[path] = {
      handler,
      title: options.title || 'UjianKu',
      roles: options.roles || [], // Array of allowed roles, empty = all
      auth: options.auth !== false // Default: requires authentication
    };
  }

  /**
   * Daftarkan guard yang dijalankan sebelum setiap navigasi
   */
  function beforeEach(guardFn) {
    beforeEachGuard = guardFn;
  }

  /**
   * Navigasi ke route
   */
  function navigate(path) {
    window.location.hash = path;
  }

  /**
   * Parse hash menjadi path dan params
   */
  function parseHash() {
    const hash = window.location.hash.slice(1) || '/';
    const [path, queryString] = hash.split('?');
    const params = {};

    if (queryString) {
      queryString.split('&').forEach(pair => {
        const [key, value] = pair.split('=');
        params[decodeURIComponent(key)] = decodeURIComponent(value || '');
      });
    }

    return { path, params };
  }

  /**
   * Handle perubahan hash
   */
  async function handleRouteChange() {
    const { path, params } = parseHash();

    // Cek apakah route terdaftar
    const route = findMatchingRoute(path);
    if (!route) {
      // Route tidak ditemukan, redirect ke default
      if (Auth.isLoggedIn()) {
        navigate(Auth.getDefaultRoute());
      } else {
        renderNotFound();
      }
      return;
    }

    // Cek autentikasi
    if (route.auth && !Auth.isLoggedIn()) {
      return; // Login overlay sudah ditampilkan
    }

    // Cek role
    if (route.roles.length > 0 && !Auth.hasRole(route.roles)) {
      Utils.showToast('Anda tidak memiliki akses ke halaman ini.', 'error');
      navigate(Auth.getDefaultRoute());
      return;
    }

    // Jalankan before guard
    if (beforeEachGuard) {
      const allowed = await beforeEachGuard({ path, params, route });
      if (allowed === false) return;
    }

    // Update route
    currentRoute = { path, params, ...route };

    // Update breadcrumb
    updateBreadcrumb(route.title, path);

    // Update active nav item
    updateActiveNav(path);

    // Render halaman
    const content = document.getElementById('pageContent');
    if (content) {
      // Animasi transisi
      content.className = 'page-content';
      void content.offsetWidth; // Trigger reflow
      content.classList.add('page-enter');

      // Jalankan handler
      try {
        await route.handler(params);
      } catch (error) {
        console.error('[Router] Error rendering route:', error);
        content.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fas fa-exclamation-triangle"></i></div>
            <h3>Terjadi Kesalahan</h3>
            <p>${Utils.sanitize(error.message)}</p>
            <button class="btn btn-primary" onclick="Router.navigate('${path}')">Coba Lagi</button>
          </div>
        `;
      }
    }

    // Update title
    document.title = `${route.title} - UjianKu`;
  }

  /**
   * Cari route yang cocok (support sub-routes)
   */
  function findMatchingRoute(path) {
    // Exact match first
    if (routes[path]) return routes[path];

    // Prefix match for sub-routes
    const sortedPaths = Object.keys(routes).sort((a, b) => b.length - a.length);
    for (const routePath of sortedPaths) {
      if (path === routePath || path.startsWith(routePath + '/')) {
        return routes[routePath];
      }
    }

    return null;
  }

  /**
   * Update breadcrumb
   */
  function updateBreadcrumb(title, path) {
    const breadcrumb = document.getElementById('breadcrumb');
    if (!breadcrumb) return;

    const role = Auth.getRole();
    const roleLabel = role ? Utils.capitalize(role) : '';

    breadcrumb.innerHTML = `
      <span class="breadcrumb-item">${roleLabel}</span>
      <span class="breadcrumb-sep"><i class="fas fa-chevron-right" style="font-size:10px;"></i></span>
      <span class="breadcrumb-item">${title}</span>
    `;
  }

  /**
   * Update active navigation item
   */
  function updateActiveNav(path) {
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
      const itemPath = item.getAttribute('data-route');
      if (itemPath && (path === itemPath || path.startsWith(itemPath))) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });
  }

  /**
   * Render 404 page
   */
  function renderNotFound() {
    const content = document.getElementById('pageContent');
    if (content) {
      content.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fas fa-map-marked-alt"></i></div>
          <h3>Halaman Tidak Ditemukan</h3>
          <p>Halaman yang Anda cari tidak ada atau telah dipindahkan.</p>
          <button class="btn btn-primary" onclick="Router.navigate(Auth.getDefaultRoute())">Kembali ke Dashboard</button>
        </div>
      `;
    }
  }

  /**
   * Render container HTML untuk sub-modules
   */
  function getContainerHtml(id) {
    return `<div id="${id}"></div>`;
  }

  /**
   * Initialize router
   */
  function init() {
    // Register routes
    registerAllRoutes();

    // Listen for hash changes
    window.addEventListener('hashchange', handleRouteChange);

    // Initial route check
    handleRouteChange();
  }

  /**
   * Daftarkan semua route berdasarkan role
   */
  function registerAllRoutes() {
    // Admin Routes
    addRoute('/admin', Admin.renderDashboard, { title: 'Dashboard', roles: ['admin'] });
    addRoute('/admin/users', Admin.renderUsers, { title: 'Kelola Pengguna', roles: ['admin'] });
    addRoute('/admin/exams', Admin.renderExams, { title: 'Kelola Ujian', roles: ['admin'] });
    addRoute('/admin/violations', Admin.renderViolations, { title: 'Log Pelanggaran', roles: ['admin'] });
    addRoute('/admin/settings', Admin.renderSettings, { title: 'Pengaturan', roles: ['admin'] });
    addRoute('/admin/logs', Admin.renderLogs, { title: 'Log Audit', roles: ['admin'] });

    // Pengawas Routes
    addRoute('/pengawas', Pengawas.renderDashboard, { title: 'Dashboard', roles: ['pengawas'] });
    addRoute('/pengawas/monitor', Pengawas.renderMonitor, { title: 'Monitor Ujian', roles: ['pengawas'] });
    addRoute('/pengawas/reports', Pengawas.renderReports, { title: 'Laporan', roles: ['pengawas'] });
    addRoute('/pengawas/history', Pengawas.renderHistory, { title: 'Riwayat', roles: ['pengawas'] });

    // Guru Routes
    addRoute('/guru', Guru.renderDashboard, { title: 'Dashboard', roles: ['guru'] });
    addRoute('/guru/questions', Guru.renderQuestionBank, { title: 'Bank Soal', roles: ['guru'] });
    addRoute('/guru/exams/create', Guru.renderCreateExam, { title: 'Buat Ujian', roles: ['guru'] });
    addRoute('/guru/exams/edit', Guru.renderEditExam, { title: 'Edit Ujian', roles: ['guru'] });
    addRoute('/guru/exams/schedule', Guru.renderScheduleExam, { title: 'Jadwal Ujian', roles: ['guru'] });
    addRoute('/guru/results', Guru.renderResults, { title: 'Hasil Ujian', roles: ['guru'] });

    // Siswa Routes
    addRoute('/siswa', Siswa.renderDashboard, { title: 'Dashboard', roles: ['siswa'] });
    addRoute('/siswa/exam', Siswa.renderTakeExam, { title: 'Mengerjakan Ujian', roles: ['siswa'] });
    addRoute('/siswa/results', Siswa.renderResults, { title: 'Hasil Ujian', roles: ['siswa'] });
    addRoute('/siswa/history', Siswa.renderHistory, { title: 'Riwayat', roles: ['siswa'] });
    addRoute('/siswa/profile', Siswa.renderProfile, { title: 'Profil', roles: ['siswa'] });
  }

  /**
   * Build sidebar navigation berdasarkan role
   */
  function buildSidebarNav() {
    const nav = document.getElementById('sidebarNav');
    if (!nav) return;

    const role = Auth.getRole();
    let menuItems = [];

    switch (role) {
      case 'admin':
        menuItems = [
          { icon: 'fas fa-tachometer-alt', label: 'Dashboard', route: '/admin' },
          { icon: 'fas fa-users', label: 'Kelola Pengguna', route: '/admin/users' },
          { icon: 'fas fa-file-alt', label: 'Kelola Ujian', route: '/admin/exams' },
          { icon: 'fas fa-exclamation-triangle', label: 'Log Pelanggaran', route: '/admin/violations' },
          { icon: 'fas fa-cog', label: 'Pengaturan', route: '/admin/settings' },
          { icon: 'fas fa-history', label: 'Log Audit', route: '/admin/logs' }
        ];
        break;

      case 'pengawas':
        menuItems = [
          { icon: 'fas fa-tachometer-alt', label: 'Dashboard', route: '/pengawas' },
          { icon: 'fas fa-desktop', label: 'Monitor Ujian', route: '/pengawas/monitor' },
          { icon: 'fas fa-chart-bar', label: 'Laporan', route: '/pengawas/reports' },
          { icon: 'fas fa-history', label: 'Riwayat', route: '/pengawas/history' }
        ];
        break;

      case 'guru':
        menuItems = [
          { icon: 'fas fa-tachometer-alt', label: 'Dashboard', route: '/guru' },
          { icon: 'fas fa-database', label: 'Bank Soal', route: '/guru/questions' },
          { icon: 'fas fa-plus-circle', label: 'Buat Ujian', route: '/guru/exams/create' },
          { icon: 'fas fa-calendar-alt', label: 'Jadwal Ujian', route: '/guru/exams/schedule' },
          { icon: 'fas fa-chart-pie', label: 'Hasil Ujian', route: '/guru/results' }
        ];
        break;

      case 'siswa':
        menuItems = [
          { icon: 'fas fa-tachometer-alt', label: 'Dashboard', route: '/siswa' },
          { icon: 'fas fa-file-alt', label: 'Ujian Saya', route: '/siswa/exam' },
          { icon: 'fas fa-history', label: 'Riwayat', route: '/siswa/history' },
          { icon: 'fas fa-user', label: 'Profil', route: '/siswa/profile' }
        ];
        break;
    }

    nav.innerHTML = menuItems.map(item => `
      <a class="nav-item" data-route="${item.route}" href="#${item.route}">
        <i class="${item.icon}"></i>
        <span>${item.label}</span>
      </a>
    `).join('');
  }

  // Public API
  return {
    init,
    addRoute,
    navigate,
    handleRouteChange,
    buildSidebarNav,
    getContainerHtml
  };
})();
