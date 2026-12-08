# Lock-In — Rencana development v1.2

**Status:** Usulan untuk review Rakha dan Arya. Rencana ini memakai [Final Plan v1.1](lock-in-final-plan-v1.1.md) sebagai dasar dan mencatat perubahan hasil alignment dengan rencana awal. Ketentuan v1.1 tetap berlaku di luar perubahan yang tercantum di sini.

v1.2 menambah penilaian quiz otomatis, bonus bagi peserta yang lulus, dan bukti kelulusan. A5 sudah memverifikasi versi v1.1 di Devnet. Pekerjaan berikutnya adalah development dan pengujian internal dengan wallet tes. [Pilot A6](https://github.com/Kurisu-Labs/lock-in/issues/7) ditunda.

## Aturan yang dipertahankan

- Solana Devnet, mint tes SPL dengan 6 desimal, dan Phantom sebagai cara masuk dalam cakupan saat ini. Angka 20–30 peserta tetap menjadi rancangan cohort kecil jika pilot kelak dibuka.
- Banding tetap tersedia. Reviewer banding berbeda dari verifier awal. Timeout review awal atau review banding tetap dapat menghasilkan `CANCELLED` dengan pengembalian pokok penuh.
- Mundur mempercepat cutoff. Bukti yang masuk sebelum cutoff tetap dapat dinilai. Jika hasil akhirnya gagal, tarif slash yang sudah ditetapkan tetap berlaku tanpa diskon berdasarkan progres.
- Hasil akhir dan pengembalian pokok tetap dicatat per commitment. Klaim manual tetap tersedia saat worker berhenti. Program menolak settlement ulang.
- Pemeriksaan hukum, keamanan, privasi, dan kesiapan operasi untuk dana nyata tetap mengikuti [v1.1 §12](lock-in-final-plan-v1.1.md#12-risiko-dan-legal).

## Batch 1 — Security dan rencana

### 1. Keluarkan kunci jawaban graded quiz dari browser — Arya

- [ ] Pindahkan kunci jawaban graded quiz ke modul khusus server. Kirim hanya soal dan opsi ke client.
- [ ] Periksa build client dan respons API yang bisa diakses learner. Kunci penilaian dan pemetaan soal ke jawaban benar tidak ikut terkirim.
- [ ] Pertahankan practice quiz dengan umpan balik yang memang boleh terlihat. Jalankan cek lint, tipe, dan build.

### 2. Sepakati rencana v1.2 — Rakha dan Arya

- [ ] Review dokumen ini. Sepakati cakupan per batch, batas perubahan, dan bagian desain pool yang masih terbuka.
- [ ] Pakai satu PR per perubahan yang bisa direview sendiri. Rakha dan Arya mereview perubahan OpenAPI dan Anchor IDL bersama sebelum integrasi.

## Batch 2 — Auto-check dan review mentor

### 3. Nilai quiz saat submit dan simpan progres milestone — Arya

- [ ] Server menilai jawaban dengan kunci dari Batch 1. Ambang lulus berasal dari config course. Catat hasil dan progres per milestone di database.
- [ ] Pertahankan aturan receipt dan retake. Pengiriman ulang dengan idempotency key dan isi yang sama mengembalikan receipt semula. Isi yang berbeda dengan key yang sama ditolak.
- [ ] Tambahkan tes untuk skor di bawah, tepat pada, dan di atas ambang, serta submission terlambat dan pengiriman ulang.

### 4. Hubungkan progres ke worker dan antrean mentor — Arya dan Rakha

- [ ] Worker memakai signer verifier untuk `record_pass` jika aturan kelulusan course sudah terpenuhi dari milestone yang hanya memerlukan quiz.
- [ ] Jika course masih memerlukan artefak atau project, atau hasilnya memerlukan penilaian manusia, arahkan ke antrean review mentor yang dapat ditangani lewat CLI verifier.
- [ ] Cek state, cutoff, dan keputusan yang sudah tercatat sebelum mengirim transaksi. Retry tidak boleh menggandakan submission atau putusan. Uji auto-pass dengan fixture course yang memang hanya memakai quiz. Pertahankan syarat artefak pada course yang memerlukannya.

## Batch 3 — Program bonus dan hardening

Rakha dapat menyiapkan desain pada pekerjaan 5 sambil Arya mengerjakan Batch 2.

### 5. Ajukan desain akun dan instruksi bonus — Rakha, direview Arya

[Draf proposal bonus pool](lock-in-v1.2-bonus-pool-design.md) memuat desain akun, instruksi, rumus, dan pilihan penutupan pool untuk direview.

- [ ] Desain vault pool per cohort, pencatatan kontribusi slash, kelayakan completer, finalisasi pool, klaim bonus, fee, dan distribusi reserve.
- [ ] Review keputusan untuk membekukan pool setelah semua commitment settled. Setelah deadline finalisasi, selesaikan sisa commitment lewat jalur permissionless. Slash yang baru settled tetap masuk pool sampai snapshot dibuat.
- [ ] Sepakati pembulatan, dana sisa, bonus yang tidak diklaim, akun tujuan fee, dan perilaku ketika seluruh peserta gagal. Tetapkan siapa yang bisa mengubah `max_slash_bps` dan bagaimana cap membatasi operator.
- [ ] Tentukan kompatibilitas akun, IDL, dan konfigurasi policy v1.1. Review ini harus selesai sebelum menulis perubahan program bonus.

### 6. Bangun vault pool dan klaim bonus — Rakha

- [ ] Untuk policy v1.2 yang memakai bonus, arahkan slash ke vault pool cohort. Jalankan pengembalian pokok sesuai hasil commitment. Bekukan perhitungan bonus sesuai desain yang disetujui.
- [ ] Hitung bonus peserta lulus secara proporsional terhadap stake. Batasi bonus per peserta dengan `bonus_cap_bps` dari stake-nya. Default `2000` berarti 20%.
- [ ] Sediakan protocol fee dalam basis points dengan default `0`. Kirim sisa dan dana pada kasus semua gagal ke reserve address sesuai desain. Terapkan `max_slash_bps` yang berlaku dan cegah operator melewatinya.
- [ ] Jalankan tes Anchor untuk cap, semua gagal, pembulatan, klaim ulang, akhir jendela finalisasi, dan konservasi saldo. Perbarui Anchor IDL setelah kontrak disepakati.

### 9. Catat pembatalan insiden dan pisahkan peran — Rakha

- [ ] Wajibkan reason hash pada `cancel_incident`. Emit event yang mengaitkan pembatalan dengan commitment dan reason hash. Simpan alasan rinci di luar chain.
- [ ] Saat `initialize_cohort`, tolak penggunaan alamat yang sama untuk operator, verifier, reviewer banding, atau reserve address. Uji kombinasi alamat yang bentrok dan signer yang salah.
- [ ] Perbarui OpenAPI, IDL, dan pemanggil yang terdampak. Catat bahwa upgrade authority wajib memakai multisig sebelum mainnet.

## Batch 4 — Bonus di app dan bukti lulus

### 7. Tampilkan bonus dan klaim di app — Arya, dengan review Rakha

- [ ] Tampilkan status bonus setelah pool final, jumlah bonus, syarat klaim, dan hasil klaim yang terkonfirmasi. Bedakan refund pokok dari bonus.
- [ ] Gunakan desain dan IDL yang telah disetujui. Jalankan integrasi transaksi setelah program bonus tersedia. Perbarui OpenAPI, tipe, dan fixture saat respons berubah.

### 8. Terbitkan bukti lulus — Arya

- [ ] Buat bukti saat hasil `PASS` terkonfirmasi, termasuk hasil yang berubah menjadi lulus melalui banding. Halaman publik `/verify/[id]` cukup untuk versi pertama. PDF dapat memakai bukti yang sama.
- [ ] Tampilkan nama course, tanggal, dan tautan Devnet Explorer ke commitment PDA serta transaksi yang menetapkan hasil. Uji hasil lulus, hasil selain lulus, dan ID yang tidak ditemukan.

## Batch 5 — Verifikasi perubahan di Devnet

### 10. Jalankan uji integrasi terarah — Rakha dan Arya

A5 v1.1 tetap Done. [Bukti dry run A5](devnet-dry-run-a5.md) berlaku untuk versi yang diuji saat itu. v1.2 memakai tes lokal per batch dan uji Devnet yang kecil setelah jalur transaksi baru siap. Cohort uji cukup berisi wallet tes yang diperlukan untuk setiap skenario.

- [ ] Buktikan submit quiz → auto-pass oleh verifier → settlement di Devnet.
- [ ] Buktikan slash → vault pool → finalisasi → klaim bonus dan distribusi reserve. Dengan dua peserta lulus berpokok 20 token tes, satu peserta gagal dengan slash 10, fee 0, dan cap 20%, hasil yang diharapkan adalah bonus 4 per peserta lulus dan 2 ke reserve.
- [ ] Verifikasi di Devnet jalur settlement atau otorisasi yang berubah. Gunakan tes lokal untuk skenario batas dan kasus lain yang sudah dicakup A5. Simpan signature dan hasil rekonsiliasi untuk cohort v1.2.

## Roadmap Tahap B ke atas

Login email dan embedded wallet, SBT dan tier nilai, reputasi, mode paid + cashback dan hybrid, learning path, self-paced dan extension, zkTLS serta SDK B2B, dan on-ramp tetap di roadmap.

## Mulai di sini

- **Arya** mulai dari pekerjaan 1. Setelah kunci jawaban aman, lanjut ke pekerjaan 3 dan 4.
- **Rakha** review pekerjaan 2 bersama Arya dan siapkan proposal desain pada pekerjaan 5.
- **Bersama** sepakati desain pool sebelum pekerjaan 6. Pengujian Devnet Batch 5 mengikuti hasil integrasi.
