/**
 * ============================================
 * Main Application Controller
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Inisialisasi aplikasi, mengatur event listeners global,
 * dan koordinasi antar modul.
 */

const App = (() => {
  /**
   * Inisialisasi aplikasi utama
   */
  async function init() {
    console.log('[App] Memulai UjianKu...');

    try {
      // 1. Inisialisasi Firebase
      FirebaseConfig.init();

      // 2. Cek konfigurasi Firebase
      if (!FirebaseConfig.isConfigured()) {
        showConfigWarning();
        return;
      }

      // 3. Inisialisasi Database
      Database.init();

      // 4. Setup UI Event Listeners
      setupEventListeners();

      // 5. Setup Auth
      Auth.init();

      // 6. Setup Activity Listeners (session timeout)
      Auth.setupActivityListeners();

      // 7. Setup Network Monitoring
      setupNetworkMonitor();

      // 8. Expose global functions
      exposeGlobals();

      console.log('[App] Aplikasi siap');
    } catch (error) {
      console.error('[App] Gagal menginisialisasi:', error);
      Utils.showToast('Gagal memuat aplikasi. Periksa koneksi internet Anda.', 'error');
    }
  }

  /**
   * Tampilkan peringatan konfigurasi
   */
  function showConfigWarning() {
    const loginError = document.getElementById('loginError');
    const loginErrorText = document.getElementById('loginErrorText');
    if (loginError && loginErrorText) {
      loginErrorText.textContent = 'Konfigurasi Firebase belum diisi. Buka file js/firebase-config.js dan masukkan konfigurasi Firebase Anda.';
      loginError.style.display = 'flex';
    }
  }

  /**
   * Setup semua event listener global
   */
  function setupEventListeners() {
    // Login Form Submit
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
      loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;
        Auth.loginWithEmail(email, password);
      });
    }

    // Google Login Button
    const googleBtn = document.getElementById('googleLoginBtn');
    if (googleBtn) {
      googleBtn.addEventListener('click', () => Auth.loginWithGoogle());
    }

    // Forgot Password Button
    const forgotBtn = document.getElementById('forgotPasswordBtn');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', () => {
        document.getElementById('forgotPasswordModal').style.display = 'flex';
      });
    }

    // Send Reset Password
    const sendResetBtn = document.getElementById('sendResetBtn');
    if (sendResetBtn) {
      sendResetBtn.addEventListener('click', async () => {
        const email = document.getElementById('resetEmail').value.trim();
        const resetError = document.getElementById('resetError');
        const resetErrorText = document.getElementById('resetErrorText');
        const resetSuccess = document.getElementById('resetSuccess');
        const resetSuccessText = document.getElementById('resetSuccessText');

        resetError.style.display = 'none';
        resetSuccess.style.display = 'none';

        if (!email) {
          resetErrorText.textContent = 'Masukkan email Anda.';
          resetError.style.display = 'flex';
          return;
        }

        sendResetBtn.disabled = true;
        sendResetBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mengirim...';

        const result = await Auth.resetPassword(email);
        sendResetBtn.disabled = false;
        sendResetBtn.textContent = 'Kirim Tautan Reset';

        if (result.success) {
          resetSuccessText.textContent = result.message;
          resetSuccess.style.display = 'flex';
          document.getElementById('resetEmail').value = '';
        } else {
          resetErrorText.textContent = result.error;
          resetError.style.display = 'flex';
        }
      });
    }

    // Toggle Password Visibility
    document.querySelectorAll('.toggle-password').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-target');
        const input = document.getElementById(targetId);
        if (input) {
          const isPassword = input.type === 'password';
          input.type = isPassword ? 'text' : 'password';
          btn.querySelector('i').className = isPassword ? 'fas fa-eye-slash' : 'fas fa-eye';
        }
      });
    });

    // Modal Close Buttons
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        const modalId = btn.getAttribute('data-close');
        const modal = document.getElementById(modalId);
        if (modal) modal.style.display = 'none';
      });
    });

    // Modal Backdrop Click to Close
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', () => {
        const modal = backdrop.closest('.modal');
        if (modal) modal.style.display = 'none';
      });
    });

    // Sidebar Toggle (Mobile)
    const sidebarToggle = document.getElementById('sidebarToggle');
    const sidebar = document.getElementById('sidebar');
    const sidebarOverlay = document.getElementById('sidebarOverlay');
    const sidebarClose = document.getElementById('sidebarClose');

    if (sidebarToggle) {
      sidebarToggle.addEventListener('click', () => openSidebar());
    }
    if (sidebarClose) {
      sidebarClose.addEventListener('click', () => closeSidebar());
    }
    if (sidebarOverlay) {
      sidebarOverlay.addEventListener('click', () => closeSidebar());
    }

    // Logout Button
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => Auth.logout());
    }

    // Notification Button
    const notifBtn = document.getElementById('notificationBtn');
    const notifDropdown = document.getElementById('notificationDropdown');
    if (notifBtn && notifDropdown) {
      notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notifDropdown.style.display = notifDropdown.style.display === 'none' ? 'block' : 'none';
      });

      // Close dropdown when clicking outside
      document.addEventListener('click', (e) => {
        if (!notifDropdown.contains(e.target) && e.target !== notifBtn) {
          notifDropdown.style.display = 'none';
        }
      });
    }

    // Clear Notifications
    const clearNotifBtn = document.getElementById('clearNotifications');
    if (clearNotifBtn) {
      clearNotifBtn.addEventListener('click', async () => {
        const uid = Auth.getUid();
        if (uid) {
          await Database.Notifications.markAllRead(uid);
          loadNotifications(uid);
          updateNotificationBadge(0);
        }
      });
    }

    // Profile Button
    const profileBtn = document.getElementById('profileBtn');
    if (profileBtn) {
      profileBtn.addEventListener('click', () => {
        if (Auth.getRole() === 'siswa') {
          Router.navigate('/siswa/profile');
        }
      });
    }

    // Auth events
    Utils.eventBus.on('auth:login', onUserLogin);
    Utils.eventBus.on('auth:logout', onUserLogout);
  }

  /**
   * Buka sidebar (mobile)
   */
  function openSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebar) sidebar.classList.add('open');
    if (overlay) overlay.classList.add('active');
  }

  /**
   * Tutup sidebar (mobile)
   */
  function closeSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebar) sidebar.classList.remove('open');
    if (overlay) overlay.classList.remove('active');
  }

  /**
   * Handler saat user berhasil login
   */
  function onUserLogin(data) {
    // Build sidebar navigation
    Router.buildSidebarNav();

    // Update sidebar info
    Auth.updateSidebarInfo();

    // Load notifications
    loadNotifications(data.user.uid);

    // Close sidebar on mobile
    closeSidebar();
  }

  /**
   * Handler saat user logout
   */
  function onUserLogout() {
    // Clear notifications
    document.getElementById('notificationList').innerHTML = `
      <div class="notification-empty">
        <i class="fas fa-bell-slash"></i>
        <p>Tidak ada notifikasi</p>
      </div>
    `;
    updateNotificationBadge(0);
  }

  /**
   * Load notifikasi pengguna
   */
  async function loadNotifications(uid) {
    try {
      const notifications = await Database.Notifications.get(uid, 15);
      const listEl = document.getElementById('notificationList');
      if (!listEl) return;

      if (notifications.length === 0) {
        listEl.innerHTML = `
          <div class="notification-empty">
            <i class="fas fa-bell-slash"></i>
            <p>Tidak ada notifikasi</p>
          </div>
        `;
        return;
      }

      listEl.innerHTML = notifications.map(notif => `
        <div class="notification-item ${notif.dibaca ? '' : 'unread'}" data-notif-id="${notif.id}">
          ${notif.dibaca ? '' : '<div class="notification-dot"></div>'}
          <div class="notification-item-text">
            <p><strong>${Utils.sanitize(notif.judul)}</strong></p>
            <p>${Utils.sanitize(notif.pesan)}</p>
            <span>${Utils.formatDate(notif.timestamp, 'relative')}</span>
          </div>
        </div>
      `).join('');

      // Click handler untuk notifikasi
      listEl.querySelectorAll('.notification-item').forEach(item => {
        item.addEventListener('click', async () => {
          const notifId = item.getAttribute('data-notif-id');
          if (notifId) {
            await Database.Notifications.markRead(uid, notifId);
            item.classList.remove('unread');
            item.querySelector('.notification-dot')?.remove();
            updateNotificationBadge(-1);
          }
        });
      });

      // Update badge
      const unread = notifications.filter(n => !n.dibaca).length;
      updateNotificationBadge(unread);

      // Listen for new notifications
      Database.Notifications.onNewNotification(uid, async (newNotif) => {
        if (!newNotif.dibaca) {
          updateNotificationBadge(+1);
          loadNotifications(uid);
        }
      });

    } catch (e) {
      console.error('[App] Gagal load notifikasi:', e);
    }
  }

  /**
   * Update notification badge count
   */
  function updateNotificationBadge(count) {
    const badge = document.getElementById('notificationBadge');
    if (!badge) return;

    // Get current count from badge
    let current = parseInt(badge.textContent) || 0;
    current = Math.max(0, current + (count || 0));

    if (count < 0) {
      // Mark as read - recalculate
      const uid = Auth.getUid();
      if (uid) {
        Database.Notifications.getUnreadCount(uid).then(c => {
          if (c > 0) {
            badge.textContent = c > 99 ? '99+' : c;
            badge.style.display = 'flex';
          } else {
            badge.style.display = 'none';
          }
        });
        return;
      }
    }

    if (current > 0) {
      badge.textContent = current > 99 ? '99+' : current;
      badge.style.display = 'flex';
    } else {
      badge.style.display = 'none';
    }
  }

  /**
   * Monitor status jaringan
   */
  function setupNetworkMonitor() {
    window.addEventListener('online', () => {
      Utils.showToast('Koneksi internet kembali tersedia', 'success');
    });

    window.addEventListener('offline', () => {
      Utils.showToast('Koneksi internet terputus', 'warning', 6000);
    });
  }

  /**
   * Expose global functions untuk onclick handlers
   */
  function exposeGlobals() {
    // Router
    window.Router = Router;
    window.Utils = Utils;
    window.Auth = Auth;
    window.Database = Database;
    window.Admin = Admin;
    window.Pengawas = Pengawas;
    window.Guru = Guru;
    window.Siswa = Siswa;
    window.App = App;
  }

  // Public API
  return {
    init,
    openSidebar,
    closeSidebar,
    loadNotifications,
    updateNotificationBadge
  };
})();

// ============================================
// BOOT APPLICATION
// ============================================
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
