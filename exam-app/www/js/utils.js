/**
 * ============================================
 * Utility Functions
 * UjianKu - Sistem Ujian Digital
 * ============================================
 */

const Utils = (() => {
  // ==========================================
  // ENKRIPSI / DEKRIPSI (CryptoJS)
  // ==========================================
  const ENCRYPTION_KEY = 'ujianku_secure_key_2024';

  /**
   * Enkripsi teks menggunakan AES
   */
  function encrypt(text) {
    if (!text) return '';
    try {
      return CryptoJS.AES.encrypt(text, ENCRYPTION_KEY).toString();
    } catch (e) {
      console.error('[Utils] Gagal enkripsi:', e);
      return text;
    }
  }

  /**
   * Dekripsi teks menggunakan AES
   */
  function decrypt(ciphertext) {
    if (!ciphertext) return '';
    try {
      const bytes = CryptoJS.AES.decrypt(ciphertext, ENCRYPTION_KEY);
      return bytes.toString(CryptoJS.enc.Utf8);
    } catch (e) {
      console.error('[Utils] Gagal dekripsi:', e);
      return '';
    }
  }

  /**
   * Hash password menggunakan SHA-256
   */
  function hashPassword(password) {
    return CryptoJS.SHA256(password).toString();
  }

  // ==========================================
  // SANITASI (XSS Prevention)
  // ==========================================

  /**
   * Sanitasi teks dari XSS
   */
  function sanitize(str) {
    if (!str) return '';
    if (typeof str !== 'string') str = String(str);
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    };
    return str.replace(/[&<>"']/g, m => map[m]);
  }

  /**
   * Sanitasi HTML (stripping tags)
   */
  function stripHtml(html) {
    if (!html) return '';
    const tmp = document.createElement('DIV');
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || '';
  }

  /**
   * Sanitasi input form
   */
  function sanitizeInput(input) {
    return sanitize(stripHtml(input));
  }

  // ==========================================
  // FORMAT TANGGAL & WAKTU (Lokal Indonesia)
  // ==========================================

  /**
   * Format tanggal ke format Indonesia
   * @param {Date|string|number} date
   * @param {string} format - 'full', 'date', 'time', 'datetime', 'relative', 'short'
   */
  function formatDate(date, format = 'full') {
    if (!date) return '-';
    const d = new Date(date);
    if (isNaN(d.getTime())) return '-';

    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];

    const days = [
      'Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'
    ];

    const pad = n => String(n).padStart(2, '0');

    switch (format) {
      case 'full':
        return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
      case 'date':
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
      case 'time':
        return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
      case 'datetime':
        return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      case 'short':
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      case 'relative':
        return getRelativeTime(d);
      case 'iso':
        return d.toISOString();
      default:
        return d.toLocaleDateString('id-ID');
    }
  }

  /**
   * Mendapatkan waktu relatif (5 menit yang lalu, dll)
   */
  function getRelativeTime(date) {
    const d = new Date(date);
    const now = new Date();
    const diff = now - d;
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (seconds < 60) return 'Baru saja';
    if (minutes < 60) return `${minutes} menit yang lalu`;
    if (hours < 24) return `${hours} jam yang lalu`;
    if (days < 7) return `${days} hari yang lalu`;
    if (days < 30) return `${Math.floor(days / 7)} minggu yang lalu`;
    return formatDate(date, 'short');
  }

  /**
   * Format durasi dari detik ke format jam:menit:detik
   */
  function formatDuration(seconds) {
    if (!seconds || seconds < 0) return '00:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    const pad = n => String(n).padStart(2, '0');
    if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
    return `${pad(m)}:${pad(s)}`;
  }

  // ==========================================
  // FORMAT ANGKA
  // ==========================================

  /**
   * Format angka dengan pemisah ribuan
   */
  function formatNumber(num) {
    if (num === null || num === undefined) return '0';
    return Number(num).toLocaleString('id-ID');
  }

  /**
   * Format persentase
   */
  function formatPercent(value, decimals = 1) {
    if (value === null || value === undefined) return '0%';
    return `${Number(value).toFixed(decimals)}%`;
  }

  /**
   * Format mata uang (Rupiah)
   */
  function formatCurrency(amount) {
    if (amount === null || amount === undefined) return 'Rp 0';
    return `Rp ${Number(amount).toLocaleString('id-ID')}`;
  }

  // ==========================================
  // FORMAT FILE
  // ==========================================

  /**
   * Format ukuran file
   */
  function formatFileSize(bytes) {
    if (!bytes) return '0 B';
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${sizes[i]}`;
  }

  // ==========================================
  // VALIDASI
  // ==========================================

  /**
   * Validasi email
   */
  function isValidEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(String(email).toLowerCase());
  }

  /**
   * Validasi password (min 6 karakter)
   */
  function isValidPassword(password) {
    return password && password.length >= 6;
  }

  /**
   * Validasi input tidak kosong
   */
  function isNotEmpty(value) {
    return value !== null && value !== undefined && String(value).trim() !== '';
  }

  /**
   * Validasi angka
   */
  function isNumber(value) {
    return !isNaN(value) && isFinite(value);
  }

  /**
   * Validasi panjang teks
   */
  function isValidLength(value, min, max) {
    if (!value) return false;
    const len = String(value).length;
    return len >= min && len <= max;
  }

  /**
   * Validasi form - kumpulkan error
   */
  function validateForm(rules) {
    // rules = [{ field: 'email', value: 'test', rules: ['required', 'email'] }]
    const errors = [];
    rules.forEach(rule => {
      const val = rule.value;
      if (rule.rules.includes('required') && !isNotEmpty(val)) {
        errors.push({ field: rule.field, message: `${rule.label || rule.field} wajib diisi` });
      } else if (isNotEmpty(val)) {
        if (rule.rules.includes('email') && !isValidEmail(val)) {
          errors.push({ field: rule.field, message: 'Format email tidak valid' });
        }
        if (rule.rules.includes('password') && !isValidPassword(val)) {
          errors.push({ field: rule.field, message: 'Kata sandi minimal 6 karakter' });
        }
        if (rule.rules.includes('number') && !isNumber(val)) {
          errors.push({ field: rule.field, message: `${rule.label || rule.field} harus berupa angka` });
        }
        if (rule.minLength && !isValidLength(val, rule.minLength, 999999)) {
          errors.push({ field: rule.field, message: `${rule.label || rule.field} minimal ${rule.minLength} karakter` });
        }
        if (rule.maxLength && !isValidLength(val, 0, rule.maxLength)) {
          errors.push({ field: rule.field, message: `${rule.label || rule.field} maksimal ${rule.maxLength} karakter` });
        }
      }
    });
    return errors;
  }

  // ==========================================
  // DEBOUNCE & THROTTLE
  // ==========================================

  /**
   * Debounce - delay eksekusi sampai user berhenti
   */
  function debounce(fn, delay = 300) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  /**
   * Throttle - batasi frekuensi eksekusi
   */
  function throttle(fn, limit = 300) {
    let inThrottle = false;
    return function (...args) {
      if (!inThrottle) {
        fn.apply(this, args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  }

  // ==========================================
  // TOAST NOTIFICATION
  // ==========================================

  /**
   * Tampilkan toast notifikasi
   * @param {string} message - Pesan yang ditampilkan
   * @param {string} type - 'success', 'error', 'warning', 'info'
   * @param {number} duration - Durasi tampil dalam ms
   */
  function showToast(message, type = 'info', duration = 4000) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const icons = {
      success: 'fas fa-check-circle',
      error: 'fas fa-times-circle',
      warning: 'fas fa-exclamation-triangle',
      info: 'fas fa-info-circle'
    };

    const titles = {
      success: 'Berhasil',
      error: 'Gagal',
      warning: 'Peringatan',
      info: 'Informasi'
    };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <i class="toast-icon ${icons[type] || icons.info}"></i>
      <div class="toast-content">
        <div class="toast-title">${titles[type] || titles.info}</div>
        <div class="toast-message">${sanitize(message)}</div>
      </div>
      <button class="toast-close" onclick="this.closest('.toast').remove()">
        <i class="fas fa-times"></i>
      </button>
    `;

    container.appendChild(toast);

    // Auto remove
    setTimeout(() => {
      toast.classList.add('toast-exit');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  // ==========================================
  // CONFIRMATION DIALOG
  // ==========================================

  /**
   * Tampilkan dialog konfirmasi
   * @param {string} message - Pesan konfirmasi
   * @param {string} title - Judul dialog
   * @param {object} options - { okText, cancelText, type }
   * @returns {Promise<boolean>}
   */
  function showConfirm(message, title = 'Konfirmasi', options = {}) {
    return new Promise((resolve) => {
      const dialog = document.getElementById('confirmDialog');
      const titleEl = document.getElementById('confirmTitle');
      const messageEl = document.getElementById('confirmMessage');
      const okBtn = document.getElementById('confirmOk');
      const cancelBtn = document.getElementById('confirmCancel');

      if (!dialog) {
        resolve(window.confirm(message));
        return;
      }

      titleEl.textContent = title;
      messageEl.textContent = message;

      okBtn.textContent = options.okText || 'Ya, Lanjutkan';
      cancelBtn.textContent = options.cancelText || 'Batal';

      // Set button type
      okBtn.className = `btn ${options.type === 'danger' ? 'btn-danger' : options.type === 'success' ? 'btn-success' : 'btn-primary'}`;

      dialog.style.display = 'flex';

      const cleanup = (result) => {
        dialog.style.display = 'none';
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        dialog.querySelector('.modal-backdrop')?.removeEventListener('click', onCancel);
        resolve(result);
      };

      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      dialog.querySelector('.modal-backdrop')?.addEventListener('click', onCancel);
    });
  }

  // ==========================================
  // LOADING INDICATOR
  // ==========================================

  let loadingCount = 0;

  /**
   * Tampilkan loading overlay
   */
  function showLoading(text = 'Memuat...') {
    const overlay = document.getElementById('loadingOverlay');
    const textEl = document.getElementById('loadingText');
    if (overlay) {
      if (textEl) textEl.textContent = text;
      overlay.style.display = 'flex';
    }
    loadingCount++;
  }

  /**
   * Sembunyikan loading overlay
   */
  function hideLoading() {
    loadingCount = Math.max(0, loadingCount - 1);
    if (loadingCount === 0) {
      const overlay = document.getElementById('loadingOverlay');
      if (overlay) overlay.style.display = 'none';
    }
  }

  // ==========================================
  // UTILITY LAINNYA
  // ==========================================

  /**
   * Generate ID acak
   */
  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Mendapatkan inisial dari nama
   */
  function getInitials(name) {
    if (!name) return '?';
    return name.split(' ')
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .substr(0, 2);
  }

  /**
   * Capitalize first letter
   */
  function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  /**
   * Pilih warna berdasarkan skor
   */
  function getScoreColor(score, max = 100) {
    const pct = (score / max) * 100;
    if (pct >= 80) return 'excellent';
    if (pct >= 60) return 'good';
    if (pct >= 40) return 'average';
    return 'poor';
  }

  /**
   * Pilih badge class berdasarkan status
   */
  function getStatusBadge(status) {
    const map = {
      active: 'badge-success',
      aktif: 'badge-success',
      online: 'badge-success',
      selesai: 'badge-success',
      lulus: 'badge-success',
      inactive: 'badge-muted',
      tidak_aktif: 'badge-muted',
      offline: 'badge-muted',
      pending: 'badge-warning',
      menunggu: 'badge-warning',
      berlangsung: 'badge-primary',
      dibatalkan: 'badge-error',
      gagal: 'badge-error'
    };
    return map[status?.toLowerCase()] || 'badge-muted';
  }

  /**
   * Pilih label Indonesia dari status
   */
  function getStatusLabel(status) {
    const map = {
      active: 'Aktif',
      inactive: 'Tidak Aktif',
      online: 'Online',
      offline: 'Offline',
      pending: 'Menunggu',
      scheduled: 'Terjadwal',
      ongoing: 'Berlangsung',
      completed: 'Selesai',
      cancelled: 'Dibatalkan',
      passed: 'Lulus',
      failed: 'Tidak Lulus',
      flagged: 'Ditandai'
    };
    return map[status] || capitalize(status || '-');
  }

  /**
   * Generate nomor soal (A, B, C, D, E)
   */
  function getOptionLetter(index) {
    return String.fromCharCode(65 + index); // A=0, B=1, dst.
  }

  /**
   * Acak array (Fisher-Yates shuffle)
   */
  function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /**
   * Deep clone object
   */
  function deepClone(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return obj;
    }
  }

  /**
   * Escape string untuk query Firebase
   */
  function escapeFirebaseKey(key) {
    return String(key).replace(/[.#$\[\]\/]/g, '_');
  }

  /**
   * Cek apakah di dalam Capacitor (mobile app)
   */
  function isMobileApp() {
    return typeof window.Capacitor !== 'undefined';
  }

  /**
   * Cek koneksi internet
   */
  function isOnline() {
    return navigator.onLine;
  }

  /**
   * Event bus untuk komunikasi antar modul
   */
  const eventBus = {
    _events: {},

    on(event, callback) {
      if (!this._events[event]) this._events[event] = [];
      this._events[event].push(callback);
    },

    off(event, callback) {
      if (!this._events[event]) return;
      this._events[event] = this._events[event].filter(cb => cb !== callback);
    },

    emit(event, data) {
      if (!this._events[event]) return;
      this._events[event].forEach(cb => {
        try {
          cb(data);
        } catch (e) {
          console.error(`[EventBus] Error di event "${event}":`, e);
        }
      });
    }
  };

  /**
   * Session storage helper
   */
  const storage = {
    get(key) {
      try {
        return JSON.parse(localStorage.getItem(key));
      } catch {
        return null;
      }
    },

    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        console.warn('[Storage] Gagal menyimpan:', e);
      }
    },

    remove(key) {
      localStorage.removeItem(key);
    },

    clear() {
      localStorage.clear();
    }
  };

  // Public API
  return {
    encrypt,
    decrypt,
    hashPassword,
    sanitize,
    stripHtml,
    sanitizeInput,
    formatDate,
    formatDuration,
    formatNumber,
    formatPercent,
    formatCurrency,
    formatFileSize,
    isValidEmail,
    isValidPassword,
    isNotEmpty,
    isNumber,
    isValidLength,
    validateForm,
    debounce,
    throttle,
    showToast,
    showConfirm,
    showLoading,
    hideLoading,
    generateId,
    getInitials,
    capitalize,
    getScoreColor,
    getStatusBadge,
    getStatusLabel,
    getOptionLetter,
    shuffleArray,
    deepClone,
    escapeFirebaseKey,
    isMobileApp,
    isOnline,
    eventBus,
    storage
  };
})();
