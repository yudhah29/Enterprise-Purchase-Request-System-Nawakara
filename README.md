# Procura — Enterprise Purchase Request

Aplikasi assessment Nawakara menggunakan **Angular 21 + Spring Boot 3.5 + Java 17 + SQLite**. Karyawan membuat dan mengajukan permintaan pembelian; manajer menyetujui/menolak, dengan validasi server dan audit trail transaksional.

Repository: [Enterprise Purchase Request System — Nawakara](https://github.com/yudhah29/Enterprise-Purchase-Request-System-Nawakara).

![Dashboard](docs/screenshots/02-dashboard.png)

## Setup dari komputer baru

Prasyarat: **Java/JDK 17+**, **Maven 3.6.3+**, **Node.js 22.13+**, dan npm. Tidak memerlukan database server atau Docker.

```sh
git clone https://github.com/yudhah29/Enterprise-Purchase-Request-System-Nawakara.git nawakara-purchase-request
cd nawakara-purchase-request
npm ci
npm run install:frontend
npm run build
npm start
```

Buka **http://127.0.0.1:3000**. Angular production build disertakan dalam executable Spring Boot JAR; hanya satu server Java yang berjalan. Node dipakai untuk build frontend dan tooling pengujian, bukan backend aplikasi.

Di PowerShell, gunakan `npm.cmd` jika execution policy memblokir `npm.ps1`. Script npm mencari JDK dari `JAVA_HOME`, instalasi `Program Files/Java/jdk-17`, atau `Documents/jdk-17` di Windows tanpa mengubah Java global. Di Linux/macOS, atur `JAVA_HOME` atau pastikan `java -version` menunjukkan Java 17+. Maven harus tersedia pada PATH.

Database dibuat otomatis di **`data/purchase-request.sqlite`**. Liquibase menjalankan migration saat startup. Profil default **demo** menyediakan akun dan data contoh jika database belum berisi pengajuan. Menjalankan ulang aplikasi tidak menggandakan fixture atau mereset data.

| Nama          | Email demo          | Password demo  | Peran    |
| ------------- | ------------------- | -------------- | -------- |
| Yudha Anggoro | `yudha@example.com` | `Employee123!` | Karyawan |
| Sari Wijaya   | `sari@example.com`  | `Employee123!` | Karyawan |
| Ratna Putri   | `ratna@example.com` | `Manager123!`  | Manajer  |
| Damar Suryo   | `damar@example.com` | `Manager123!`  | Manajer  |

Data tersebut adalah fixture fiktif untuk demo. Database dan kredensial session tidak masuk Git. Password baru disimpan menggunakan BCrypt; hash scrypt dari versi Node sebelumnya tetap dapat diverifikasi agar akun lama tetap bisa masuk.

## Development di dua terminal

Terminal pertama, backend Spring Boot pada port 3000:

```sh
npm run backend
```

Terminal kedua, Angular dev server pada port 4200:

```sh
npm run dev
```

Buka `http://127.0.0.1:4200`. Angular proxy meneruskan `/api` ke backend. Hentikan server JAR yang memakai port 3000 sebelum menjalankan backend development. Saat menjalankan main class melalui IDE, gunakan working directory root repository agar lokasi database konsisten. Script npm sudah memasang `DATABASE_PATH` absolut untuk kedua mode.

## Workflow dan fitur

1. Login sebagai Yudha, buat pengajuan, tambahkan barang, lalu simpan draft.
2. Edit jika perlu, kemudian ajukan untuk persetujuan.
3. Logout melalui modal konfirmasi, lalu login sebagai Ratna atau Damar.
4. Buka antrean persetujuan. Gunakan tombol **Setujui/Tolak** pada kolom Aksi atau halaman detail.
5. Periksa ringkasan di modal; penolakan wajib memiliki alasan. Riwayat mencatat pelaku, waktu, tindakan, dan komentar.

Aturan utama:

- Status **Draft → Submitted → Approved/Rejected**; status akhir tidak dapat diubah atau diajukan ulang.
- Karyawan hanya melihat pengajuannya sendiri. Manajer melihat semua, tetapi tidak dapat memutuskan pengajuannya sendiri.
- Edit/submit hanya oleh pemilik draft. Draft boleh kosong, submit membutuhkan minimal satu barang.
- Jumlah merupakan bilangan bulat positif; harga rupiah penuh boleh nol. Maksimal 100 barang dan total Rp1 triliun.
- Total selalu dihitung server. Total/identitas/status yang disisipkan client tidak dipercaya.
- Setiap perubahan membawa versi terbaru; stale version menghasilkan HTTP 409.
- Perubahan status, item dan audit dilakukan dalam transaksi database. Gagal menulis history membatalkan perubahan.
- Reactive Forms menjaga validasi langsung dan preview total. Tambah barang langsung fokus ke nama; Enter berpindah antarfield; setelah hapus, fokus kembali ke baris terdekat/tombol tambah.
- Modal konfirmasi melindungi simpan, submit, approve/reject, logout, hapus barang, serta pembuangan perubahan. Batal tidak mengubah data dan tombol dikunci selama pemrosesan.

## Pengujian

```sh
npm test
```

**24 tes Java/JUnit** menggunakan Spring Boot, Spring Security, MockMvc, dan SQLite asli pada file sementara. Mencakup E1–E6, validasi, hak akses, status final, dua manajer bersamaan, rollback status/item, CSRF/Origin, logout/expiry, rate limiting, audit immutable, migration, dan kompatibilitas hash password lama.

Untuk pengujian browser dan screenshot aplikasi Angular yang dilayani Spring Boot:

```sh
npx playwright install chromium
npm run build
npm run screenshot
```

Script menjalankan JAR pada port 3107 dan database sementara, lalu menguji login, form, fokus/Enter, live validation, konfirmasi/batal, keputusan tabel/detail, kegagalan API, status sesudah reload, pencarian/filter, serta mobile. Data kerja lokal tidak diubah. Sembilan screenshot tersedia di `docs/screenshots/`. Node dapat menampilkan peringatan eksperimental SQLite pada script inspeksi tes; runtime aplikasi menggunakan JDBC Java.

## Struktur repository

```text
frontend/
  src/app/                  Komponen Angular, Reactive Forms, API/confirmation services
  src/styles.css            Tampilan dan responsive layout
  proxy.conf.json           Proxy development ke Spring Boot
backend/
  src/main/java/.../
    api/                    REST controller, DTO validation, consistent errors
    auth/                   Actor, login/session, BCrypt + legacy compatibility
    config/                 Security, SQLite, demo seed, JSON configuration
    request/                Service aturan bisnis + @Transactional
  src/main/resources/db/    Liquibase changelog dan SQL migrations
  src/test/java/            JUnit integration tests
scripts/                    Build/run helpers dan Playwright checks
docs/                       API, arsitektur, walkthrough, screenshot
data/                       Database lokal dan backup (diabaikan Git)
```

- [Dokumentasi API](docs/API.md)
- [Arsitektur, diagram, asumsi dan keterbatasan](docs/ARCHITECTURE.md)
- [Panduan technical walkthrough](docs/WALKTHROUGH.md)
- [Checklist submission](docs/SUBMISSION.md) dan [teks balasan email](docs/EMAIL_REPLY.txt).

## Konfigurasi dan deployment

| Konfigurasi     | Default                          | Fungsi                     |
| --------------- | -------------------------------- | -------------------------- |
| `PORT`          | `3000`                           | Port Spring Boot           |
| `HOST`          | `127.0.0.1`                      | Bind lokal                 |
| `DATABASE_PATH` | `./data/purchase-request.sqlite` | Lokasi file database       |
| `SEED_DEMO`     | `true` pada profil demo          | Mengaktifkan fixture lokal |
| `SECURE_COOKIE` | `false` untuk demo HTTP          | Cookie Secure saat HTTPS   |

Profil `production` menonaktifkan demo seeder dan mengaktifkan Secure cookie:

```sh
java -jar backend/target/purchase-request.jar --spring.profiles.active=production
```

Production membutuhkan HTTPS, database terpisah dari fixture demo, provisioning akun sungguhan, volume persisten, backup dan pengaturan `ALLOWED_ORIGINS`. Aplikasi assessment belum menyediakan halaman administrasi akun. File `.env.example` hanya contoh; Java membaca environment proses atau argumen Spring Boot, tidak otomatis membaca `.env`.

## Migrasi dari versi sebelumnya

Versi Node disimpan pada tag Git lokal `before-angular-spring-migration`. Runtime aktif kini Angular + Spring Boot. File SQLite lama tetap dipakai: Liquibase mengenali tabel yang sudah ada, menerapkan perubahan secara transaksional, dan mempertahankan request, barang, riwayat, pengguna serta hash password. Tabel `schema_migrations` lama dapat tetap ada sebagai catatan historis; migration baru dicatat di `DATABASECHANGELOG` dan `DATABASECHANGELOGLOCK`.

## Checklist submission

- [x] Source code dengan Git repository lokal.
- [x] README dan instruksi setup.
- [x] Schema/migration melalui Liquibase.
- [x] Dokumentasi API.
- [x] Screenshot aplikasi berjalan.
- [x] Minimal 3 automated tests; tersedia 24 tes Java dan browser smoke checks.
- [x] Architecture overview, asumsi, keterbatasan dan rencana pengembangan.
- [x] Repository submission: https://github.com/yudhah29/Enterprise-Purchase-Request-System-Nawakara.
- [ ] Balas email rekrutmen sebelum **30 Desember 2026, 20.00 WIB**.
