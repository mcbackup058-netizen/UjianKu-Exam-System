# UjianKu - Sistem Ujian Digital

Sistem ujian online untuk SMA/SMK dengan keamanan tinggi, proctoring real-time, dan monitoring berbasis VPS.

## Arsitektur

```
┌──────────────┐     ┌──────────────────┐     ┌──────────────┐
│  Admin Panel │────►│                  │────►│              │
│  (APK)       │     │   VPS Backend    │     │  Firebase    │
│              │     │   (Node.js)      │     │  RTDB        │
├──────────────┤     │                  │     │              │
│  Exam App    │────►│  47.128.235.65   │────►│  all-xl-xxl  │
│  (APK)       │     │  nginx + pm2     │     │              │
│              │     │                  │     │              │
│              │◄───►│  WebSocket /ws   │     │              │
└──────────────┘     └──────────────────┘     └──────────────┘
```

## Fitur

- **4 Role**: Admin, Pengawas, Guru, Siswa
- **Login QR Code**: Kartu QR untuk pengawas/guru/siswa
- **2FA Admin**: TOTP (Google Authenticator) + PIN
- **Screen Pinning**: Kunci layar selama ujian
- **GPS Tracking**: Lokasi siswa real-time
- **Proctoring**: Deteksi kecurangan (screenshot, app switch, emulator, root)
- **WebSocket**: Monitoring real-time sesi ujian aktif
- **Analytics**: Dashboard, skor, statistik sistem
- **Selfie Capture**: Foto siswa selama ujian

## API Endpoints (43)

### Auth
- `POST /api/auth/admin-login` - Login admin
- `POST /api/auth/setup-2fa` - Setup TOTP
- `POST /api/auth/verify-2fa` - Verifikasi 2FA
- `POST /api/auth/verify-qr` - Login QR code

### Users, Exams, Sessions, Proctoring, Analytics
- Lihat dokumentasi lengkap di folder `backend/`

## Setup

### VPS Backend
```bash
cd backend
cp .env.example .env
# Edit .env with your Firebase service account
npm install
npm start
```

### Deploy via Paramiko (Python)
```bash
python3 backend/deploy.py
```

## Teknologi

| Komponen | Teknologi |
|----------|-----------|
| Frontend | HTML5, CSS3, JavaScript ES6 |
| Mobile | Capacitor (Android) |
| Backend | Node.js 20, Express 4 |
| Database | Firebase RTDB |
| WebSocket | ws (native) |
| Security | JWT, TOTP, AES-256-GCM, HMAC-SHA256 |
| VPS | Ubuntu 24.04, nginx, pm2 |
| Deploy | Paramiko (SSH/SFTP) |

## Release

- [v2.0.0](../../releases/tag/v2.0.0) - Initial release with VPS backend

## License

MIT
