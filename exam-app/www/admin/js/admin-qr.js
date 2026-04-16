/* ===================================================
   Admin QR Card Generator - ID Card Style
   =================================================== */
const AdminQR = {
    async render() {
        const container = document.getElementById('pageContainer');
        container.innerHTML = `
        <h2 style="margin-bottom:8px">Cetak Kartu QR Login</h2>
        <p style="color:var(--text-muted);margin-bottom:20px">Kartu QR digunakan oleh pengawas, guru, dan siswa untuk login ke aplikasi ujian.</p>
        <div class="data-card" style="margin-bottom:20px">
            <div class="data-card-header">
                <div class="data-card-actions">
                    <select class="filter-select" id="qrRoleFilter" onchange="AdminQR.filterByRole(this.value)">
                        <option value="all">Semua Role</option>
                        <option value="pengawas">Pengawas</option>
                        <option value="guru">Guru</option>
                        <option value="siswa">Siswa</option>
                    </select>
                    <select class="filter-select" id="qrKelasFilter" onchange="AdminQR.filterByKelas(this.value)">
                        <option value="all">Semua Kelas</option>
                    </select>
                    <button class="btn btn-primary btn-sm" onclick="AdminQR.printAllCards()">Cetak Semua</button>
                </div>
            </div>
        </div>
        <div id="qrCardGrid" class="qr-card-grid"></div>`;
        await this.loadCards();
    },

    async loadCards() {
        const snap = await firebase.database().ref('users').once('value');
        const grid = document.getElementById('qrCardGrid');
        if (!grid || !snap.exists()) {
            grid.innerHTML = '<div class="empty-state"><p>Tidak ada data pengguna</p></div>';
            return;
        }

        // Load settings for school name
        let schoolName = 'UjianKu';
        try {
            const settSnap = await firebase.database().ref('settings/namaSekolah').once('value');
            if (settSnap.exists()) schoolName = settSnap.val();
        } catch (e) {}

        // Load classes for filter
        const classes = new Set();
        let html = '';

        snap.forEach(child => {
            const u = { uid: child.key, ...child.val() };
            if (u.role === 'admin' || !u.isActive) return;
            if (u.kelasId) classes.add(u.kelasId);

            const qrData = this.generateQRData(u);
            const roleLabel = { pengawas: 'PENGAWAS', guru: 'GURU', siswa: 'SISWA' }[u.role] || u.role.toUpperCase();
            const serialNo = `QR-${u.uid.slice(-6).toUpperCase()}`;

            html += `
            <div class="qr-card-preview" data-role="${u.role}" data-kelas="${u.kelasId || ''}" id="card-${u.uid}">
                <div class="qr-card-header">
                    <span class="qr-card-school">${schoolName}</span>
                    <span class="qr-card-type">Kartu Login QR</span>
                </div>
                <div class="qr-card-body">
                    <div class="qr-card-photo">
                        <svg viewBox="0 0 48 48" fill="currentColor" width="32" height="32"><path d="M24 24c5.523 0 10-4.477 10-10S29.523 4 24 4 14 8.477 14 14s4.477 10 10 10zm0 4c-6.67 0-20 3.335-20 10v2h40v-2c0-6.665-13.33-10-20-10z"/></svg>
                    </div>
                    <div class="qr-card-info">
                        <h4>${u.nama || '-'}</h4>
                        <div class="card-id">${u.nis || u.email || '-'}</div>
                        <div class="card-role">${roleLabel}${u.kelasId ? ' - Kelas ' + u.kelasId : ''}</div>
                    </div>
                </div>
                <div style="padding:0 16px 16px;display:flex;justify-content:center">
                    <canvas id="qr-${u.uid}" width="180" height="180" style="border-radius:6px"></canvas>
                </div>
                <div class="qr-card-footer">
                    <span class="card-serial">${serialNo}</span>
                    <span class="card-valid">Berlaku: Permanen</span>
                </div>
            </div>`;
        });

        grid.innerHTML = html;

        // Populate class filter
        const kelasSelect = document.getElementById('qrKelasFilter');
        classes.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c; opt.textContent = c;
            kelasSelect.appendChild(opt);
        });

        // Render QR codes on canvases
        requestAnimationFrame(() => {
            snap.forEach(child => {
                const u = { uid: child.key, ...child.val() };
                if (u.role === 'admin') return;
                const canvas = document.getElementById(`qr-${u.uid}`);
                if (canvas) {
                    const qrData = this.generateQRData(u);
                    QRCode.renderToCanvas(canvas, qrData, 180);
                }
            });
        });
    },

    generateQRData(user) {
        const data = {
            uid: user.uid,
            role: user.role,
            nama: user.nama,
            nis: user.nis || '',
            token: user.qrToken || '',
            type: 'examapp_login',
            school: 'UjianKu'
        };
        return JSON.stringify(data);
    },

    async viewCard(uid) {
        const snap = await firebase.database().ref(`users/${uid}`).once('value');
        const user = snap.exists() ? { uid, ...snap.val() } : null;
        if (!user) return AdminApp.toast('Pengguna tidak ditemukan', 'error');

        const schoolName = (await firebase.database().ref('settings/namaSekolah').once('value')).val() || 'UjianKu';
        const roleLabel = { pengawas: 'PENGAWAS', guru: 'GURU', siswa: 'SISWA' }[user.role] || user.role.toUpperCase();

        document.getElementById('modalTitle').textContent = `Kartu QR - ${user.nama}`;
        document.getElementById('qrCardContent').innerHTML = `
        <div style="display:flex;justify-content:center;margin-bottom:16px">
            <div class="qr-card-preview" style="max-width:400px;width:100%">
                <div class="qr-card-header">
                    <span class="qr-card-school">${schoolName}</span>
                    <span class="qr-card-type">Kartu Login QR</span>
                </div>
                <div class="qr-card-body">
                    <div class="qr-card-photo" style="width:100px;height:120px">
                        <svg viewBox="0 0 48 48" fill="currentColor" width="40" height="40"><path d="M24 24c5.523 0 10-4.477 10-10S29.523 4 24 4 14 8.477 14 14s4.477 10 10 10zm0 4c-6.67 0-20 3.335-20 10v2h40v-2c0-6.665-13.33-10-20-10z"/></svg>
                    </div>
                    <div class="qr-card-info">
                        <h4 style="font-size:18px">${user.nama}</h4>
                        <div class="card-id" style="font-size:13px">${user.nis || user.email || '-'}</div>
                        <div class="card-role" style="font-size:13px">${roleLabel}${user.kelasId ? ' - Kelas ' + user.kelasId : ''}</div>
                    </div>
                </div>
                <div style="padding:0 16px 16px;display:flex;justify-content:center">
                    <canvas id="qrModalCanvas" width="240" height="240"></canvas>
                </div>
                <div class="qr-card-footer">
                    <span class="card-serial">QR-${uid.slice(-6).toUpperCase()}</span>
                    <span class="card-valid">Berlaku: Permanen</span>
                </div>
            </div>
        </div>`;

        document.getElementById('qrCardModal').classList.remove('hidden');

        requestAnimationFrame(() => {
            const canvas = document.getElementById('qrModalCanvas');
            if (canvas) QRCode.renderToCanvas(canvas, this.generateQRData(user), 240);
        });
    },

    closeModal() { document.getElementById('qrCardModal')?.classList.add('hidden'); },

    printCard() {
        window.print();
    },

    filterByRole(role) {
        const cards = document.querySelectorAll('.qr-card-preview');
        cards.forEach(c => {
            c.style.display = (role === 'all' || c.dataset.role === role) ? '' : 'none';
        });
    },

    filterByKelas(kelas) {
        const cards = document.querySelectorAll('.qr-card-preview');
        cards.forEach(c => {
            c.style.display = (kelas === 'all' || c.dataset.kelas === kelas) ? '' : 'none';
        });
    },

    printAllCards() {
        // Make all cards visible temporarily for printing
        const cards = document.querySelectorAll('.qr-card-preview');
        cards.forEach(c => c.style.display = '');
        document.getElementById('qrRoleFilter').value = 'all';
        document.getElementById('qrKelasFilter').value = 'all';
        window.print();
    }
};
