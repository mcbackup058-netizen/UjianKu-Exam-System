# UjianKu - Aplikasi Mobile Ujian Online

Aplikasi mobile ujian online dengan multi-role (Admin, Pengawas, Guru, Siswa) berbasis HTML5, Firebase RTDB, Capacitor, dan Kotlin.

## Fitur Utama

### Admin
- Manajemen pengguna (CRUD)
- Kelola ujian & mata pelajaran
- Monitor pelanggaran
- Pengaturan sistem & keamanan
- Log audit aktivitas

### Pengawas
- Monitoring ujian real-time
- Status siswa (online/offline/progress)
- Flag pelanggaran dengan bukti
- Kontrol sesi ujian (mulai/jeda/berhenti)
- Laporan pelanggaran

### Guru
- Bank soal dengan kategori & tingkat kesulitan
- Buat & atur ujian (pilihan ganda, esai, benar-salah)
- Jadwalkan ujian per kelas
- Lihat hasil & analisis ujian

### Siswa
- Dashboard ujian & notifikasi
- Kerjakan ujian (timer, navigasi soal, tandai)
- Riwayat & hasil ujian
- Profil pengguna

## Teknologi

| Komponen | Teknologi |
|----------|-----------|
| Frontend | HTML5 + CSS3 + JavaScript (Vanilla SPA) |
| Backend/Firebase | Firebase Auth + Firebase Realtime Database |
| Native Bridge | Capacitor 5 |
| Android | Kotlin + Android SDK 34 |
| Build System | Gradle 8.x |
| Min Android | API 24 (Android 7.0) |
| Target | API 34 (Android 14) |

## Keamanan

- Firebase Auth (Email/Password + Google Sign-In)
- Firebase RTDB Security Rules (role-based)
- Enkripsi jawaban ujian (AES-256)
- Android Keystore (EncryptedSharedPreferences)
- Anti-cheat: deteksi tab switch, fullscreen mode
- Screenshot blocking saat ujian
- HTTPS-only (Network Security Config)
- ProGuard minification (release build)
- Secure WebView configuration

## Struktur Proyek

```
exam-app/
├── www/                          # Web App (SPA)
│   ├── index.html                # Entry point
│   ├── css/style.css             # Stylesheet
│   └── js/
│       ├── app.js                # Main controller
│       ├── firebase-config.js    # Firebase init
│       ├── auth.js               # Authentication
│       ├── database.js           # RTDB operations
│       ├── router.js             # SPA Router
│       ├── admin.js              # Admin module
│       ├── pengawas.js           # Pengawas module
│       ├── guru.js               # Guru module
│       ├── siswa.js              # Siswa module
│       └── utils.js              # Utilities
├── android/                      # Android Project
│   ├── build.gradle              # Root Gradle
│   ├── app/build.gradle          # App Gradle (release config)
│   ├── app/src/main/
│   │   ├── AndroidManifest.xml
│   │   ├── java/com/examapp/
│   │   │   ├── ExamApplication.kt
│   │   │   ├── MainActivity.kt
│   │   │   ├── security/
│   │   │   │   └── SecureStorageManager.kt
│   │   │   └── service/
│   │   │       └── ExamFirebaseMessagingService.kt
│   │   └── res/
│   │       ├── values/strings.xml
│   │       ├── values/styles.xml
│   │       ├── values/colors.xml
│   │       └── xml/network_security_config.xml
│   └── gradle.properties
├── firebase/
│   ├── database.rules.json       # RTDB security rules
│   └── initial-data.json         # Sample data
├── capacitor.config.json
├── package.json
└── build.sh                      # Build script
```

## Cara Setup

### 1. Prasyarat
- Node.js 18+
- Java JDK 17+
- Android SDK (API 24-34)
- Firebase project (Realtime Database + Authentication)

### 2. Install Dependencies
```bash
cd exam-app
npm install
```

### 3. Konfigurasi Firebase
1. Buat project di [Firebase Console](https://console.firebase.google.com)
2. Aktifkan **Authentication** (Email/Password + Google)
3. Aktifkan **Realtime Database**
4. Tambahkan Android app dengan package name: `com.examapp`
5. Download `google-services.json` ke `android/app/`
6. Update `www/js/firebase-config.js` dengan kredensial Firebase
7. Deploy security rules dari `firebase/database.rules.json`

### 4. Build Android

#### Debug Build
```bash
./build.sh build
```

#### Release Build (signed)
1. Generate keystore:
```bash
keytool -genkey -v -keystore release-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias examapp
```

2. Copy `keystore.properties.example` ke `keystore.properties` dan isi password

3. Build release:
```bash
./build.sh release
```

### 5. Open di Android Studio
```bash
./build.sh open
```

## Firebase RTDB Schema

```
users/{uid}                    - Data pengguna (private)
users_public/{uid}             - Data pengguna (public)
exams/{examId}                 - Data ujian
questions/{questionId}         - Bank soal
exam_questions/{examId}/{qId}  - Soal per ujian
exam_sessions/{examId}/{sid}   - Sesi ujian aktif
student_exams/{uid}/{examId}   - Jawaban siswa
results/{resultId}             - Hasil ujian
violations/{vId}               - Log pelanggaran
activity_logs/{logId}          - Log aktivitas
fcm_tokens/{uid}               - Push notification tokens
settings/                      - Pengaturan sistem
kelas/{kelasId}                - Data kelas
```

## License
MIT
