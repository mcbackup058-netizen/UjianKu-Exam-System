/* ===================================================
   Admin Panel - App Controller
   =================================================== */
const AdminApp = {
    currentPage: 'dashboard',
    sidebarOpen: false,

    init() {
        // Check if admin is already logged in
        const session = this.getSession();
        if (session && session.role === 'admin' && session.twoFAVerified) {
            this.showAdminPanel();
        }
        // Setup sidebar navigation
        document.querySelectorAll('.nav-item[data-page]').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                this.navigateTo(item.dataset.page);
            });
        });
        // Setup 2FA digit inputs
        this.setupTOTPInputs();
    },

    getSession() {
        try { return JSON.parse(localStorage.getItem('adminSession')); } catch { return null; }
    },

    setSession(data) {
        localStorage.setItem('adminSession', JSON.stringify(data));
    },

    clearSession() {
        localStorage.removeItem('adminSession');
    },

    showAdminPanel() {
        document.getElementById('loginPage').classList.add('hidden');
        document.getElementById('setup2FAPage').classList.add('hidden');
        document.getElementById('adminPanel').classList.remove('hidden');
        const session = this.getSession();
        if (session) {
            document.getElementById('adminName').textContent = session.nama || 'Administrator';
        }
        this.navigateTo('dashboard');
    },

    showLogin() {
        document.getElementById('loginPage').classList.remove('hidden');
        document.getElementById('adminPanel').classList.add('hidden');
        document.getElementById('setup2FAPage').classList.add('hidden');
        this.resetLoginForm();
    },

    show2FASetup(secret, uri) {
        document.getElementById('loginPage').classList.add('hidden');
        document.getElementById('adminPanel').classList.add('hidden');
        document.getElementById('setup2FAPage').classList.remove('hidden');

        // Render TOTP QR code
        const canvas = document.getElementById('totpQRCanvas');
        QRCode.renderToCanvas(canvas, uri, 200);
        document.getElementById('totpSecretKey').textContent = secret;

        // Store temp secret for verification
        this._temp2FASecret = secret;
    },

    navigateTo(page) {
        this.currentPage = page;
        // Update active nav
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
        document.querySelector(`.nav-item[data-page="${page}"]`)?.classList.add('active');
        // Update breadcrumb
        const names = { dashboard:'Dashboard', users:'Kelola Pengguna', qrcards:'Cetak Kartu QR', security:'Log Keamanan', settings:'Pengaturan' };
        document.getElementById('breadcrumb').textContent = names[page] || page;
        // Load page content
        const container = document.getElementById('pageContainer');
        container.innerHTML = '<div class="loading-overlay"><div class="loading-content"><div class="spinner"></div><p>Memuat...</p></div></div>';

        switch (page) {
            case 'dashboard': AdminDashboard.render(); break;
            case 'users': AdminUsers.render(); break;
            case 'qrcards': AdminQR.render(); break;
            case 'security': AdminSecurity.render(); break;
            case 'settings': AdminSettings.render(); break;
        }
        // Close sidebar on mobile
        if (window.innerWidth <= 768) {
            document.getElementById('sidebar').classList.remove('open');
        }
    },

    refreshData() {
        this.navigateTo(this.currentPage);
    },

    resetLoginForm() {
        document.getElementById('adminUsername').value = '';
        document.getElementById('adminPassword').value = '';
        document.getElementById('loginStep1').classList.remove('hidden');
        document.getElementById('loginStep2').classList.add('hidden');
        document.getElementById('loginError1').classList.add('hidden');
        document.getElementById('loginError2').classList.add('hidden');
        // Reset 2FA inputs
        document.querySelectorAll('#loginStep2 .twofa-digit').forEach(i => i.value = '');
    },

    setupTOTPInputs() {
        const setupInputs = (containerSelector) => {
            const container = document.querySelector(containerSelector);
            if (!container) return;
            const digits = container.querySelectorAll('.twofa-digit');
            digits.forEach((input, idx) => {
                input.addEventListener('input', (e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    e.target.value = val;
                    if (val && idx < digits.length - 1) digits[idx + 1].focus();
                });
                input.addEventListener('keydown', (e) => {
                    if (e.key === 'Backspace' && !e.target.value && idx > 0) digits[idx - 1].focus();
                });
                input.addEventListener('paste', (e) => {
                    e.preventDefault();
                    const text = (e.clipboardData || window.clipboardData).getData('text').replace(/[^0-9]/g, '');
                    text.split('').forEach((ch, i) => { if (digits[idx + i]) digits[idx + i].value = ch; });
                    if (digits[Math.min(idx + text.length, digits.length - 1)]) digits[Math.min(idx + text.length, digits.length - 1)].focus();
                });
            });
        };
        setupInputs('#loginStep2');
        setupInputs('.twofa-setup');
    },

    toast(message, type = 'info') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.innerHTML = `<span class="toast-msg">${message}</span>`;
        container.appendChild(toast);
        setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 300); }, 3500);
    }
};

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
}

// Confirm dialog
let _confirmCallback = null;
function showConfirm(title, message, callback) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    _confirmCallback = callback;
    document.getElementById('confirmDialog').classList.remove('hidden');
}
function closeConfirm() { document.getElementById('confirmDialog').classList.add('hidden'); _confirmCallback = null; }
function executeConfirm() { if (_confirmCallback) _confirmCallback(); closeConfirm(); }

// Admin Settings module
const AdminSettings = {
    render() {
        const container = document.getElementById('pageContainer');
        container.innerHTML = `
        <h2 style="margin-bottom:20px">Pengaturan Sistem</h2>
        <div class="data-card"><div class="data-card-body" style="padding:20px">
            <div class="form-row" style="margin-bottom:16px">
                <div class="form-group-admin"><label>Nama Sekolah</label><input id="settNamaSekolah" value="SMA Negeri 1 Contoh"/></div>
                <div class="form-group-admin"><label>Batas Pelanggaran Maks</label><input type="number" id="settMaxViolation" value="3" min="1" max="10"/></div>
            </div>
            <div class="form-row" style="margin-bottom:16px">
                <div class="form-group-admin"><label>Auto-Submit Ujian</label><select id="settAutoSubmit"><option value="true">Ya</option><option value="false">Tidak</option></select></div>
                <div class="form-group-admin"><label>Mode Fullscreen Ujian</label><select id="settFullscreen"><option value="true">Ya</option><option value="false">Tidak</option></select></div>
            </div>
            <div class="form-row" style="margin-bottom:16px">
                <div class="form-group-admin"><label>Radius Lokasi (meter)</label><input type="number" id="settGeoRadius" value="100" min="10" max="1000"/></div>
                <div class="form-group-admin"><label>Interval GPS (detik)</label><input type="number" id="settGeoInterval" value="60" min="10" max="300"/></div>
            </div>
            <button class="btn btn-primary" onclick="AdminSettings.save()">Simpan Pengaturan</button>
        </div></div>`;
    },
    async save() {
        try {
            const settings = {
                namaSekolah: document.getElementById('settNamaSekolah').value,
                maxViolation: parseInt(document.getElementById('settMaxViolation').value),
                autoSubmit: document.getElementById('settAutoSubmit').value === 'true',
                fullscreenMode: document.getElementById('settFullscreen').value === 'true',
                geoRadius: parseInt(document.getElementById('settGeoRadius').value),
                geoInterval: parseInt(document.getElementById('settGeoInterval').value)
            };
            if (typeof firebase !== 'undefined' && firebase.database) {
                await firebase.database().ref('settings').update(settings);
            }
            AdminApp.toast('Pengaturan berhasil disimpan', 'success');
        } catch (e) {
            AdminApp.toast('Gagal menyimpan pengaturan: ' + e.message, 'error');
        }
    }
};
