/**
 * ============================================
 * Firebase Configuration
 * UjianKu - Sistem Ujian Digital
 * ============================================
 * 
 * Ganti konfigurasi di bawah dengan konfigurasi Firebase Anda.
 * Dapatkan dari Firebase Console > Project Settings > Web App.
 */

const FirebaseConfig = (() => {
  // ==========================================
  // GANTI DENGAN KONFIGURASI FIREBASE ANDA
  // ==========================================
  const config = {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_PROJECT.firebaseapp.com",
    databaseURL: "https://YOUR_PROJECT-default-rtdb.firebaseio.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT.appspot.com",
    messagingSenderId: "YOUR_SENDER_ID",
    appId: "YOUR_APP_ID"
  };

  // Inisialisasi Firebase
  let app, auth, db;

  function init() {
    try {
      // Cek apakah Firebase sudah diinisialisasi
      if (firebase.apps.length) {
        app = firebase.apps[0];
      } else {
        app = firebase.initializeApp(config);
      }

      auth = firebase.auth();
      db = firebase.database();

      // Konfigurasi persistence
      auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);

      console.log('[Firebase] Inisialisasi berhasil');
      return { app, auth, db };
    } catch (error) {
      console.error('[Firebase] Gagal menginisialisasi:', error);
      throw error;
    }
  }

  /**
   * Mendapatkan referensi auth
   */
  function getAuth() {
    if (!auth) throw new Error('Firebase belum diinisialisasi. Panggil init() terlebih dahulu.');
    return auth;
  }

  /**
   * Mendapatkan referensi database
   */
  function getDb() {
    if (!db) throw new Error('Firebase belum diinisialisasi. Panggil init() terlebih dahulu.');
    return db;
  }

  /**
   * Mendapatkan referensi app
   */
  function getApp() {
    if (!app) throw new Error('Firebase belum diinisialisasi. Panggil init() terlebih dahulu.');
    return app;
  }

  /**
   * Cek apakah konfigurasi sudah diisi (bukan placeholder)
   */
  function isConfigured() {
    return config.apiKey !== 'YOUR_API_KEY';
  }

  /**
   * Mendapatkan UID pengguna yang sedang login
   */
  function getCurrentUid() {
    const user = auth?.currentUser;
    return user ? user.uid : null;
  }

  /**
   * Mendapatkan token ID pengguna saat ini
   */
  async function getIdToken() {
    const user = auth?.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch (e) {
      console.error('[Firebase] Gagal mendapatkan token:', e);
      return null;
    }
  }

  /**
   * Force refresh token
   */
  async function refreshIdToken() {
    const user = auth?.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken(true);
    } catch (e) {
      console.error('[Firebase] Gagal refresh token:', e);
      return null;
    }
  }

  // Public API
  return {
    init,
    getAuth,
    getDb,
    getApp,
    isConfigured,
    getCurrentUid,
    getIdToken,
    refreshIdToken
  };
})();
