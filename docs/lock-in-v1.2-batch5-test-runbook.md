# Lock-In v1.2 — Uji internal Batch 5

Gunakan wallet tes dan mint Test USDC. [Bukti A5 v1.1](devnet-dry-run-a5.md) tetap berlaku untuk alur lama. Runbook ini mengikuti [item 10 rencana v1.2](lock-in-plan-v1.2.md#batch-5--verifikasi-perubahan-di-devnet).

## Cek lokal

Jalankan dari root repo.

```sh
npm run check
npm run build
npm run test:web
npm run program:check
npm run program:build
npm run program:test
```

- Tes web memakai penyimpanan dan chain reader in-memory untuk membuktikan submit quiz → keputusan verifier, termasuk penolakan saat konfigurasi kosong atau menunjuk cohort yang berbeda, dan retry tanpa keputusan ganda.
- Tes **Batch 3 splits and claims capped bonuses without changing refunds** menyalakan validator lokal, membuat mint, mendanai wallet sementara, dan mengirim instruksi Anchor v2. Tiga wallet menguji dua PASS dan satu FAIL. Wallet keempat menguji pembatalan insiden dengan refund penuh di suite yang sama.

## Konfigurasi cohort untuk uji integrasi

Gunakan cohort v2 baru dengan `rubricVersion` persis `batch5-quiz-only-v1`. Tiga wallet learner masing-masing mulai dengan 20 Test USDC dan SOL tes untuk biaya transaksi. Gunakan keypair terpisah untuk operator, verifier, reviewer banding, dan reserve sesuai [desain pool](lock-in-v1.2-bonus-pool-design.md). Simpan keypair di luar Git.

Atur `LOCKIN_COHORT_ADDRESS` dan `LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS` ke alamat cohort v2 itu pada proses web dan worker. Berikan keduanya ke environment saat menjalankan worker dari terminal. Rubric internal memakai quiz Solana Foundations dengan ambang 3/3, tanpa milestone artefak. Rubric standar Solana Foundations tetap mewajibkan artefak.

## Verifikasi Devnet setelah integrasi bonus siap

1. **Rakha** siapkan cohort v2, mint, izin on-chain dan undangan tiga wallet. Gunakan pokok 20, slash 50%, cap bonus 20%, dan fee 0. Catat program ID, policy PDA, mint, pool PDA, serta jam tutup enrollment.
2. **Arya** submit quiz untuk dua wallet dan cek verifier worker menghasilkan `record_pass_v2` serta kedua pokok kembali penuh. Biarkan wallet ketiga tanpa submission. Setelah cutoff, **Rakha** catat gagal sementara lewat verifier.
3. **Rakha** hentikan worker sebelum settlement wallet ketiga agar worker belum sempat membuat snapshot. Setelah jendela banding dan enrollment tutup, **Arya** finalisasi kegagalan dan settle wallet ketiga, lalu cek finalisasi pool dan klaim bonus dari app saat worker masih mati. Tutup pool setelah jendela klaim berakhir dan cek transfer ke reserve.
4. **Arya** cek halaman bukti lulus pada PASS awal. Uji PASS lewat banding pada fixture atau cohort uji yang sesuai setelah PR bukti lulus siap.
5. Simpan signature review, settlement, finalisasi, klaim, dan penutupan beserta rekonsiliasi di bawah. Catat hasil aktual dan selisih.

| Bukti | Hasil yang diharapkan | Signature atau hasil aktual |
| --- | --- | --- |
| Wallet lulus 1 | Pokok kembali 20, bonus 4 | |
| Wallet lulus 2 | Pokok kembali 20, bonus 4 | |
| Wallet gagal | Pokok kembali 10, slash masuk vault 10 | |
| Finalisasi pool | 3 commitment settled, anggaran 10 | |
| Penutupan | Fee 0, reserve menerima 2 | |
| Rekonsiliasi | 60 pokok = 50 refund + 10 slash. 10 slash = 8 bonus + 2 reserve. | |
