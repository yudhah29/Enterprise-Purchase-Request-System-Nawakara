# Panduan technical walkthrough — Angular + Spring Boot

## Urutan membaca kode

1. `frontend/src/main.ts`: bootstrap Angular, HttpClient dan change detection.
2. `frontend/src/app/app.component.ts`: mengatur login, daftar/detail, notifikasi dan keputusan.
3. `frontend/src/app/editor.component.ts`: Reactive Forms/FormArray, validasi, uang dan fokus input.
4. `frontend/src/app/api.service.ts`: kontrak JSON, current user dan CSRF header.
5. `backend/.../api/ApiController.java`: endpoint, DTO validation, status HTTP dan cookie.
6. `backend/.../config/SecurityConfig.java` dan `auth/AuthService.java`: session, CSRF, Origin, peran dan password.
7. `backend/.../request/RequestService.java`: aturan bisnis dan `@Transactional`.
8. `backend/src/main/resources/db/`: Liquibase dan SQL constraint.
9. `backend/src/test/java/.../PurchaseRequestTest.java`: bukti aturan bisnis dan failure paths.

## Penjelasan keputusan teknis

**Mengapa Angular?** Sesuai pengalaman utama kandidat. Komponen memisahkan halaman, HttpClient mengakses API, dan Reactive Forms/FormArray cocok untuk form barang dinamis. Binding template menghindari penyusunan HTML dari string data pengguna.

**Mengapa Spring Boot?** REST controller, Bean Validation, Spring Security dan transaction management memberi struktur yang familiar dan mudah dijelaskan. Aturan bisnis tetap dipusatkan di service, bukan disebar di controller/frontend.

**Mengapa SQLite dan JdbcTemplate?** Reviewer tidak perlu memasang server database. Database lama bisa dipakai langsung. SQL eksplisit memudahkan menunjukkan conditional update, constraint dan audit. Tidak menggunakan JPA karena dukungan dialek SQLite dan kebutuhan mempertahankan skema akan menambah kerumitan untuk assessment ini.

**Bagaimana dua manajer bersamaan?** `@Transactional` memakai SQLite IMMEDIATE. Transaksi pertama mengunci writer sebelum memeriksa versi/status, kemudian menaikkan versi. Transaksi kedua melihat versi berbeda dan mendapat 409. Tes memakai dua thread HTTP dengan koneksi terpisah.

**Bagaimana bila audit gagal?** Exception insert history keluar dari service dan Spring me-rollback seluruh transaksi. Tes menggunakan trigger yang sengaja menggagalkan history, lalu memeriksa status, versi dan barang tidak berubah.

**Mengapa cookie dan CSRF, bukan JWT?** Session disimpan pada SQLite sehingga mudah dicabut saat logout dan kompatibel dengan database sebelumnya. HttpOnly melindungi akses cookie dari JavaScript. CSRF token dan pemeriksaan Origin melindungi perubahan data dari browser.

**Kenapa Spring Security STATELESS tetapi ada session?** STATELESS menonaktifkan `HttpSession` milik servlet. Identitas request tetap dimuat dari tabel session aplikasi melalui filter. Jadi ini opaque database session, bukan JWT dan bukan JSESSIONID.

**Mengapa harga nol diizinkan?** Simulator assessment membolehkan harga ≥ 0. Yang dilarang adalah submit tanpa barang. Nilai disimpan dalam rupiah penuh tanpa pecahan, dengan batas total agar aritmetika tetap aman.

**Bagaimana data/password lama dipertahankan?** Liquibase mengenali skema lama dan tidak membuat ulang tabel yang sudah ada. Password baru memakai BCrypt, sedangkan verifier tetap mendukung hash scrypt versi Node. Kredensial lama tidak perlu direset.

## Demo singkat

1. Login karyawan dan buat draft; tunjukkan autofocus, Enter, validasi dan total.
2. Batalkan salah satu modal untuk membuktikan tidak ada perubahan data.
3. Submit, lalu login sebagai manajer. Putuskan dari kolom Aksi atau detail.
4. Tunjukkan alasan penolakan wajib, status final dan audit trail.
5. Jalankan `npm test`; jelaskan tes E1–E6, concurrency, rollback dan keamanan.

Gunakan profil browser terpisah/incognito jika ingin membandingkan dua akun sekaligus; tab pada profil yang sama berbagi cookie. Asumsi dan keterbatasan lengkap ada di `ARCHITECTURE.md`.
