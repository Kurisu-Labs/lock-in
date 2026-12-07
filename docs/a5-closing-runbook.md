# Lock-In A5 — Runbook untuk menutup dry run

Jalankan tiga skenario tersisa dalam satu cohort Solana Devnet. Rakha memegang setup, keputusan verifier dan reviewer, serta rekonsiliasi. Arya memegang aksi learner dan konfirmasi tampilan app. Masing-masing boleh menggunakan AI untuk menjalankan bagiannya. Gunakan [Issue #6](https://github.com/Kurisu-Labs/lock-in/issues/6) sebagai tracker dan [catatan bukti A5](devnet-dry-run-a5.md) untuk hasil.

Alur **lulus dan refund 20** serta **timeout review awal dan refund 20** sudah terbukti di devnet. Sesi ini menyelesaikan gagal tanpa banding, banding yang diubah menjadi lulus, dan timeout review banding. Gabungkan uji mundur, pause, klaim manual, dan pemulihan akun tujuan ke skenario gagal.

## 1. Pembagian kerja

| Pekerjaan | Rakha dan AI-nya | Arya dan AI-nya |
| --- | --- | --- |
| Sebelum mulai | Cek program, mint, gas dan role. Pastikan worker berhenti, lalu siapkan cohort, permit, dan undangan. | Jalankan Next.js dalam mode live dengan Supabase dry run yang sama. Siapkan akses Phantom ke wallet 2–4 di devnet. |
| Selama pengujian | Menerbitkan hasil gagal sementara, memutus banding wallet 3 lewat signer reviewer, memantau waktu chain, dan menguji penolakan program lewat simulasi. | Melakukan sign-in, lock, mundur, banding, finalisasi, timeout, dan klaim yang ditugaskan. Mencocokkan hasil dashboard dengan chain. |
| Sesudahnya | Cocokkan saldo dan simpan signature, alasan hasil, dan bukti penolakan. | Lengkapi bukti UI dan status. Konfirmasi bahwa saldo yang tampil sesuai hasil on-chain. |

Untuk pengujian otomatis, gunakan wallet devnet yang keypair-nya tersedia secara lokal di mesin pemilik. Untuk wallet yang hanya tersedia di Phantom, pemilik menandatangani lewat Phantom sementara AI memeriksa status dan menyimpan bukti. Gunakan satu pengirim per aksi. Bila tanda tangan atau konfirmasi tidak jelas, cek signature atau state chain sebelum mengirim lagi.

## 2. Siapkan satu cohort sebelum memulai hitung mundur

**Rakha**

1. Pakai program `Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM` dan mint tes `hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG` di devnet. Siapkan signer operator, verifier, reviewer, dan relayer lokal. Pastikan verifier dan reviewer berbeda. Periksa bahwa ATA tujuan slash untuk mint ini belum ada agar pembuatan ATA saat klaim bisa dibuktikan.
2. Saldo yang dicek untuk sesi ini menunjukkan ketiga wallet punya **20 token tes** masing-masing. Rent policy, enrollment, dan tiga permit adalah sekitar **0,00313 test SOL**, sedangkan saldo operator sekitar **0,00040 test SOL**. Isi **0,01 test SOL** ke deployer `3CmCSDoRZqJYQHkRpB9m6YQYWikxNRWc5NrcHUQT2c1G` untuk menjalankan setup, lalu cek saldo aktual. Jalankan `prepare` untuk mengisi kekurangan signer sesuai konfigurasi skrip.
3. Tulis tiga public key berikut sebagai array JSON di `.env.devnet-keys/dry-run-4-wallets.json`. Ini menggantikan daftar default khusus untuk sesi `dry-run-4`.

```json
[
  "FEVhqn1vSjixwMr7T6Rj1t3R3CGD1DcJoHMw9kTGDJXW",
  "EVcPNLGB5ebK8kBWj55YgUsf5YZmspFXMWGrLP2Zf3Mh",
  "31oZtFJVNBsdiibj7LMdyZx13fKUqu3uNmNQnXnAvJf7"
]
```

4. Jalankan preflight dari root repo. Pastikan migrasi A4 sudah ada di Supabase dry run yang sama. Matikan proses worker yang memproses cohort ini sebelum pengujian, termasuk worker di mesin Arya.

```sh
npm ci
npm run check
npm run test:web
npm run a5:devnet -- prepare dry-run-4
npm run a5:devnet -- check-open dry-run-4
```

**Arya**

1. Jalankan app live, sambungkan ke Supabase dry run yang sama, dan siapkan Phantom **Solana Devnet** dengan ketiga wallet. Siapkan halaman `/courses/solana-foundations/rules` dan `/dashboard`. Saat ganti wallet, logout atau pakai sesi browser terpisah. Cocokkan alamat wallet yang tampil sebelum menandatangani transaksi.
2. Beri kabar **“App live, worker mati, dan wallet 2–4 siap.”** Tiga skenario ini menguji keputusan dan settlement. Quiz lulus dan kelengkapan artefak sudah dibuktikan pada sesi sebelumnya.

**Saat keduanya siap**, Rakha menjalankan:

```sh
npm run a5:devnet -- open dry-run-4
```

Skrip menghasilkan `dry-run-4-public.env` dan `dry-run-4-handoff.json` di direktori lokal yang diabaikan Git. Rakha dan Arya pakai alamat cohort baru pada `LOCKIN_COHORT_ADDRESS` di `apps/web/.env.local`. Pertahankan koneksi Supabase dan session secret sendiri, lalu restart app Arya. Rakha membuat tiga undangan setelah env operator mengarah ke cohort yang sama:

```sh
npm run ops -- invite --wallet FEVhqn1vSjixwMr7T6Rj1t3R3CGD1DcJoHMw9kTGDJXW
npm run ops -- invite --wallet EVcPNLGB5ebK8kBWj55YgUsf5YZmspFXMWGrLP2Zf3Mh
npm run ops -- invite --wallet 31oZtFJVNBsdiibj7LMdyZx13fKUqu3uNmNQnXnAvJf7
```

Kirim alamat cohort, waktu cutoff dalam WIB, dan konfirmasi tiga undangan. Arya **lock 20 token dengan ketiga wallet dulu**. Rakha memeriksa ketiganya `ACTIVE` dan saldo setiap vault 20 sebelum mengaktifkan pause. Jendela enrollment dan course sekitar **15 menit**. Review awal, banding, dan review banding masing-masing **180 detik**. Gunakan timestamp commitment di chain, terutama setelah mundur.

## 3. Wallet 2 — Mundur, gagal tanpa banding, dan klaim manual

1. **Arya:** Pada wallet 2 pilih **Leave class early** dan konfirmasi. Catat signature, `withdrawnAt`, cutoff yang bergeser, dan `reviewDueAt`.
2. **Rakha:** Saat waktu chain sudah mencapai cutoff baru dan masih kurang dari `reviewDueAt`, terbitkan gagal sementara. CLI menyimpan alasan di database sebelum transaksi.

```sh
npm run ops -- provisional-fail --wallet FEVhqn1vSjixwMr7T6Rj1t3R3CGD1DcJoHMw9kTGDJXW --reason "The learner withdrew before meeting the published rubric."
```

3. **Arya:** Cek dashboard menampilkan alasan dan tenggat banding. Biarkan wallet ini tanpa banding.
4. **Rakha:** Selama `chainNow < appealClosesAt`, simulasikan `settleCommitment` dengan akun yang benar dari IDL. Catat penolakan state `CommitmentNotFinal` dan saldo vault yang tetap 20. Tombol yang tersembunyi di UI bisa dicatat sebagai bukti UI. Gunakan hasil simulasi untuk membuktikan penolakan program.
5. **Rakha:** Setelah ketiga wallet dikonfirmasi lock, jalankan `npm run ops -- pause --paused true` dan verifikasi pause teramati di chain. Pastikan worker masih berhenti.
6. **Arya:** Pada atau setelah `appealClosesAt`, pilih **Finalize result**. Setelah status `FINAL / FAIL`, pilih **Claim your refund** dan tanda tangani dari Phantom. Transaksi klaim app membuat ATA tujuan yang masih hilang. Rakha mencatat bahwa ATA slash belum ada sebelum klaim dan ada setelahnya.
7. **Keduanya:** Catat signature mundur, gagal sementara, pause, finalisasi, dan klaim. Buktikan `SETTLED / FAIL`, refund **10**, slash **10**, dan vault **0**. Cocokkan delta saldo rekening tujuan, dengan fee dan rent SOL dicatat terpisah.

## 4. Wallet 3 — Banding berubah menjadi lulus

1. **Arya:** Untuk mempercepat sesi, gunakan **Leave class early** pada wallet 3 setelah wallet 2 stabil. Alternatifnya, tunggu cutoff course. Beri tahu Rakha begitu cutoff wallet 3 tiba.
2. **Rakha:** Terbitkan gagal sementara sebelum `reviewDueAt` dengan alasan yang sesuai skenario uji dan tampil di dashboard.
3. **Arya:** Ajukan banding sebelum `appealClosesAt`. Kirim signature segera karena review banding berlangsung **3 menit sejak transaksi banding**.
4. **Rakha:** Pakai signer reviewer yang berbeda dari verifier untuk menetapkan `PASS` sebelum `appealReviewDueAt`. Catat bahwa perubahan ini bagian dari skenario uji devnet.

```sh
npm run ops -- resolve-appeal --wallet EVcPNLGB5ebK8kBWj55YgUsf5YZmspFXMWGrLP2Zf3Mh --outcome pass --reason "Devnet dry run. The appeal reviewer accepted the appeal for this test."
```

5. **Arya:** Klaim dari dashboard. Buktikan `SETTLED / PASS` dengan refund **20**, slash **0**, dan vault **0**.
6. **Rakha:** Simulasikan settlement kedua pada commitment yang sama. Catat penolakan dan verifikasi saldo learner serta vault tetap sama. Kirim bukti ke Arya agar bisa dicocokkan dengan dashboard.

## 5. Wallet 4 — Timeout review banding

1. **Arya:** Mundur untuk mempercepat cutoff atau tunggu cutoff course. **Rakha** menerbitkan gagal sementara setelah cutoff dan sebelum `reviewDueAt`.
2. **Arya:** Ajukan banding sebelum `appealClosesAt`. Catat signature dan `appealReviewDueAt`.
3. **Rakha:** Biarkan commitment tetap `APPEALED` sampai tenggat. Worker tetap mati. Jika mengecek penolakan sebelum tenggat, simulasikan `cancelTimedOut` dan catat bahwa jendelanya masih terbuka.
4. **Arya:** Pada atau setelah `appealReviewDueAt`, pilih **Claim late-review refund** untuk memicu timeout. Setelah status `FINAL / CANCELLED`, jalankan **Claim your refund** jika transaksi pertama baru menetapkan hasil.
5. **Keduanya:** Buktikan `SETTLED / CANCELLED` dengan refund **20**, slash **0**, dan vault **0**. Simpan signature banding, timeout, dan klaim. Ini adalah timeout atas **review banding**.

## 6. Catat bukti dan tutup A5

Jalankan `npm run ops -- reconcile` dengan env yang masih menunjuk cohort sesi ini. Cocokkan hasil CLI dengan saldo token account yang dikonfirmasi dan transaksi Explorer. Pakai satuan dasar saat menghitung. **20 token = 20.000.000 unit**.

| Wallet | Principal | Refund | Slash | Vault akhir | Bukti yang dicatat |
| --- | ---: | ---: | ---: | ---: | --- |
| 2 | 20 | 10 | 10 | 0 | Semua signature, penolakan klaim dini, pause aktif, worker offline, dan ATA dibuat saat klaim |
| 3 | 20 | 20 | 0 | 0 | Signature banding, putusan reviewer, klaim, dan penolakan ulang |
| 4 | 20 | 20 | 0 | 0 | Signature banding, timeout, dan klaim |
| **Total sesi ini** | **60** | **50** | **10** | **0** | Tiga commitment selesai dan rekonsiliasi tanpa selisih |

Per kasus, simpan alamat commitment dan vault, wallet, waktu chain, signature, expected error, dan hasil dashboard. Jika UI dan chain berbeda, catat langkahnya, pesan error persis, waktu WIB, dan signature yang sudah ada. Tahan transaksi lanjutan untuk kasus itu sampai state chain dipastikan. Jika worker keburu melakukan settlement, catat hasilnya dan sisakan manual claim sebagai skenario yang harus diulang.

Tambahkan bukti ke [catatan A5](devnet-dry-run-a5.md), termasuk kaitannya dengan bukti lulus dan timeout review awal dari sesi terdahulu. Sebelum menutup [Issue #6](https://github.com/Kurisu-Labs/lock-in/issues/6), Rakha dan Arya menyepakati siapa yang menjadi verifier awal, reviewer banding yang berbeda, dan kontak dukungan learner untuk A6.
