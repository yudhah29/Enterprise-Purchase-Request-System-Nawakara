# Submission verification

Pemeriksaan pada **30 Desember 2026**, Windows, Node.js 22.13 dan Java 17.0.9.

Source aplikasi pada commit `4acf688` diperiksa melalui **clone Git baru ke direktori sementara**, tanpa menggunakan `node_modules`, database, atau hasil build dari working directory utama. Cache npm/Maven mesin yang sama tetap digunakan; ini bukan pengujian pada komputer/OS lain.

| Perintah pada clone bersih | Hasil                                                                   |
| -------------------------- | ----------------------------------------------------------------------- |
| `npm ci`                   | Berhasil; 0 kerentanan pada audit npm saat instalasi                    |
| `npm run install:frontend` | Berhasil; 0 kerentanan pada audit npm saat instalasi                    |
| `npm run build`            | Angular production build dan executable Spring Boot JAR berhasil dibuat |
| `npm test`                 | 24 tes Java/JUnit lulus; 0 failures, 0 errors, 0 skipped                |

Ringkasan Surefire:

```text
Tests run: 24, Failures: 0, Errors: 0, Skipped: 0
CLEAN_CHECKOUT_VERIFICATION_PASSED
```

Pengujian browser pada implementasi yang sama sebelumnya juga lulus melalui `npm run screenshot`. Script tersebut menjalankan aplikasi Angular/Spring Boot dengan database sementara dan menghasilkan sembilan screenshot. Mode development Angular port 4200, proxy API, dan login ke backend Spring Boot juga telah diperiksa.

Repository mencakup konfigurasi GitHub Actions. Status workflow remote dapat diperiksa pada [tab Actions](https://github.com/yudhah29/Enterprise-Purchase-Request-System-Nawakara/actions); hasil lokal di atas tidak menyatakan bahwa CI remote sudah lulus. Pengujian ini memeriksa fungsi dan setup lokal, bukan kapasitas beban atau semua kombinasi browser/OS.

Pembaruan persiapan submission menambahkan dokumen/URL repository serta memperbaiki sinkronisasi dan diagnostik browser checks untuk CI; source aplikasi yang diuji pada clone bersih tetap mengacu pada commit di atas.
