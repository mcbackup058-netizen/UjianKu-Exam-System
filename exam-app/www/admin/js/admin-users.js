/* ===================================================
   Admin Users - CRUD with enhanced management
   =================================================== */
const AdminUsers = {
    users: [],
    filteredUsers: [],
    currentPage: 1,
    perPage: 10,
    searchQuery: '',
    roleFilter: 'all',
    sortBy: 'nama',
    sortDir: 'asc',

    async render() {
        const container = document.getElementById('pageContainer');
        container.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px">
            <h2>Kelola Pengguna</h2>
            <button class="btn btn-primary" onclick="AdminUsers.showCreateModal()">
                <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16"><path fill-rule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clip-rule="evenodd"/></svg>
                Tambah Pengguna
            </button>
        </div>
        <div class="data-card">
            <div class="data-card-header">
                <div class="data-card-actions">
                    <div class="search-box">
                        <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd"/></svg>
                        <input type="text" id="userSearch" placeholder="Cari pengguna..." oninput="AdminUsers.onSearch(this.value)"/>
                    </div>
                    <select class="filter-select" id="userRoleFilter" onchange="AdminUsers.onFilterChange(this.value)">
                        <option value="all">Semua Role</option>
                        <option value="admin">Admin</option>
                        <option value="pengawas">Pengawas</option>
                        <option value="guru">Guru</option>
                        <option value="siswa">Siswa</option>
                    </select>
                </div>
            </div>
            <div class="data-table-wrap">
                <table class="data-table">
                    <thead><tr>
                        <th onclick="AdminUsers.sortBy('nama')">Nama ${this.sortIcon('nama')}</th>
                        <th onclick="AdminUsers.sortBy('role')">Role</th>
                        <th>Status</th>
                        <th>QR Card</th>
                        <th>2FA</th>
                        <th>Terakhir Login</th>
                        <th>Aksi</th>
                    </tr></thead>
                    <tbody id="usersTableBody"></tbody>
                </table>
            </div>
            <div class="pagination" id="usersPagination"></div>
        </div>
        ${this.getCreateModalHTML()}`;
        await this.loadUsers();
    },

    sortIcon(field) {
        if (this.sortBy !== field) return '';
        return this.sortDir === 'asc' ? ' \u25B2' : ' \u25BC';
    },

    async loadUsers() {
        try {
            const snap = await firebase.database().ref('users').once('value');
            this.users = [];
            if (snap.exists()) {
                snap.forEach(child => {
                    this.users.push({ uid: child.key, ...child.val() });
                });
            }
            this.applyFilters();
        } catch (e) {
            AdminApp.toast('Gagal memuat data pengguna: ' + e.message, 'error');
        }
    },

    applyFilters() {
        this.filteredUsers = this.users.filter(u => {
            const matchSearch = !this.searchQuery ||
                (u.nama || '').toLowerCase().includes(this.searchQuery.toLowerCase()) ||
                (u.email || '').toLowerCase().includes(this.searchQuery.toLowerCase()) ||
                (u.nis || '').toLowerCase().includes(this.searchQuery.toLowerCase());
            const matchRole = this.roleFilter === 'all' || u.role === this.roleFilter;
            return matchSearch && matchRole;
        });
        // Sort
        this.filteredUsers.sort((a, b) => {
            const valA = (a[this.sortBy] || '').toLowerCase();
            const valB = (b[this.sortBy] || '').toLowerCase();
            return this.sortDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        });
        this.renderTable();
    },

    renderTable() {
        const tbody = document.getElementById('usersTableBody');
        if (!tbody) return;
        const start = (this.currentPage - 1) * this.perPage;
        const pageUsers = this.filteredUsers.slice(start, start + this.perPage);

        if (pageUsers.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="empty-state"><p>Tidak ada pengguna ditemukan</p></td></tr>`;
        } else {
            tbody.innerHTML = pageUsers.map(u => `
                <tr>
                    <td><strong>${u.nama || '-'}</strong><br/><span style="font-size:11px;color:var(--text-dim)">${u.email || '-'}</span></td>
                    <td><span class="badge badge-${u.role}">${(u.role || '').toUpperCase()}</span></td>
                    <td><span class="badge ${u.isActive !== false ? 'badge-active' : 'badge-inactive'}">${u.isActive !== false ? 'Aktif' : 'Nonaktif'}</span></td>
                    <td><button class="btn btn-sm btn-outline" onclick="AdminQR.viewCard('${u.uid}')">Lihat</button></td>
                    <td><span class="badge ${u.twoFAEnabled ? 'badge-active' : 'badge-inactive'}">${u.twoFAEnabled ? 'Aktif' : '-'}</span></td>
                    <td style="font-size:12px;color:var(--text-muted)">${u.lastLogin ? new Date(u.lastLogin).toLocaleString('id-ID') : '-'}</td>
                    <td><div class="table-actions">
                        <button class="btn-icon" title="Edit" onclick="AdminUsers.editUser('${u.uid}')"><svg viewBox="0 0 20 20" fill="currentColor"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/></svg></button>
                        <button class="btn-icon" title="Reset Password" onclick="AdminUsers.resetPassword('${u.uid}','${u.email || ''}')"><svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clip-rule="evenodd"/></svg></button>
                        ${u.role !== 'admin' ? `<button class="btn-icon" title="Hapus" style="color:var(--error)" onclick="AdminUsers.deleteUser('${u.uid}','${u.nama || ''}')"><svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd"/></svg></button>` : ''}
                    </div></td>
                </tr>`).join('');
        }
        this.renderPagination();
    },

    renderPagination() {
        const el = document.getElementById('usersPagination');
        if (!el) return;
        const total = Math.ceil(this.filteredUsers.length / this.perPage);
        const start = (this.currentPage - 1) * this.perPage + 1;
        const end = Math.min(this.currentPage * this.perPage, this.filteredUsers.length);

        let btns = '';
        for (let i = 1; i <= total; i++) {
            btns += `<button class="${i === this.currentPage ? 'active' : ''}" onclick="AdminUsers.goToPage(${i})">${i}</button>`;
        }

        el.innerHTML = `
            <div class="pagination-info">Menampilkan ${start}-${end} dari ${this.filteredUsers.length} pengguna</div>
            <div class="pagination-btns">
                <button ${this.currentPage <= 1 ? 'disabled' : ''} onclick="AdminUsers.goToPage(${this.currentPage - 1})">Prev</button>
                ${btns}
                <button ${this.currentPage >= total ? 'disabled' : ''} onclick="AdminUsers.goToPage(${this.currentPage + 1})">Next</button>
            </div>`;
    },

    goToPage(page) { this.currentPage = page; this.renderTable(); },
    onSearch(query) { this.searchQuery = query; this.currentPage = 1; this.applyFilters(); },
    onFilterChange(role) { this.roleFilter = role; this.currentPage = 1; this.applyFilters(); },
    sortBy(field) {
        if (this.sortBy === field) this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
        else { this.sortBy = field; this.sortDir = 'asc'; }
        this.applyFilters();
    },

    getCreateModalHTML() {
        return `
        <div id="userModal" class="modal hidden">
            <div class="modal-overlay" onclick="AdminUsers.closeModal()"></div>
            <div class="modal-content">
                <div class="modal-header"><h3 id="userModalTitle">Tambah Pengguna</h3><button class="btn-icon" onclick="AdminUsers.closeModal()"><svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd"/></svg></button></div>
                <div class="modal-body">
                    <input type="hidden" id="editUserId"/>
                    <div class="form-row" style="margin-bottom:16px">
                        <div class="form-group-admin"><label>Nama Lengkap</label><input id="userNama" placeholder="Nama lengkap"/></div>
                        <div class="form-group-admin"><label>NIS / NIP</label><input id="userNIS" placeholder="Nomor Induk"/></div>
                    </div>
                    <div class="form-row" style="margin-bottom:16px">
                        <div class="form-group-admin"><label>Role</label><select id="userRole"><option value="siswa">Siswa</option><option value="guru">Guru</option><option value="pengawas">Pengawas</option></select></div>
                        <div class="form-group-admin"><label>Kelas (untuk Siswa)</label><input id="userKelas" placeholder="Contoh: X-A"/></div>
                    </div>
                    <div class="form-row" style="margin-bottom:16px">
                        <div class="form-group-admin"><label>Email</label><input id="userEmail" type="email" placeholder="email@contoh.com"/></div>
                        <div class="form-group-admin"><label>Password</label><input id="userPassword" type="password" placeholder="Min 8 karakter"/></div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-ghost" onclick="AdminUsers.closeModal()">Batal</button>
                    <button class="btn btn-primary" onclick="AdminUsers.saveUser()">Simpan</button>
                </div>
            </div>
        </div>`;
    },

    showCreateModal() {
        document.getElementById('userModalTitle').textContent = 'Tambah Pengguna';
        document.getElementById('editUserId').value = '';
        document.getElementById('userNama').value = '';
        document.getElementById('userNIS').value = '';
        document.getElementById('userRole').value = 'siswa';
        document.getElementById('userKelas').value = '';
        document.getElementById('userEmail').value = '';
        document.getElementById('userPassword').value = '';
        document.getElementById('userPassword').disabled = false;
        document.getElementById('userModal').classList.remove('hidden');
    },

    async editUser(uid) {
        const user = this.users.find(u => u.uid === uid);
        if (!user) return;
        document.getElementById('userModalTitle').textContent = 'Edit Pengguna';
        document.getElementById('editUserId').value = uid;
        document.getElementById('userNama').value = user.nama || '';
        document.getElementById('userNIS').value = user.nis || '';
        document.getElementById('userRole').value = user.role || 'siswa';
        document.getElementById('userKelas').value = user.kelasId || '';
        document.getElementById('userEmail').value = user.email || '';
        document.getElementById('userPassword').value = '';
        document.getElementById('userPassword').disabled = true;
        document.getElementById('userModal').classList.remove('hidden');
    },

    closeModal() { document.getElementById('userModal')?.classList.add('hidden'); },

    async saveUser() {
        const editId = document.getElementById('editUserId').value;
        const nama = document.getElementById('userNama').value.trim();
        const nis = document.getElementById('userNIS').value.trim();
        const role = document.getElementById('userRole').value;
        const kelas = document.getElementById('userKelas').value.trim();
        const email = document.getElementById('userEmail').value.trim();
        const password = document.getElementById('userPassword').value;

        if (!nama) return AdminApp.toast('Nama wajib diisi', 'error');
        if (!editId && !email) return AdminApp.toast('Email wajib diisi', 'error');
        if (!editId && password.length < 8) return AdminApp.toast('Password minimal 8 karakter', 'error');

        try {
            if (editId) {
                // Update existing
                const updates = { nama, nis, role };
                if (kelas) updates.kelasId = kelas;
                await firebase.database().ref(`users/${editId}`).update(updates);
                await firebase.database().ref(`users_public/${editId}`).update({ nama, role, isActive: true });
                AdminApp.toast('Pengguna berhasil diperbarui', 'success');
            } else {
                // Create new user in Firebase Auth
                const cred = await firebase.auth().createUserWithEmailAndPassword(email, password);
                const uid = cred.user.uid;
                // Save to RTDB
                const userData = {
                    email, nama, nis, role,
                    kelasId: kelas || null,
                    isActive: true,
                    createdAt: new Date().toISOString(),
                    qrToken: this.generateQRToken(uid, role),
                    lastLogin: null
                };
                await firebase.database().ref(`users/${uid}`).set(userData);
                await firebase.database().ref(`users_public/${uid}`).set({ nama, role, isActive: true });
                AdminApp.toast('Pengguna berhasil dibuat. Kartu QR dapat dicetak.', 'success');
            }
            this.closeModal();
            await this.loadUsers();
        } catch (e) {
            AdminApp.toast('Gagal menyimpan: ' + e.message, 'error');
        }
    },

    deleteUser(uid, nama) {
        showConfirm('Hapus Pengguna', `Yakin ingin menghapus "${nama}"? Tindakan ini tidak dapat dibatalkan.`, async () => {
            try {
                await firebase.database().ref(`users/${uid}`).remove();
                await firebase.database().ref(`users_public/${uid}`).remove();
                // Note: Firebase Auth user should be deleted via Admin SDK (Cloud Function)
                AdminApp.toast('Pengguna berhasil dihapus', 'success');
                await this.loadUsers();
            } catch (e) {
                AdminApp.toast('Gagal menghapus: ' + e.message, 'error');
            }
        });
    },

    async resetPassword(uid, email) {
        if (!email) return AdminApp.toast('Email tidak tersedia', 'error');
        showConfirm('Reset Password', `Kirim link reset password ke ${email}?`, async () => {
            try {
                await firebase.auth().sendPasswordResetEmail(email);
                AdminApp.toast('Link reset password terkirim', 'success');
            } catch (e) {
                AdminApp.toast('Gagal mengirim reset: ' + e.message, 'error');
            }
        });
    },

    generateQRToken(uid, role) {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let token = '';
        for (let i = 0; i < 32; i++) token += chars.charAt(Math.floor(Math.random() * chars.length));
        return token;
    }
};
