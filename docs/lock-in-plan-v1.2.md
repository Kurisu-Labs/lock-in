# Lock-In — Rencana development v1.2

**Status:** Implementasi v1.2 dan uji internal Devnet selesai pada 9 Desember 2026. Dokumen ini mencatat perubahan terhadap [Final Plan v1.1](lock-in-final-plan-v1.1.md). Baca [bukti Batch 5](lock-in-v1.2-batch5-devnet-evidence.md) untuk hasil dan signature transaksi.

v1.2 menambah penilaian quiz otomatis, bonus bagi peserta yang lulus, dan bukti kelulusan. A5 memverifikasi v1.1, lalu Batch 5 memverifikasi perubahan v1.2 dengan tiga wallet tes di Devnet. [Pilot A6](https://github.com/Kurisu-Labs/lock-in/issues/7) ditunda.

## Aturan yang dipertahankan

- Solana Devnet, mint tes SPL dengan 6 desimal, dan Phantom sebagai cara masuk dalam cakupan saat ini. Angka 20–30 peserta tetap menjadi rancangan cohort kecil jika pilot kelak dibuka.
- Banding tetap tersedia. Reviewer banding berbeda dari verifier awal. Timeout review awal atau review banding tetap dapat menghasilkan `CANCELLED` dengan pengembalian pokok penuh.
- Mundur mempercepat cutoff. Bukti yang masuk sebelum cutoff tetap dapat dinilai. Jika hasil akhirnya gagal, tarif slash yang sudah ditetapkan tetap berlaku tanpa diskon berdasarkan progres.
- Hasil akhir dan pengembalian pokok tetap dicatat per commitment. Klaim manual tetap tersedia saat worker berhenti. Program menolak settlement ulang.
- Pemeriksaan hukum, keamanan, privasi, dan kesiapan operasi untuk dana nyata tetap mengikuti [v1.1 §12](lock-in-final-plan-v1.1.md#12-risiko-dan-legal).

## Batch 1 — Security dan rencana

### 1. Keluarkan kunci jawaban graded quiz dari browser — Arya

- [x] Pindahkan kunci jawaban graded quiz ke modul khusus server. Kirim hanya soal dan opsi ke client.
- [x] Periksa build client dan respons API yang bisa diakses learner. Kunci penilaian dan pemetaan soal ke jawaban benar tidak ikut terkirim.
- [x] Pertahankan practice quiz dengan umpan balik yang memang boleh terlihat. Jalankan cek lint, tipe, dan build.

### 2. Sepakati rencana v1.2 — Rakha dan Arya

- [x] Review dokumen ini. Sepakati cakupan per batch, batas perubahan, dan bagian desain pool yang masih terbuka.
- [x] Pakai satu PR per perubahan yang bisa direview sendiri. Rakha dan Arya mereview perubahan OpenAPI dan Anchor IDL bersama sebelum integrasi.

## Batch 2 — Auto-check dan review mentor

### 3. Nilai quiz saat submit dan simpan progres milestone — Arya

- [x] Server menilai jawaban dengan kunci dari Batch 1. Ambang lulus berasal dari config course. Catat hasil dan progres per milestone di database.
- [x] Pertahankan aturan receipt dan retake. Pengiriman ulang dengan idempotency key dan isi yang sama mengembalikan receipt semula. Isi yang berbeda dengan key yang sama ditolak.
- [x] Tambahkan tes untuk skor di bawah, tepat pada, dan di atas ambang, serta submission terlambat dan pengiriman ulang.

### 4. Hubungkan progres ke worker dan antrean mentor — Arya dan Rakha

- [x] Worker memakai signer verifier untuk `record_pass` jika aturan kelulusan course sudah terpenuhi dari milestone yang hanya memerlukan quiz.
- [x] Jika course masih memerlukan artefak atau project, atau hasilnya memerlukan penilaian manusia, arahkan ke antrean review mentor yang dapat ditangani lewat CLI verifier.
- [x] Cek state, cutoff, dan keputusan yang sudah tercatat sebelum mengirim transaksi. Retry tidak boleh menggandakan submission atau putusan. Uji auto-pass dengan fixture course yang memang hanya memakai quiz. Pertahankan syarat artefak pada course yang memerlukannya.

## Batch 3 — Program bonus dan hardening

### 5. Ajukan desain akun dan instruksi bonus — Rakha, direview Arya

[Desain bonus pool yang disetujui](lock-in-v1.2-bonus-pool-design.md) memuat desain akun, instruksi, rumus, dan penutupan pool.

- [x] Desain vault pool per cohort, pencatatan kontribusi slash, kelayakan completer, finalisasi pool, klaim bonus, fee, dan distribusi reserve.
- [x] Review keputusan untuk membekukan pool setelah semua commitment settled. Setelah deadline finalisasi, selesaikan sisa commitment lewat jalur permissionless. Slash yang baru settled tetap masuk pool sampai snapshot dibuat.
- [x] Sepakati pembulatan, dana sisa, bonus yang tidak diklaim, akun tujuan fee, dan perilaku ketika seluruh peserta gagal. Tetapkan siapa yang bisa mengubah `max_slash_bps` dan bagaimana cap membatasi operator.
- [x] Tentukan kompatibilitas akun, IDL, dan konfigurasi policy v1.1. Review ini harus selesai sebelum menulis perubahan program bonus.

### 6. Bangun vault pool dan klaim bonus — Rakha

- [x] Untuk policy v1.2 yang memakai bonus, arahkan slash ke vault pool cohort. Jalankan pengembalian pokok sesuai hasil commitment. Bekukan perhitungan bonus sesuai desain yang disetujui.
- [x] Hitung bonus peserta lulus secara proporsional terhadap stake. Batasi bonus per peserta dengan `bonus_cap_bps` dari stake-nya. Default `2000` berarti 20%.
- [x] Sediakan protocol fee dalam basis points dengan default `0`. Kirim sisa dan dana pada kasus semua gagal ke reserve address sesuai desain. Terapkan `max_slash_bps` yang berlaku dan cegah operator melewatinya.
- [x] Jalankan tes unit Rust dan validator Anchor untuk cap, semua gagal, pembulatan, klaim ulang, syarat finalisasi, batas waktu klaim, dan konservasi saldo. Perbarui Anchor IDL setelah kontrak disepakati.

### 9. Catat pembatalan insiden dan pisahkan peran — Rakha

- [x] Wajibkan reason hash pada `cancel_incident`. Emit event yang mengaitkan pembatalan dengan commitment dan reason hash. Simpan alasan rinci di luar chain.
- [x] Saat `initialize_cohort`, tolak penggunaan alamat yang sama untuk operator, verifier, reviewer banding, atau reserve address. Uji kombinasi alamat yang bentrok dan signer yang salah.
- [x] Perbarui OpenAPI, IDL, dan pemanggil yang terdampak. Catat bahwa upgrade authority wajib memakai multisig sebelum mainnet.

## Batch 4 — Bonus di app dan bukti lulus

### 7. Tampilkan bonus dan klaim di app — Arya, dengan review Rakha

- [x] Tampilkan status bonus setelah pool final, jumlah bonus, syarat klaim, dan hasil klaim yang terkonfirmasi. Bedakan refund pokok dari bonus.
- [x] Gunakan desain dan IDL yang telah disetujui. Jalankan integrasi transaksi setelah program bonus tersedia. Perbarui OpenAPI, tipe, dan fixture saat respons berubah.

### 8. Terbitkan bukti lulus — Arya

- [x] Buat bukti saat hasil `PASS` terkonfirmasi, termasuk hasil yang berubah menjadi lulus melalui banding. Halaman publik `/verify/[id]` cukup untuk versi pertama. PDF dapat memakai bukti yang sama.
- [x] Tampilkan nama course, tanggal, dan tautan Devnet Explorer ke commitment PDA serta transaksi yang menetapkan hasil. Uji hasil lulus, hasil selain lulus, dan ID yang tidak ditemukan.

## Batch 5 — Verifikasi perubahan di Devnet

### 10. Jalankan uji integrasi terarah — Rakha dan Arya

Batch 5 mencatat hasil auto-pass, settlement, klaim mandiri saat worker mati, dan distribusi reserve. Pool berstatus `CLOSED` dengan saldo akhir 24, 24, dan 10 Test USDC pada tiga wallet, 2 di reserve, serta 0 di vault. Lihat [bukti v1.2 Batch 5](lock-in-v1.2-batch5-devnet-evidence.md) dan [bukti v1.1 A5](devnet-dry-run-a5.md).

- [x] Buktikan submit quiz → auto-pass oleh verifier → settlement di Devnet.
- [x] Buktikan slash → vault pool → finalisasi → klaim bonus dan distribusi reserve. Dengan dua peserta lulus berpokok 20 token tes, satu peserta gagal dengan slash 10, fee 0, dan cap 20%, hasil yang diharapkan adalah bonus 4 per peserta lulus dan 2 ke reserve.
- [x] Verifikasi di Devnet jalur settlement atau otorisasi yang berubah. Gunakan tes lokal untuk skenario batas dan kasus lain yang sudah dicakup A5. Simpan signature dan hasil rekonsiliasi untuk cohort v1.2.

## Roadmap Tahap B ke atas

Login email dan embedded wallet, SBT dan tier nilai, reputasi, mode paid + cashback dan hybrid, learning path, self-paced dan extension, zkTLS serta SDK B2B, dan on-ramp tetap di roadmap.

## PR implementasi

| Batch | PR |
| --- | --- |
| 1 | [Rencana #14](https://github.com/Kurisu-Labs/lock-in/pull/14), [kunci quiz di server #15](https://github.com/Kurisu-Labs/lock-in/pull/15) |
| 2 | [Penilaian dan progres #16](https://github.com/Kurisu-Labs/lock-in/pull/16), [perbaikan rubric #17](https://github.com/Kurisu-Labs/lock-in/pull/17), [worker #19](https://github.com/Kurisu-Labs/lock-in/pull/19) |
| 3 | [Desain pool #18](https://github.com/Kurisu-Labs/lock-in/pull/18), [program v2 #20](https://github.com/Kurisu-Labs/lock-in/pull/20), [validasi alamat payout #21](https://github.com/Kurisu-Labs/lock-in/pull/21) |
| 4 | [Integrasi bonus #22](https://github.com/Kurisu-Labs/lock-in/pull/22), [bukti lulus #23](https://github.com/Kurisu-Labs/lock-in/pull/23) |
| 5 | [Rubric dan runbook uji #24](https://github.com/Kurisu-Labs/lock-in/pull/24), [bukti Devnet](lock-in-v1.2-batch5-devnet-evidence.md) |
