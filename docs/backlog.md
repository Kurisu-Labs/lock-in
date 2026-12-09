# Lock-In — Backlog Tahap A

Status kerja terkini ada di [GitHub Issues](https://github.com/Kurisu-Labs/lock-in/issues). Dokumen ini menyimpan pemetaan pekerjaan awal dan kriteria penerimaannya.

Pekerjaan v1.2 tercatat di [rencana per batch](lock-in-plan-v1.2.md) dan [bukti uji internal Devnet](lock-in-v1.2-batch5-devnet-evidence.md). Pilot A6 ditunda.

Status mengikuti alur **Backlog → Ready → In progress → Review → Done**. Gunakan branch pendek per issue. Rakha (A) menangani protocol dan settlement. Arya (B) menangani app dan pilot. Keduanya menyetujui perubahan kontrak HTTP dan IDL.

| ID | Issue | Pemilik | Dependensi |
| --- | --- | --- | --- |
| [A0](#a0--bootstrap-repo-kontrak-dan-tracker) | [#1](https://github.com/Kurisu-Labs/lock-in/issues/1) | Rakha + Arya | — |
| [A1](#a1--registry-permit-lock-dan-settlement-lulus) | [#2](https://github.com/Kurisu-Labs/lock-in/issues/2) | Rakha (A) | A0 |
| [A2](#a2--gagal-mundur-banding-timeout-dan-recovery) | [#3](https://github.com/Kurisu-Labs/lock-in/issues/3) | Rakha (A) | A1 |
| [A3](#a3--course-rules-dan-dashboard-mock) | [#4](https://github.com/Kurisu-Labs/lock-in/issues/4) | Arya (B) | A0 |
| [A4](#a4--sesi-submission-dan-integrasi-idl) | [#5](https://github.com/Kurisu-Labs/lock-in/issues/5) | Arya (B) | A0, A3, IDL A1/A2 untuk transaksi |
| [A5](#a5--integrasi-devnet-dan-dry-run) | [#6](https://github.com/Kurisu-Labs/lock-in/issues/6) | Rakha + Arya | A1–A4 |
| [A6](#a6--pilot-manual-dan-evaluasi) | [#7](https://github.com/Kurisu-Labs/lock-in/issues/7) | Arya (B), dibantu Rakha (A) | Persiapan dari A0, cohort devnet setelah A5 |

## A0 — Bootstrap repo, kontrak, dan tracker

**Pemilik:** Rakha + Arya · **Dependensi:** —

**Hasil:** Peserta A dan B punya titik mulai lokal yang sama dengan OpenAPI dan fixture tervalidasi.

- [x] Siapkan monorepo, scaffold Anchor dan Next.js, panduan build, serta contoh konfigurasi tanpa secret.
- [x] Adopsi OpenAPI, hasilkan tipe HTTP, dan validasi fixture HTTP serta ekspektasi settlement. Catat rencana handoff IDL.
- [x] Tetapkan validator lokal untuk pengujian program, Solana Devnet untuk integrasi, dan Phantom desktop sebagai wallet referensi.
- [x] Publikasikan baseline di `main` dan buat GitHub Issues A0–A6. Catat A/B, serta label Ready awal untuk A1 dan A3. Akses GitHub Projects belum terverifikasi karena token CLI tidak punya scope `read:project`.

**PR/demo:** [Cek lokal dan demo mock](../README.md#local-web-and-contract-checks).

## A1 — Registry, permit, lock, dan settlement lulus

**Pemilik:** Rakha (A) · **Dependensi:** A0

**Hasil:** Learner berizin mengunci pokok token tes dan menerima refund penuh saat lulus.

- [ ] Tetapkan policy yang dibekukan untuk commitment aktif, enrollment permit, commitment dan vault deterministik, cap, serta mint tes berdesimal 6 yang disetujui untuk lingkungan uji.
- [ ] Lock dan pembuatan commitment atomik. Tolak mint salah, wallet tanpa permit, dan enrollment dobel.
- [ ] Verifier yang berwenang dapat mencatat `PASS`. Settlement mengembalikan 20 token tes sesuai fixture dan pengulangan tidak memindahkan saldo.
- [ ] Bagikan IDL dan tipe hasil build, cara seed cohort dan wallet lokal, fixture akun/transaksi, serta rekonsiliasi saldo lulus. Catat alamat publik devnet setelah disetujui dan tersedia.

**PR/demo:** Belum tersedia. [Fixture settlement](../contracts/fixtures/settlement.json).

## A2 — Gagal, mundur, banding, timeout, dan recovery

**Pemilik:** Rakha (A) · **Dependensi:** A1

**Hasil:** Semua jalur final untuk cohort uji dapat dijalankan lewat program dengan tujuan transfer tetap.

- [ ] Jalankan gagal sementara, final gagal setelah window, mundur dengan atau tanpa bukti lulus, banding dengan reviewer berbeda, kedua timeout, serta pembatalan insiden dan pause enrollment.
- [ ] Uji tindakan persis di batas waktu, wallet atau reviewer salah, serta hasil yang dibatalkan setelah timeout dengan refund penuh.
- [ ] Cocokkan refund/slash integer dengan fixture. Uji konservasi saldo, percobaan ulang, ketahanan saat relayer offline, serta klaim manual saat enrollment dipause dan akun token tujuan perlu dibuat ulang.
- [ ] Bagikan IDL dan fixture tambahan untuk integrasi B.

**PR/demo:** Belum tersedia. [State dan otorisasi program](development-handoff.md#4-sumber-kebenaran-dan-kontrak-program).

## A3 — Course, rules, dan dashboard mock

**Pemilik:** Arya (B) · **Dependensi:** A0, paralel dengan A1

**Hasil:** Demo lokal English-first untuk satu course, rubrik, layar rules, dan progres.

- [ ] Beri versi pada course, practice quiz atau contoh soal, dan rubrik. Tampilkan nominal test USDC, deadline lokal, retake dan hasil dana sebelum lock.
- [ ] Pakai tipe HTTP dan fixture yang sama untuk simulasi connect, lock, aktif, lulus, gagal, dan banding. Tangani commitment `null` dan sumber chain yang gagal sebagai keadaan berbeda.
- [ ] Review tujuan slash bersama A. Kontrak `GET /v1/course` saat ini belum menyediakannya. Untuk rules berbasis policy devnet, sepakati sumber data dan perubahan kontrak sebelum integrasi.

**PR/demo:** Belum tersedia. [Fixture HTTP](../contracts/fixtures/http.json).

## A4 — Sesi, submission, dan integrasi IDL

**Pemilik:** Arya (B) · **Dependensi:** A0 dan A3, transaksi terintegrasi menunggu IDL A1/A2

**Hasil:** App menggunakan wallet learner, API privat, PostgreSQL, dan state chain terverifikasi.

- [ ] Terapkan challenge sekali pakai terikat origin, wallet, dan devnet, verifikasi signature, cookie sesi, dan kontrol origin untuk perubahan dari browser.
- [ ] Catat receipt dari server, izinkan maksimal satu retake sesuai rubrik, dan kunci jumlah attempt secara atomik. Uji idempotensi isi sama dan konflik, submission terlambat, serta cutoff yang berubah karena mundur.
- [ ] Hubungkan IDL untuk transaksi learner dan status dashboard. Simpan bukti dan keputusan secara privat. Uji respons provider terhadap OpenAPI, termasuk error dan nullable field.
- [ ] Tambahkan reminder, penyegaran state, dan CLI server untuk keputusan verifier. Worker menangani sinkronisasi, timeout, dan settlement dengan retry, sambil mempertahankan klaim manual.

**PR/demo:** Belum tersedia. [OpenAPI](../contracts/lock-in-phase-a.openapi.yaml).

## A5 — Integrasi devnet dan dry run

**Pemilik:** Rakha + Arya · **Dependensi:** A1–A4

**Hasil:** Satu cohort uji lulus dry run learner dan operator dengan saldo yang direkonsiliasi.

- [ ] Demo lulus (20 kembali), gagal tanpa banding (10 kembali dan 10 ke tujuan simulasi), serta banding yang mengubah hasil menjadi lulus (20 kembali).
- [ ] Jalankan mundur, timeout review dan banding, serta recovery ketika relayer offline. Buktikan klaim manual dan settlement ulang yang aman.
- [ ] Catat signature transaksi devnet dan cocokkan pokok, refund, serta slash per commitment. Simpan bukti penerimaan dan pemilik review/support sebelum cohort devnet.

**PR/demo:** Belum tersedia. [Penerimaan sprint](development-handoff.md#7-penerimaan-sprint-dan-validasi).

## A6 — Pilot manual dan evaluasi

**Pemilik:** Arya (B), dibantu Rakha (A) · **Dependensi:** Persiapan dan uji pemahaman rules dapat dimulai dari A0. Cohort devnet menunggu A5.

**Hasil:** Tim punya bukti adopsi, completion, biaya operasi, dan kemauan membayar untuk keputusan tahap lanjut.

- [ ] Siapkan uji pemahaman aturan secara manual dan rekrut 20–30 undangan dari satu komunitas. Catat semua yang ditawari dan alasan menolak.
- [ ] Ukur aktivasi dari yang ditawari commitment dengan target awal usulan ≥30%. Laporkan completion per undangan dan per peserta aktif, ukuran kelompok, drop-off, serta minat mengulang.
- [ ] Uji satu penawaran dengan harga dan pihak pembayar konkret. Catat biaya operasi dan keputusan iterasi. Gunakan simulasi/devnet untuk escrow dan ikuti gate Final Plan untuk uang nyata atau fitur lanjutan.

**PR/demo:** Belum tersedia. [Validasi produk dan keputusan pilot](lock-in-final-plan-v1.1.md#validasi-dan-keputusan-pilot).
