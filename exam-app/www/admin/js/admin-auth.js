/* ===================================================
   Admin Authentication - Username + Password + 2FA (TOTP)
   =================================================== */
const AdminAuth = {
    _pendingUser: null,
    _2FAAttemptCount: 0,
    _lockoutUntil: 0,

    async loginStep1() {
        const username = document.getElementById('adminUsername').value.trim();
        const password = document.getElementById('adminPassword').value.trim();
        const errorEl = document.getElementById('loginError1');

        if (!username || !password) {
            errorEl.textContent = 'Username dan password wajib diisi';
            errorEl.classList.remove('hidden');
            return;
        }

        // Check lockout
        if (Date.now() < this._lockoutUntil) {
            const waitSec = Math.ceil((this._lockoutUntil - Date.now()) / 1000);
            errorEl.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${waitSec} detik.`;
            errorEl.classList.remove('hidden');
            return;
        }

        try {
            // Use UjianKu API Server for admin login
            const result = await API.adminLogin(username, password);
            
            if (result.requires2FA) {
                // Store temp token for 2FA verification
                this._tempToken = result.tempToken;
                document.getElementById('loginStep1').classList.add('hidden');
                document.getElementById('loginStep2').classList.remove('hidden');
                errorEl.classList.add('hidden');
                return;
            }

            // Direct login (no 2FA configured)
            AdminApp.setSession({
                uid: result.user.username,
                nama: result.user.name,
                role: 'admin',
                twoFAVerified: !result.user.twoFactorEnabled,
                loginAt: new Date().toISOString(),
                deviceFingerprint: this.getDeviceFingerprint()
            });
            this._pendingUser = null;
            this._2FAAttemptCount = 0;
            AdminApp.showAdminPanel();
        } catch (e) {
            this._2FAAttemptCount++;
            if (this._2FAAttemptCount >= 5) {
                this._lockoutUntil = Date.now() + 10 * 60 * 1000; // 10 min lockout
                this._2FAAttemptCount = 0;
            }
            errorEl.textContent = this.getErrorMessage(e.code || e.message);
            errorEl.classList.remove('hidden');
        }
    },

    async verify2FA() {
        const digits = document.querySelectorAll('#loginStep2 .twofa-digit');
        const code = Array.from(digits).map(d => d.value).join('');
        const errorEl = document.getElementById('loginError2');

        if (code.length !== 6) {
            errorEl.textContent = 'Masukkan kode 6 digit lengkap';
            errorEl.classList.remove('hidden');
            return;
        }

        if (Date.now() < this._lockoutUntil) {
            const waitSec = Math.ceil((this._lockoutUntil - Date.now()) / 1000);
            errorEl.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${waitSec} detik.`;
            errorEl.classList.remove('hidden');
            return;
        }

        try {
            // Use UjianKu API Server for 2FA verification
            const result = await API.verify2FA(this._tempToken, code);
            
            // 2FA verified - create session
            AdminApp.setSession({
                uid: result.user.username,
                nama: result.user.name,
                role: 'admin',
                twoFAVerified: true,
                loginAt: new Date().toISOString(),
                deviceFingerprint: this.getDeviceFingerprint()
            });

            this._pendingUser = null;
            this._tempToken = null;
            this._2FAAttemptCount = 0;
            AdminApp.showAdminPanel();
        } catch (e) {
            errorEl.textContent = e.message || 'Verifikasi gagal';
            errorEl.classList.remove('hidden');
        }
    },

    backToStep1() {
        document.getElementById('loginStep2').classList.add('hidden');
        document.getElementById('loginStep1').classList.remove('hidden');
        document.getElementById('loginError2').classList.add('hidden');
    },

    async setup2FA(uid, nama) {
        // Use UjianKu API Server for 2FA setup
        try {
            const result = await API.setup2FA(this._tempToken);
            AdminApp.show2FASetup(result.secret, result.otpauth_url);
        } catch (e) {
            console.error('[AdminAuth] 2FA setup error:', e);
            AdminApp.toast('Gagal setup 2FA: ' + e.message, 'error');
        }
    },

    async complete2FASetup() {
        const digits = document.querySelectorAll('.setup-digit');
        const code = Array.from(digits).map(d => d.value).join('');
        const errorEl = document.getElementById('setupError');

        if (code.length !== 6) {
            errorEl.textContent = 'Masukkan kode 6 digit untuk verifikasi';
            errorEl.classList.remove('hidden');
            return;
        }

        try {
            const valid = TOTP.verify(AdminApp._temp2FASecret, code);
            if (!valid) throw new Error('Kode salah. Pastikan waktu perangkat akurat.');

            // Enable 2FA
            const session = AdminApp.getSession();
            await firebase.database().ref(`users/${session.uid}`).update({
                twoFAEnabled: true,
                twoFASetupAt: Date.now()
            });

            AdminApp.toast('2FA berhasil diaktifkan!', 'success');

            // Now show admin panel
            AdminApp.setSession({ ...session, twoFAVerified: true });
            AdminApp.showAdminPanel();
        } catch (e) {
            errorEl.textContent = e.message;
            errorEl.classList.remove('hidden');
        }
    },

    async logout() {
        showConfirm('Keluar', 'Apakah Anda yakin ingin keluar?', async () => {
            API.clearSession();
            AdminApp.clearSession();
            AdminApp.showLogin();
            this._pendingUser = null;
            this._tempToken = null;
            AdminApp.toast('Berhasil keluar', 'info');
        });
    },

    copySecret() {
        const secret = document.getElementById('totpSecretKey').textContent;
        navigator.clipboard.writeText(secret).then(() => {
            AdminApp.toast('Kunci rahasia disalin!', 'success');
        }).catch(() => {
            // Fallback
            const input = document.createElement('input');
            input.value = secret;
            document.body.appendChild(input);
            input.select();
            document.execCommand('copy');
            document.body.removeChild(input);
            AdminApp.toast('Kunci rahasia disalin!', 'success');
        });
    },

    getDeviceFingerprint() {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        ctx.textBaseline = 'top';
        ctx.font = '14px Arial';
        ctx.fillText('fingerprint', 2, 2);
        const data = canvas.toDataURL();
        let hash = 0;
        for (let i = 0; i < data.length; i++) {
            const ch = data.charCodeAt(i);
            hash = ((hash << 5) - hash) + ch;
            hash |= 0;
        }
        return hash.toString(36);
    },

    getErrorMessage(code) {
        const messages = {
            'auth/user-not-found': 'Username atau password salah',
            'auth/wrong-password': 'Username atau password salah',
            'auth/invalid-email': 'Format email tidak valid',
            'auth/too-many-requests': 'Terlalu banyak percobaan. Coba lagi nanti.',
            'auth/user-disabled': 'Akun dinonaktifkan. Hubungi super admin.',
            'auth/invalid-credential': 'Username atau password salah'
        };
        return messages[code] || code || 'Terjadi kesalahan. Coba lagi.';
    }
};
