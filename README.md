# Fokus Harian

To-do list dengan timer Pomodoro, riwayat tugas selesai, alarm saat waktu habis, dan login Google/Apple untuk menyimpan data di akun. Situs statis tanpa build step.

Live: https://iqbalfatria.github.io/Pomodoro-fokus/

## File

| File | Isi |
|---|---|
| `index.html`, `style.css`, `app.js` | Aplikasi: timer, tugas, riwayat, alarm |
| `login.html`, `login.js` | Halaman login Google dan Apple |
| `sync.js` | Sinkronisasi data ke akun (Firestore) |
| `auth.js` | Memuat Firebase bila sudah dikonfigurasi |
| `firebase-config.js` | Konfigurasi Firebase (diisi pemilik situs) |
| `firestore.rules` | Aturan keamanan database |
| `alarm.mp3` | Suara alarm |

Tanpa konfigurasi Firebase, aplikasi tetap jalan dan menyimpan data di browser (localStorage).

## Mengaktifkan login

1. Buat project di https://console.firebase.google.com (paket gratis Spark cukup).
2. **Project settings › General › Your apps** → tambah aplikasi **Web**, salin objek `firebaseConfig` ke `firebase-config.js`.
3. **Authentication › Sign-in method** → aktifkan **Google**.
4. **Authentication › Settings › Authorized domains** → tambahkan `iqbalfatria.github.io`.
5. **Firestore Database** → *Create database* (production mode), lalu di tab **Rules** tempel isi `firestore.rules` dan *Publish*.
6. Login Apple (opsional, perlu akun Apple Developer berbayar). Tombolnya disembunyikan; setelah langkah di bawah selesai, hapus atribut `hidden` pada `#btnApple` di `login.html`:
   - Di https://developer.apple.com buat **App ID** dengan *Sign in with Apple*, lalu **Services ID** (misalnya `com.contoh.fokus`).
   - Di Services ID, daftarkan domain `<project-id>.firebaseapp.com` dan return URL `https://<project-id>.firebaseapp.com/__/auth/handler`.
   - Buat **Key** dengan *Sign in with Apple*, unduh file `.p8`.
   - Di Firebase **Authentication › Sign-in method › Apple**, isi Services ID, Team ID, Key ID, dan isi file `.p8`.
7. Commit dan push; GitHub Pages akan deploy ulang otomatis.

## Keamanan

- Content Security Policy: skrip hanya dari situs sendiri dan SDK Firebase (gstatic.com).
- Teks pengguna di-escape sebelum ditampilkan; data dari localStorage dan akun divalidasi saat dimuat.
- `firestore.rules` membatasi setiap pengguna hanya ke dokumennya sendiri (`users/{uid}`) dan membatasi ukuran data.
- Konfigurasi web Firebase bukan rahasia; yang melindungi data adalah aturan Firestore di atas.

## Deploy

Setiap kali mengubah file JS atau CSS, naikkan angka `?v=` pada tag `<script>` dan `<link rel="stylesheet">` di `index.html` dan `login.html`, supaya browser tidak memakai versi lama dari cache (GitHub Pages menyimpan cache 10 menit).
