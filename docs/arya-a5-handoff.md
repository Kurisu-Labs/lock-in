# Handoff Arya — A5 dry run

Target pertama adalah membuktikan satu alur utuh di devnet. Pakai wallet uji lulus, lock 20 token, submit tugas, lalu klaim refund 20 setelah Rakha menetapkan hasil. Jalankan skenario lain setelah alur ini berhasil.

## Sebelum Rakha membuka cohort baru

1. Jalankan app dari `main` terbaru dengan Phantom desktop di **Solana Devnet**. Siapkan Supabase dry run dengan migrasi A4 dan jalankan app dari origin yang sama dengan `LOCKIN_APP_ORIGIN`.
2. Siapkan wallet lulus `AVbhG2mcFrpu2C9buyeDiogXSuXXV6SqPPYhNB3w5viX` di Phantom. Wallet ini sudah punya 20 token tes. Buka route `/courses/solana-foundations/rules`.
3. Siapkan jawaban tiga soal pada tab **Submit work** dan satu link bukti yang dapat dibuka Rakha. Google Docs biasa sudah cukup. Salin contoh dari bagian berikut, cantumkan link transaksi, lalu kirim URL dokumennya lebih dulu agar Rakha bisa mengecek akses dan isinya.
4. Kirim ke Rakha **“App live, Phantom wallet lulus, dan link bukti siap.”** Rakha membuka cohort baru untuk wallet lulus saja, membuat permit dan undangan, lalu mengirim alamat cohort dan cutoff. Enrollment dan submission berjalan sekitar 15 menit.

## Isi dokumen bukti

Judul **Solana Devnet — bukti lock token tes**. Contoh berikut memakai transaksi lock yang benar-benar terjadi pada percobaan kedua.

- Akun commitment `DXNXQEDoxNB9gLDZtp8P6T9fz566mCQM3GivV3CvpGoc`.
- Program pemilik akun `Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM`. [Akun commitment di Explorer](https://explorer.solana.com/address/DXNXQEDoxNB9gLDZtp8P6T9fz566mCQM3GivV3CvpGoc?cluster=devnet)
- Saldo token wallet learner sebelum lock **20**, sesudah lock **0**. Vault baru menerima **20 token tes**. [Transaksi lock dan perubahan saldo](https://explorer.solana.com/tx/5Zh4ijrNQMq4RTUEpcUkJ47Qf3RH83rQ5SCByRfrB8HjQriJgJwt86kidrcYyjEytnYLxTAubZ4Ec3VGDi51wJsY?cluster=devnet)

Gunakan URL dokumen ini sebagai tautan bukti saat mengisi **Submit work**. Periksa bahwa Rakha bisa membuka URL tersebut.

## Saat cohort dibuka

1. Ganti nilai publik berikut di `apps/web/.env.local`, dengan alamat cohort dari Rakha. Pertahankan koneksi Supabase, origin, dan session secret yang sudah digunakan. Muat ulang app setelah mengubah konfigurasi.

```dotenv
LOCKIN_MODE=live
NEXT_PUBLIC_LOCKIN_MODE=live
LOCKIN_SOLANA_CLUSTER=devnet
LOCKIN_SOLANA_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_SOLANA_RPC_URL=https://api.devnet.solana.com
LOCKIN_PROGRAM_ID=Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM
LOCKIN_TEST_MINT=hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG
LOCKIN_COHORT_ADDRESS=<alamat cohort baru dari Rakha>
```

2. Sign in dengan Phantom, buka layar rules, konfirmasi lock 20 token, dan tunggu commitment tampil **ACTIVE**.
3. Buka `/courses/solana-foundations`, pilih **Submit work**, jawab tiga soal, tempel URL dokumen bukti, lalu submit sebelum cutoff.
4. Kirim signature lock dan ID receipt jika terlihat. Jika ID receipt tidak tampil, kirim alamat wallet dan waktu submit WIB. Rakha akan mencari receipt di Supabase, memeriksa hasil, dan mencatat `PASS`.
5. Setelah Rakha mengonfirmasi `PASS`, klaim dari dashboard atau cek hasil settlement worker sesuai kesepakatan. Kirim signature settlement dan saldo refund.

Kalau macet, langsung kirim **langkah terakhir, wallet mana, pesan error persis, waktu WIB, dan signature jika ada**. Screenshot boleh menyertakan layar error. Simpan `.env.local`, seed phrase, dan keypair di perangkat sendiri.

## Setelah alur lulus terverifikasi

| Wallet | Skenario | Yang perlu dikirim |
| --- | --- | --- |
| Wallet 2 `FEVhqn1vSjixwMr7T6Rj1t3R3CGD1DcJoHMw9kTGDJXW` | Gagal sementara, tanpa banding, lalu finalisasi dan klaim. | Signature yang tersedia, penolakan klaim selama jendela banding, hasil 10 kembali dan 10 ke tujuan slash. |
| Wallet 3 `EVcPNLGB5ebK8kBWj55YgUsf5YZmspFXMWGrLP2Zf3Mh` | Gagal sementara, ajukan banding dalam 3 menit, lalu reviewer menetapkan lulus. | Signature banding dan klaim, bukti refund 20 dan penolakan settlement ulang. |
| Wallet 4 `31oZtFJVNBsdiibj7LMdyZx13fKUqu3uNmNQnXnAvJf7` | Mundur, tunggu timeout review awal, lalu klaim manual saat worker dihentikan dan enrollment dipause. | Signature mundur, timeout, dan klaim. |
| Commitment terpisah | Timeout review banding. Gunakan wallet kelima yang diberi permit atau cohort kedua. | Signature banding, timeout, dan klaim. |

Rakha menangani keputusan verifier dan reviewer, pause, serta rekonsiliasi. Saat hasil gagal sementara muncul, beri tahu Rakha segera agar jendela tiga menit untuk banding dan review banding bisa diuji. Bukti transaksi dan saldo dicatat di [runbook A5](devnet-dry-run-a5.md).
