# Panduan technical walkthrough

Gunakan dokumen ini untuk memahami dan memeriksa implementasi sebelum dikumpulkan. Coba jalankan setiap alur, baca file yang disebutkan, dan sesuaikan keputusan teknis yang ingin Anda pertahankan saat diskusi.

## Mulai membaca dari mana?

1. `src/server.js`: membuka database dan menjalankan server.
2. `src/database.js` dan folder `migrations/`: migration, tabel, constraint, transaksi. Migration kedua mengizinkan harga Rp0 sesuai contoh assessment tanpa menghapus data lama.
3. `src/service.js`: aturan inti. Baca `validateDraft`, `create`, `update`, lalu `transition`.
4. `src/app.js` dan `src/auth.js`: login, cookie, session, CSRF, HTTP status dan pemanggilan service.
5. `public/app.js`: bagaimana form memanggil API dan membawa versi terbaru.
6. `test/api.test.js`: contoh konkret aturan yang diterima/ditolak server.

## Pertanyaan yang mungkin muncul

**Kenapa SQLite?** Database relasional dengan transaksi, foreign key dan constraint, tetapi reviewer tidak perlu memasang server database. Kekurangannya satu writer dan operasi sinkron; untuk skala besar pilih PostgreSQL.

**Kenapa tidak memakai JWT?** Session server-side memudahkan expiry dan revocation saat logout. Browser hanya memegang token acak HttpOnly. JWT tidak dibutuhkan untuk aplikasi satu origin ini.

**Kenapa ada CSRF token padahal cookie SameSite sudah Strict?** Ini lapisan pemeriksaan tambahan untuk perubahan data. Browser mengirim cookie otomatis, sedangkan aplikasi harus mengambil dan mengirim CSRF token secara eksplisit. Pemeriksaan Origin juga dilakukan untuk mutation dari browser.

**Kenapa role tidak dikirim lewat frontend?** Frontend bisa dimanipulasi. Identitas dan role berasal dari tabel session/users setiap request. Menyembunyikan tombol hanya membantu pengalaman pengguna; server tetap menolak aksi terlarang.

**Bagaimana dua manajer yang approve bersamaan?** Keduanya membawa versi yang sama. Transaksi pertama mengunci writer, memvalidasi status/versi, lalu mengubah versi. Transaksi berikutnya melihat versi sudah berubah dan mendapat 409. Audit dicatat hanya untuk keputusan yang menang.

**Bagaimana jika status berhasil berubah tetapi audit gagal?** Keduanya berada dalam transaksi yang sama. Gagal audit menyebabkan rollback status dan versi. Tes membuktikannya menggunakan trigger yang sengaja menggagalkan insert history.

**Kenapa total tidak dipercaya dari browser?** Nilai request bisa diubah melalui DevTools atau HTTP client. Server memvalidasi quantity/price dan menghitung ulang; field total dari client diabaikan. Subtotal database adalah generated column.

**Kenapa uang memakai integer?** Cakupannya rupiah penuh, sehingga integer menghindari pembulatan floating point. Batas total mencegah overflow dan hilangnya presisi JavaScript. Jika perlu pecahan/currency lain, aturan representasi dan rounding harus dibuat eksplisit.

**Bisa edit setelah submit atau approve request sendiri?** Tidak. Edit/submit hanya pemilik draft. Approve/reject hanya manajer untuk request Submitted milik orang lain. Rejected/Approved final.

**Apa yang belum dikerjakan?** Single-stage approval, maksimum 200 request di list, tidak ada attachment/user management, tidak ada pagination server atau idempotency key untuk create. Batasan dan rencana pengembangan ada pada `ARCHITECTURE.md`.

## Latihan demo singkat

1. Tunjukkan create/edit draft dan total yang berubah.
2. Submit sebagai karyawan, lalu tunjukkan bahwa edit tidak tersedia.
3. Login manajer, tolak tanpa alasan untuk melihat validasi; isi alasan untuk menyimpan keputusan.
4. Lihat riwayat dan status final.
5. Jalankan `npm test`, lalu jelaskan tes concurrency dan rollback.

Jika memakai dua tab dengan session berbeda, gunakan dua browser profile atau incognito. Tab dalam profil yang sama berbagi cookie, sehingga logout/login di satu tab mengubah session tab lain juga.
