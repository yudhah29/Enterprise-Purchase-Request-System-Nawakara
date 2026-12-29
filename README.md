# Procura — Enterprise Purchase Request

Aplikasi pengajuan pembelian untuk coding assessment Nawakara. Karyawan membuat dan mengajukan request; manajer meninjau lalu menyetujui atau menolak. Aturan bisnis, perhitungan nominal, otorisasi, dan audit trail diterapkan di server.

![Dashboard aplikasi](docs/screenshots/02-dashboard.png)

## Menjalankan dari komputer baru

Prasyarat: **Node.js 22.13+** dengan dukungan `node:sqlite` dan npm. Project tidak memerlukan Java, Docker, database server, atau environment secret untuk demo lokal. Dependensi hanya Express dan Helmet; SQLite menggunakan modul bawaan Node.

```sh
git clone <URL-REPOSITORY-ANDA>
cd nawakara-purchase-request
npm ci
npm run seed
npm start
```

Buka **http://127.0.0.1:3000**. Di Windows PowerShell, gunakan `npm.cmd` jika eksekusi `npm.ps1` diblokir oleh execution policy. Contoh: `npm.cmd ci` dan `npm.cmd start`.

Migration berjalan otomatis saat aplikasi atau seed dimulai. Database lokal dibuat di `data/purchase-request.sqlite` dan tidak masuk Git. Seed dapat diulang tanpa menambahkan ulang data contoh; seed tidak dijalankan otomatis oleh server dan ditolak pada `NODE_ENV=production`. Nama dan email pada demo adalah data fiktif, bukan akun karyawan sebenarnya.

| Peran         | Email demo          | Password demo  |
| ------------- | ------------------- | -------------- |
| Karyawan      | `yudha@example.com` | `Employee123!` |
| Karyawan lain | `sari@example.com`  | `Employee123!` |
| Manajer       | `ratna@example.com` | `Manager123!`  |
| Manajer kedua | `damar@example.com` | `Manager123!`  |

Password di atas adalah kredensial fixture untuk demo lokal. Password disimpan sebagai hash scrypt dengan salt acak di database.

## Mencoba workflow

1. Masuk sebagai Yudha. Dashboard menampilkan pengajuan miliknya dalam beberapa status.
2. Klik **Buat pengajuan**, isi keperluan, tanggal, dan barang, lalu **Simpan draft**.
3. Gunakan **Edit draft** jika perlu. Klik **Ajukan untuk persetujuan**.
4. Keluar dan masuk sebagai Ratna. Buka **Perlu persetujuan**, lalu detail request tadi.
5. Setujui atau tolak. Penolakan wajib memiliki alasan. Riwayat langsung mencatat pelaku, waktu WIB, tindakan, dan komentar.
6. Pengajuan final tidak dapat diedit atau diputuskan kembali. Untuk kebutuhan baru setelah penolakan, buat request baru.

## Fitur dan aturan bisnis

- Buat, lihat daftar/detail, edit draft, submit, approve, reject, dan lihat audit trail.
- Kolom **Aksi** menyediakan Detail serta Setujui/Tolak untuk manajer pada request Submitted milik orang lain. Keputusan juga tersedia di halaman detail.
- Modal konfirmasi wajib sebelum simpan draft, submit, approve/reject, logout, hapus barang, dan membuang perubahan form. Modal keputusan menampilkan ringkasan pengajuan; penolakan wajib beralasan. Batal/Escape tidak mengubah data, dan tombol dikunci selama proses berlangsung.
- Satu pengajuan memiliki nomor unik, pemohon dari session, tanggal request, keperluan, status, versi, item, dan total.
- Draft boleh kosong; submit memerlukan minimal satu barang. Maksimal 100 barang per request.
- Jumlah adalah bilangan bulat positif; harga boleh **Rp0**, sesuai simulator assessment. Seluruh nilai uang menggunakan **rupiah penuh**, tanpa pecahan. Total maksimal Rp1 triliun.
- Tambah barang langsung fokus ke nama barang baru (jumlah awal 1, harga awal Rp0). Enter berpindah dari nama ke jumlah, harga, lalu tombol tambah; field tidak valid tetap mendapat fokus. Validasi tampil di dekat field, subtotal invalid ditandai `—`, dan total diperbarui tanpa mengganggu input. Setelah hapus barang, fokus kembali ke baris terdekat atau tombol tambah jika kosong.
- Subtotal dan grand total dihitung di server. Database juga menghasilkan subtotal dari quantity × unit price.
- Karyawan hanya melihat request miliknya. Manajer dapat melihat seluruh request, tetapi hanya pemilik yang bisa edit/submit draft.
- Manajer hanya bisa menyetujui/menolak request **Submitted milik orang lain**, termasuk ketika manajer sendiri menjadi pemohon.
- Setiap perubahan wajib menyertakan versi terbaru. Konflik versi, transisi salah, dan keputusan ganda menghasilkan HTTP 409.
- Status, item, total, dan audit ditulis dalam transaksi. Gagal menulis history membatalkan perubahan. Audit tidak bisa diubah/dihapus melalui API atau perintah SQL biasa karena trigger database.
- Password hash scrypt, session cookie HttpOnly/SameSite, masa berlaku 8 jam, CSRF token, pemeriksaan Origin, login rate limit, query terparameterisasi, dan security headers.

## Tes dan verifikasi

```sh
npm test
npm run check
```

**18 automated tests** menggunakan server HTTP asli, session asli, dan SQLite terisolasi. Mencakup happy path, otorisasi, validasi angka/tanggal, manipulasi total, draft kosong, editing, status final, stale version, dua keputusan bersamaan, rollback status dan item ketika audit gagal, CSRF, session expiry/logout, rate limiting, audit immutable, harga nol, serta migration/persistensi termasuk upgrade yang mempertahankan data lama.

Untuk mengulang pemeriksaan browser dan menghasilkan screenshot:

```sh
npx playwright install chromium
npm run screenshot
```

Script menjalankan server sendiri pada port acak dengan database in-memory. Pemeriksaan browser mencakup login, membuat/edit draft, fokus input/keyboard Enter, validasi langsung dan fokus ke error, total saat mengetik, submit, approval dari tabel dan keputusan dari detail, pembatalan konfirmasi tanpa mutation, alasan penolakan kosong, kondisi API gagal/sedang memproses, logout, penghapusan barang, pembuangan perubahan, persistensi setelah reload, pencarian, filter, serta layout mobile. Data kerja lokal tidak diubah. Sembilan screenshot ada di [docs/screenshots](docs/screenshots).

Node 22 dapat menampilkan peringatan bahwa `node:sqlite` masih eksperimental; peringatan tersebut tidak menghalangi aplikasi atau tes. File lock npm disertakan agar instalasi dapat direproduksi. GitHub Actions menjalankan tes dan syntax check pada Node 22 dan 24.

## Struktur dan dokumentasi

```text
public/                 HTML, CSS, browser JavaScript tanpa build step
src/app.js              HTTP routes, middleware, session/CSRF enforcement
src/service.js          Aturan bisnis, validasi, transaksi workflow
src/auth.js             Password dan session helpers
src/database.js         SQLite connection, transaction helper, migration runner
src/server.js           Entry point dan graceful shutdown
migrations/             Skema SQL berversi dan constraint database
scripts/seed.js         Data demo yang bisa diulang
scripts/screenshot.js   Browser smoke checks dan screenshot
test/api.test.js        Automated HTTP + database integration tests
docs/                   API, arsitektur, panduan diskusi, screenshot
```

- [Dokumentasi API dan contoh request](docs/API.md)
- [Arsitektur, model data, asumsi, dan keterbatasan](docs/ARCHITECTURE.md)
- [Panduan memahami implementasi untuk technical walkthrough](docs/WALKTHROUGH.md)
- [Spesifikasi assessment](https://recruitment.nawakara.com/purchase-request-assessment-standalone.html)

## Konfigurasi

| Variabel        | Default                          | Keterangan                                                    |
| --------------- | -------------------------------- | ------------------------------------------------------------- |
| `PORT`          | `3000`                           | Port HTTP                                                     |
| `HOST`          | `127.0.0.1`                      | Bind lokal; gunakan `0.0.0.0` jika diperlukan dalam container |
| `DATABASE_PATH` | `./data/purchase-request.sqlite` | Lokasi database relatif ke working directory                  |
| `NODE_ENV`      | tidak diisi                      | `production` mengaktifkan cookie Secure dan melarang seed     |

Opsional: salin `.env.example` menjadi `.env`, lalu jalankan `node --env-file=.env src/server.js`. `npm start` menggunakan environment proses, tidak otomatis membaca `.env`. Seed dengan konfigurasi file: `node --env-file=.env scripts/seed.js`.

Demo ini ditujukan untuk penilaian lokal. Sebelum deployment, provision akun sungguhan melalui mekanisme admin/identity provider, gunakan HTTPS, dan baca batasan deployment pada dokumen arsitektur.

## Checklist submission

- [x] Source code dengan Git repository lokal.
- [x] README dan instruksi setup.
- [x] Database migration.
- [x] Dokumentasi API.
- [x] Screenshot aplikasi berjalan.
- [x] Minimal 3 automated tests (tersedia 18).
- [x] Arsitektur, asumsi, keterbatasan, dan trade-off.
- [ ] Push ke repository GitHub/GitLab yang bisa dibuka reviewer.
- [ ] Balas email rekrutmen dengan URL repository sebelum **30 Desember 2026, 20.00 WIB**.
