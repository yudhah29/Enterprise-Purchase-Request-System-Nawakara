# Submission checklist — Nawakara assessment

Challenge: **Enterprise Purchase Request System**. Batas pengumpulan: **30 Desember 2026, 20.00 WIB**.

Repository submission: https://github.com/yudhah29/Enterprise-Purchase-Request-System-Nawakara.

Instalasi, build, dan 24 tes sudah berhasil dari clone bersih pada komputer ini. Bukti dan batas pemeriksaan ada pada [`VERIFICATION.md`](VERIFICATION.md).

| Persyaratan email                                     | Berkas/bukti                                                                                                             | Status                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| Source code repository                                | `frontend/`, `backend/`, root Maven/npm configuration                                                                    | Repository GitHub sudah ditentukan |
| README dan setup instructions                         | [`README.md`](../README.md)                                                                                              | Siap                               |
| Database schema/migration                             | [`changelog-master.xml`](../backend/src/main/resources/db/changelog-master.xml), SQL migration pada direktori yang sama  | Siap                               |
| API documentation                                     | [`API.md`](API.md)                                                                                                       | Siap                               |
| Screenshot running application                        | [`screenshots/`](screenshots/) — 9 PNG dari aplikasi Angular/Spring Boot                                                 | Siap                               |
| Minimum 3 automated tests                             | [`PurchaseRequestTest.java`](../backend/src/test/java/com/nawakara/procura/PurchaseRequestTest.java) — 24 tes Java/JUnit | Lulus pada pemeriksaan terakhir    |
| Brief architecture overview and technical assumptions | [`ARCHITECTURE.md`](ARCHITECTURE.md) — ringkasan, diagram, asumsi, trade-off dan keterbatasan                            | Siap                               |

## Sebelum mengirim

1. Pastikan branch `main` dan seluruh berkas sudah terlihat pada repository GitHub di atas.
2. Pastikan reviewer dapat membukanya. Jika private, berikan akses sesuai kebijakan/instruksi recruiter; jangan mengirim URL yang hanya dapat dibuka oleh pemilik repository.
3. Balas thread email rekrutmen menggunakan teks dari [`EMAIL_REPLY.txt`](EMAIL_REPLY.txt), lalu kirim sebelum deadline.

Dokumentasi, migration, tes dan screenshot sudah disertakan dalam repository; reviewer tidak perlu menerima berkas terpisah. ZIP source code dapat dijadikan salinan tambahan, tetapi permintaan utama recruiter tetap link repository.

Alamat `http://127.0.0.1:3000` adalah alamat menjalankan aplikasi di komputer masing-masing, bukan URL demo online yang bisa diakses recruiter.

## Persiapan technical discussion

Baca [`WALKTHROUGH.md`](WALKTHROUGH.md), pahami alur controller → service → database, lalu coba menjelaskan role policy, perhitungan total server, optimistic versioning, transaksi/rollback audit, dan batasan SQLite. Pastikan keputusan teknis yang dikumpulkan dapat Anda jelaskan sendiri.
