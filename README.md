# Fokus Harian

To-do list dengan timer Pomodoro, riwayat tugas selesai, dan alarm saat waktu habis. Situs statis tanpa build step; data tersimpan di browser (localStorage) dan tidak dikirim ke server mana pun.

- `index.html` – struktur halaman
- `style.css` – tampilan
- `app.js` – logika timer, tugas, riwayat, dan alarm
- `alarm.mp3` – suara alarm

Keamanan: halaman memakai Content Security Policy (hanya skrip dari situs sendiri, font dari Google Fonts), semua teks pengguna di-escape sebelum ditampilkan, dan data dari localStorage divalidasi saat dimuat.
