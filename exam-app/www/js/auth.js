/**
 * ============================================
 * Authentication Module
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Menangani login, registrasi, logout, reset password,
 * dan session management.
 */

const Auth = (() => {
  let auth = null;
  let currentUser = null;
  let userProfile = null;
  let sessionTimeout = null;
  const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 menit

  function init() {
    auth = FirebaseConfig.getAuth();

    // Listener untuk perubahan status autentikasi
    auth.onAuthStateChanged(async (user) => {
      if (user) {
        console.log('[Auth] User signed in:', user.uid);
        currentUser = user;

        // Ambil profil dari database
        userProfile = await Database.Users.get(user.uid);

        // Simpan session
        Utils.storage.set('auth_uid', user.uid);

        // Log aktivitas login
        if (userProfile) {
          Database.Logs.add({
            uid: user.uid,
            nama: userProfile.nama,
            aksi: 'login',
            detail: 'Berhasil masuk ke sistem'
          });
        }

        // Tampilkan app, sembunyikan login
        showApp();

        // Emit event
        Utils.eventBus.emit('auth:login', { user, profile: userProfile });

        // Mulai session timeout
        startSessionTimeout();

        // Redirect ke halaman sesuai role
        Router.navigate(getDefaultRoute());
      } else {
        console.log('[Auth] User signed out');
        currentUser = null;
        userProfile = null;
        Utils.storage.remove('auth_uid');

        // Sembunyikan app, tampilkan login
        showLogin();

        Utils.eventBus.emit('auth:logout');

        // Hentikan session timeout
        stopSessionTimeout();
      }
    });
  }

  /**
   * Login dengan email dan password
   */
  async function loginWithEmail(email, password) {
    const loginError = document.getElementById('loginError');
    const loginErrorText = document.getElementById('loginErrorText');
    const loginBtn = document.getElementById('loginBtn');

    try {
      // Tampilkan loading
      loginBtn.querySelector('.btn-text').style.display = 'none';
      loginBtn.querySelector('.btn-loader').style.display = 'inline-flex';
      loginBtn.disabled = true;
      loginError.style.display = 'none';

      // Login ke Firebase
      const credential = await auth.signInWithEmailAndPassword(email, password);
      const user = credential.user;

      // Cek apakah user punya profil di database
      const profile = await Database.Users.get(user.uid);
      if (!profile) {
        // Jika tidak punya profil, logout dan tampilkan error
        await auth.signOut();
        throw new Error('Akun Anda belum terdaftar dalam sistem. Hubungi administrator.');
      }

      // Cek status akun
      if (profile.status === 'inactive' || profile.status === 'tidakt_aktif') {
        await auth.signOut();
        throw new Error('Akun Anda telah dinonaktifkan. Hubungi administrator.');
      }

      return { success: true, user, profile };
    } catch (error) {
      let message = 'Gagal masuk. Periksa email dan kata sandi Anda.';
      
      switch (error.code) {
        case 'auth/user-not-found':
          message = 'Email tidak terdaftar.';
          break;
        case 'auth/wrong-password':
          message = 'Kata sandi salah.';
          break;
        case 'auth/invalid-email':
          message = 'Format email tidak valid.';
          break;
        case 'auth/too-many-requests':
          message = 'Terlalu banyak percobaan login. Coba lagi nanti.';
          break;
        case 'auth/network-request-failed':
          message = 'Koneksi internet bermasalah. Periksa koneksi Anda.';
          break;
        default:
          if (error.message) message = error.message;
      }

      if (loginError && loginErrorText) {
        loginErrorText.textContent = message;
        loginError.style.display = 'flex';
      }

      return { success: false, error: message };
    } finally {
      // Reset button state
      if (loginBtn) {
        loginBtn.querySelector('.btn-text').style.display = 'inline-flex';
        loginBtn.querySelector('.btn-loader').style.display = 'none';
        loginBtn.disabled = false;
      }
    }
  }

  /**
   * Login dengan Google
   */
  async function loginWithGoogle() {
    const loginError = document.getElementById('loginError');
    const loginErrorText = document.getElementById('loginErrorText');
    const googleBtn = document.getElementById('googleLoginBtn');

    try {
      googleBtn.disabled = true;
      googleBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menghubungkan...';
      loginError.style.display = 'none';

      const provider = new firebase.auth.GoogleAuthProvider();
      // Tambahkan scope untuk mendapatkan info dasar
      provider.addScope('email');
      provider.addScope('profile');

      const result = await auth.signInWithPopup(provider);
      const user = result.user;

      // Cek apakah user sudah punya profil
      let profile = await Database.Users.get(user.uid);

      if (!profile) {
        // Buat profil baru untuk pengguna Google pertama kali
        profile = {
          uid: user.uid,
          nama: user.displayName || 'Pengguna Baru',
          email: user.email,
          role: 'siswa',
          kelas: '',
          photoUrl: user.photoURL || '',
          status: 'active'
        };
        await Database.Users.create(user.uid, profile);
      }

      // Cek status akun
      if (profile.status === 'inactive') {
        await auth.signOut();
        throw new Error('Akun Anda telah dinonaktifkan. Hubungi administrator.');
      }

      return { success: true, user, profile };
    } catch (error) {
      if (error.code === 'auth/popup-closed-by-user') {
        // User menutup popup, tidak perlu tampilkan error
        return { success: false, error: null };
      }

      let message = 'Gagal login dengan Google.';
      if (error.code === 'auth/cancelled-popup-request') {
        message = 'Login dibatalkan.';
      } else if (error.message) {
        message = error.message;
      }

      if (loginError && loginErrorText && message) {
        loginErrorText.textContent = message;
        loginError.style.display = 'flex';
      }

      return { success: false, error: message };
    } finally {
      if (googleBtn) {
        googleBtn.disabled = false;
        googleBtn.innerHTML = '<i class="fab fa-google"></i> Login dengan Google';
      }
    }
  }

  /**
   * Registrasi pengguna baru (admin-only)
   */
  async function register(data) {
    try {
      // Validasi
      if (!Utils.isValidEmail(data.email)) {
        return { success: false, error: 'Format email tidak valid' };
      }
      if (!Utils.isValidPassword(data.password)) {
        return { success: false, error: 'Kata sandi minimal 6 karakter' };
      }
      if (!Utils.isNotEmpty(data.nama)) {
        return { success: false, error: 'Nama wajib diisi' };
      }

      // Buat akun Firebase Auth
      const userCredential = await auth.createUserWithEmailAndPassword(data.email, data.password);
      const user = userCredential.user;

      // Buat profil di database
      const profile = {
        nama: data.nama,
        email: data.email,
        role: data.role || 'siswa',
        kelas: data.kelas || '',
        nisn: data.nisn || '',
        nip: data.nip || '',
        mataPelajaran: data.mataPelajaran || '',
        status: data.status || 'active'
      };

      await Database.Users.create(user.uid, profile);

      // Log
      Database.Logs.add({
        uid: currentUser?.uid || user.uid,
        nama: currentUser?.nama || data.nama,
        aksi: 'register_user',
        detail: `Mendaftarkan pengguna baru: ${data.email} (${data.role})`
      });

      return { success: true, user, profile };
    } catch (error) {
      let message = 'Gagal mendaftarkan pengguna.';
      
      switch (error.code) {
        case 'auth/email-already-in-use':
          message = 'Email sudah terdaftar.';
          break;
        case 'auth/weak-password':
          message = 'Kata sandi terlalu lemah.';
          break;
        default:
          if (error.message) message = error.message;
      }

      return { success: false, error: message };
    }
  }

  /**
   * Logout
   */
  async function logout() {
    try {
      const confirmed = await Utils.showConfirm('Apakah Anda yakin ingin keluar?', 'Konfirmasi Keluar');
      if (!confirmed) return;

      // Log logout
      if (currentUser && userProfile) {
        await Database.Logs.add({
          uid: currentUser.uid,
          nama: userProfile.nama,
          aksi: 'logout',
          detail: 'Keluar dari sistem'
        });
      }

      // Bersihkan state
      stopSessionTimeout();

      // Hapus listeners
      Database.Sessions.offStudentStatusChange('*');
      Database.Notifications.offNotification(currentUser?.uid);

      // Logout dari Firebase
      await auth.signOut();
      Utils.storage.clear();

      Router.navigate('');

      Utils.showToast('Berhasil keluar', 'success');
    } catch (error) {
      console.error('[Auth] Gagal logout:', error);
      Utils.showToast('Gagal keluar dari sistem', 'error');
    }
  }

  /**
   * Reset password (kirim email)
   */
  async function resetPassword(email) {
    try {
      if (!Utils.isValidEmail(email)) {
        return { success: false, error: 'Format email tidak valid' };
      }

      await auth.sendPasswordResetEmail(email);
      return { success: true, message: 'Tautan reset kata sandi telah dikirim ke email Anda.' };
    } catch (error) {
      let message = 'Gagal mengirim email reset.';
      if (error.code === 'auth/user-not-found') {
        message = 'Email tidak terdaftar.';
      }
      return { success: false, error: message };
    }
  }

  /**
   * Reset UI
   */
  function showApp() {
    document.getElementById('loginOverlay').style.display = 'none';
    document.getElementById('appShell').style.display = 'flex';
  }

  function showLogin() {
    document.getElementById('loginOverlay').style.display = 'flex';
    document.getElementById('appShell').style.display = 'none';

    // Reset form
    const form = document.getElementById('loginForm');
    if (form) form.reset();
  }

  // ==========================================
  // SESSION MANAGEMENT
  // ==========================================

  function startSessionTimeout() {
    stopSessionTimeout();
    sessionTimeout = setTimeout(() => {
      if (currentUser) {
        Utils.showToast('Sesi telah habis karena tidak ada aktivitas. Silakan masuk kembali.', 'warning');
        auth.signOut();
      }
    }, SESSION_TIMEOUT_MS);
  }

  function stopSessionTimeout() {
    if (sessionTimeout) {
      clearTimeout(sessionTimeout);
      sessionTimeout = null;
    }
  }

  function resetSessionTimeout() {
    if (currentUser) {
      startSessionTimeout();
    }
  }

  // Activity listeners untuk reset timeout
  function setupActivityListeners() {
    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];
    const handler = Utils.throttle(() => resetSessionTimeout(), 60000);
    events.forEach(evt => document.addEventListener(evt, handler, { passive: true }));
  }

  // ==========================================
  // ROLE CHECKING
  // ==========================================

  function getUser() {
    return currentUser;
  }

  function getProfile() {
    return userProfile;
  }

  function getUid() {
    return currentUser?.uid;
  }

  function getRole() {
    return userProfile?.role || null;
  }

  function isLoggedIn() {
    return currentUser !== null;
  }

  function hasRole(roles) {
    if (!userProfile) return false;
    if (Array.isArray(roles)) return roles.includes(userProfile.role);
    return userProfile.role === roles;
  }

  function getDefaultRoute() {
    const role = getRole();
    switch (role) {
      case 'admin': return '/admin';
      case 'pengawas': return '/pengawas';
      case 'guru': return '/guru';
      case 'siswa': return '/siswa';
      default: return '/login';
    }
  }

  /**
   * Update profil sidebar setelah data berubah
   */
  function updateSidebarInfo() {
    if (!userProfile) return;

    const avatarEl = document.getElementById('sidebarAvatar');
    const usernameEl = document.getElementById('sidebarUsername');
    const roleEl = document.getElementById('sidebarRole');

    if (avatarEl) {
      if (userProfile.photoUrl) {
        avatarEl.innerHTML = `<img src="${userProfile.photoUrl}" alt="${userProfile.nama}">`;
      } else {
        avatarEl.innerHTML = Utils.getInitials(userProfile.nama);
      }
    }
    if (usernameEl) usernameEl.textContent = userProfile.nama;
    if (roleEl) roleEl.textContent = Utils.getStatusLabel(userProfile.role);
  }

  /**
   * Refresh profil dari database
   */
  async function refreshProfile() {
    if (!currentUser) return;
    userProfile = await Database.Users.get(currentUser.uid);
    updateSidebarInfo();

    // Cek apakah role berubah - force logout
    if (userProfile && userProfile.forceLogout) {
      await Database.Users.update(currentUser.uid, { forceLogout: false });
      await auth.signOut();
      Utils.showToast('Anda telah dikeluarkan oleh administrator.', 'warning');
    }
  }

  // Public API
  return {
    init,
    loginWithEmail,
    loginWithGoogle,
    register,
    logout,
    resetPassword,
    getUser,
    getProfile,
    getUid,
    getRole,
    isLoggedIn,
    hasRole,
    getDefaultRoute,
    updateSidebarInfo,
    refreshProfile,
    setupActivityListeners
  };
})();
