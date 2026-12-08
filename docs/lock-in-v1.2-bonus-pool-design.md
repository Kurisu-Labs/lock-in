# Lock-In v1.2 — Proposal bonus pool

**Status:** Keputusan desain Rakha untuk review Arya pada [pekerjaan 5](lock-in-plan-v1.2.md#5-ajukan-desain-akun-dan-instruksi-bonus--rakha-direview-arya). Implementasi menunggu review akun, instruksi, dan parameter yang masih terbuka. Cakupan pengujian adalah internal di Solana Devnet.

## Hasil yang dijanjikan ke peserta

Peserta yang lulus menerima kembali pokoknya saat settlement. Setelah pool final, peserta itu dapat mengklaim bonus jika ada slash yang masuk pool. Besar bonus bergantung pada isi pool, porsi stake, dan cap per peserta. Jika seluruh peserta lulus dan tidak ada slash, bonus dari pool adalah nol.

Refund pokok dan bonus memakai transaksi terpisah. Peserta bisa mengambil refund pokok tanpa menunggu peserta lain. Pause tetap menutup enrollment baru. Settlement, banding yang masih memenuhi tenggat, dan klaim tetap dapat berjalan.

## Kompatibilitas v1.1

Tambahkan policy dan instruksi v2 untuk cohort baru. Pertahankan tipe akun dan instruksi v1.1 untuk cohort yang sudah tercatat. Settlement v1.1 tetap memakai `slash_destination` miliknya. Aplikasi memilih jalur lama atau baru dari tipe akun policy yang dibaca dari chain.

Program v1.2 menggunakan ulang aturan transisi commitment v1.1, termasuk mundur, putusan, banding, dan timeout. Perubahan utama pada jalur v2 adalah pencatatan hasil lulus dan pengiriman slash. Kontrak IDL baru menyertakan akun serta instruksi v2 setelah review desain. Preferensi penyebaran adalah Devnet yang terisolasi dari cohort lama sampai tes kompatibilitas lulus. [Program v1.1](program-a1.md)

## Akun yang diusulkan

| Akun | Alamat atau relasi | Data utama dan batas akses |
| --- | --- | --- |
| `ProtocolConfig` | PDA `["protocol_config"]` | Authority protokol dan `max_slash_bps`. Inisialisasi hanya oleh authority deployment yang terverifikasi. Operator cohort tidak memegang hak ubah cap. |
| `CohortPolicyV2` | PDA `["cohort_v2", operator, cohort_id]` | Aturan cohort, mint, role, `slash_bps`, snapshot batas slash, `bonus_cap_bps`, `protocol_fee_bps`, tujuan fee dan reserve, `pool_finalize_deadline_at`, serta durasi klaim. Aturan terkunci setelah inisialisasi. |
| `CohortEnrollment`, `EnrollmentPermit`, `Commitment`, vault pokok | Pola akun yang sudah ada dengan policy v2 sebagai seed atau relasi | Satu permit dan commitment per wallet per cohort. Vault pokok tetap hanya berisi deposit commitment tersebut. Constraint jalur v2 memeriksa tipe akun policy, seed, relasi, mint, dan signer. |
| `CohortBonusPool` | PDA `["bonus_pool", policy]` | Status `OPEN`, `FINALIZED`, atau `CLOSED`. Menyimpan `settled_count`, `passing_stake_total`, `slash_recorded`, `fee_amount`, `bonus_budget`, dan `bonus_paid`. Field `snapshot_at` dan `claim_deadline_at` bertipe `i64` dan ditetapkan saat finalisasi. |
| Vault bonus | Akun token kanonik milik PDA `CohortBonusPool` dengan mint cohort | Menahan slash yang sudah tercatat untuk dibagi. Transfer keluar mengikuti instruksi klaim atau penutupan pool. |
| `BonusClaim` | PDA `["bonus_claim", pool, commitment]` | Bukti satu klaim berhasil, berikut jumlah dan waktu. Program tidak menutup bukti klaim selama klaim ulang masih mungkin. |

Gunakan mint SPL dan satuan terkecil token. Kunci alamat tujuan ke policy. Program memeriksa ATA tujuan bonus, fee, dan reserve untuk mint yang sama. Operator, verifier, reviewer banding, dan reserve harus memakai alamat yang berbeda. [Anchor PDA](https://www.anchor-lang.com/docs/basics/pda) · [Transfer SPL melalui Anchor](https://www.anchor-lang.com/docs/tokens/basics/transfer-tokens)

## Tenggat dan finalisasi pool

**Keputusan:** Bekukan pool setelah enrollment tutup dan semua commitment settled. Jika waktu chain mencapai `pool_finalize_deadline_at` dan masih ada commitment terbuka, proses sisa commitment melalui jalur permissionless. Pause saja tidak memenuhi syarat tutup enrollment karena operator masih bisa membuka enrollment kembali.

Tetapkan deadline pool pada atau setelah waktu tutup maksimum review awal, pengajuan banding, dan review banding. Gunakan batas konservatif berikut dengan penjumlahan yang diperiksa.

```text
latest_review_end = course_deadline
                  + review_seconds
                  + appeal_seconds
                  + appeal_review_seconds

pool_finalize_deadline_at >= latest_review_end
```

Tambahan waktu settlement dapat diatur per cohort. Gunakan default pada bagian konfigurasi.

1. Saat hasil pertama kali menjadi `FINAL / PASS`, program menambah stake peserta ke bobot lulus. Ini berlaku untuk putusan awal dan putusan banding. Bobot bertambah sekali per commitment, termasuk ketika refund pokoknya masih tertunda.
2. Settlement FAIL memasukkan slash ke vault bonus dan menambah saldo slash yang tercatat. Ini juga berlaku untuk settlement setelah deadline selama pool masih terbuka. Refund pokok tetap mengikuti hasil final.
3. Setelah deadline, selesaikan commitment tersisa menurut state dan aturan waktunya. Finalisasikan FAIL yang tidak diajukan banding. Picu timeout untuk review awal atau review banding yang sudah lewat batas. Kirim refund atau slash yang sudah final melalui settlement biasa. Jalur tersebut juga bisa dipakai lebih awal jika masing-masing tenggatnya sudah tercapai.
4. Saat pool dibekukan, semua commitment sudah settled. Program menetapkan bobot lulus, saldo slash yang dihitung, fee, dan anggaran bonus. Simpan `snapshot_at` dari waktu chain dan `claim_deadline_at` dari waktu snapshot ditambah durasi klaim dengan penjumlahan yang diperiksa. Program memakai snapshot ini untuk semua klaim.

Jika `enrollment_count == 0`, cohort dapat finalisasi dan menutup pool setelah `enrollment_closes_at`. Bobot, slash, fee, dan bonus yang tercatat semuanya nol. Kedua instruksi tetap bisa selesai tanpa transfer token atau pembagian dengan nol.

Semua slash yang diselesaikan masuk ke perhitungan bonus, termasuk setelah deadline. Waktu klaim bergantung pada settlement terakhir. App menampilkan bahwa pool masih menunggu settlement sampai snapshot tersedia. Setelah deadline pool, jalur v2 hanya memakai finalisasi dan timeout sesuai state untuk commitment yang masih terbuka. Operator dapat membatalkan insiden melalui `cancel_incident_v2` sebelum deadline tersebut.

## Instruksi dan otorisasi

| Instruksi usulan | Pemanggil | Efek |
| --- | --- | --- |
| `initialize_cohort_v2` | Operator yang berwenang | Membuat policy v2, state enrollment, pool, dan vault bonus. Program memeriksa cap protokol, tenggat, mint, dan pemisahan alamat. |
| `record_pass_v2` dan `resolve_appeal_v2` | Verifier dan reviewer banding sesuai role | Menetapkan hasil dengan aturan v1.1. Transisi ke hasil final PASS menambah bobot peserta satu kali. Hasil lain tidak menambah bobot. |
| `settle_commitment_v2` | Peserta atau relayer | Menyelesaikan pokok satu kali. Jika ada slash, program mengirimnya ke vault bonus. Transfer dan pencatatan harus atomik. |
| `finalize_bonus_pool_v2` | Siapa pun | Memeriksa syarat finalisasi dan membekukan snapshot sekali. Instruksi ini tidak membutuhkan seluruh wallet untuk menandatangani. |
| `claim_bonus_v2` | Peserta yang lulus atau relayer yang membayar gas | Setelah commitment peserta settled dengan hasil PASS, kirim bonus ke ATA peserta. Buat bukti klaim dan catat nominal dalam transaksi yang sama. Program menolak klaim berulang dan klaim yang sudah lewat tenggat. |
| `close_bonus_pool_v2` | Siapa pun | Pada atau setelah tenggat klaim, bayar fee yang dicadangkan ke tujuan fee dan kirim sisa dana ke reserve satu kali. Jika peserta lulus nol atau anggaran bonus nol, penutupan bisa langsung berjalan sesudah snapshot dibuat. |
| `cancel_incident_v2` | Operator sesuai policy | Berlaku sebelum deadline pool. Sertakan reason hash dan emit event yang mengaitkan hash dengan commitment. Alasan rinci tetap berada di catatan operasi di luar chain. |

Instruksi lain seperti permit, lock, mundur, appeal, finalisasi tanpa banding, dan timeout tetap memeriksa role serta tenggat yang sama pada policy v2. Nama instruksi dan susunan akun di tabel adalah proposal. IDL hasil build menjadi kontrak transaksi setelah disetujui.

## Perhitungan dan rekonsiliasi

Default usulan v1.2 adalah `bonus_cap_bps = 2000` dan `protocol_fee_bps = 0`. Validasi kedua nilai dalam rentang 0 sampai 10.000 bps. Hitung dengan integer dan perkalian `u128` yang diperiksa. Bulatkan ke bawah pada tiap pembagian.

```text
fee = floor(slash_tercatat × protocol_fee_bps / 10_000)
anggaran_bonus = slash_tercatat - fee
bobot_lulus = jumlah stake dari commitment dengan hasil final PASS
bonus_peserta = min(
  floor(anggaran_bonus × stake_peserta / bobot_lulus),
  floor(stake_peserta × bonus_cap_bps / 10_000)
)
```

Jika bobot lulus nol, bonus nol dan anggaran bonus masuk reserve. Jika cap membatasi sebagian klaim, kelebihan tidak dibagi ulang. Kelebihan cap, sisa pembulatan, dan bonus yang tidak diklaim masuk reserve saat pool ditutup. Fee yang ditetapkan dari snapshot disisihkan dari anggaran bonus dan dibayar sekali.

Contoh dengan dua peserta lulus berpokok 20 masing-masing dan satu peserta gagal dengan slash 10. Dengan fee nol dan cap 20%, masing-masing peserta lulus mendapat bagian awal 5, lalu dibatasi menjadi **4**. Setelah kedua klaim, **2** masuk reserve. Setiap peserta lulus menerima pokok **20** terpisah dari bonus **4**.

```text
Per commitment    pokok = refund + slash
Pool yang ditutup slash_tercatat = fee + bonus_dibayar + reserve_dari_pool
Seluruh cohort    slash_final = slash_tercatat setelah semua commitment settled
```

Terapkan `slash_bps <= max_slash_bps < 10_000` pada waktu policy dibuat. Perubahan cap protokol berlaku untuk cohort baru. Transfer langsung ke vault di luar settlement tidak menambah `slash_recorded`, fee, atau anggaran bonus. Sisakan token di luar pembukuan itu di vault, termasuk setelah status pool `CLOSED`. Penutupan pool menyelesaikan saldo yang tercatat dan tidak perlu menutup akun token vault.

## Default konfigurasi

| Parameter | Default dan aturan |
| --- | --- |
| `max_slash_bps` | `5000` (50%) untuk konfigurasi awal. Authority protokol dapat mengubah cap untuk cohort baru. |
| Authority protokol Devnet | Upgrade authority Devnet saat ini, `3CmCSDoRZqJYQHkRpB9m6YQYWikxNRWc5NrcHUQT2c1G`. Gunakan multisig sebelum mainnet. |
| Reserve dan tujuan fee | Reserve memakai alamat Devnet khusus. Jika `protocol_fee_bps == 0`, `fee_destination` tidak diperlukan. Jika nilainya positif, wajib isi alamat fee khusus yang berbeda dari reserve. Program menolak alamat pool sendiri untuk kedua tujuan. Keypair tujuan tetap di luar Git. |
| Tambahan waktu settlement | Konfigurabel per cohort. Gunakan `86_400` detik (24 jam) setelah `latest_review_end` untuk cohort standar dan `90` detik untuk dry run singkat. |
| `claim_duration_seconds` | `604_800` detik (7 hari) untuk cohort standar dan `180` detik untuk dry run singkat. Mulai dari `snapshot_at`. |

## Yang dibaca dan ditampilkan app

- Untuk policy v1.1, tampilan menggunakan alur lama. Untuk policy v2, app menampilkan refund pokok dan bonus sebagai dua jumlah yang berbeda.
- Sebelum pool final, app menampilkan bahwa jumlah bonus belum ditentukan. Setelah snapshot tersedia, app menampilkan jumlah klaim peserta, tenggat, dan status klaim. Baca `snapshot_at` dan `claim_deadline_at` langsung dari akun pool.
- Worker boleh membayar gas klaim ke ATA yang sudah ditentukan. Peserta tetap bisa klaim langsung saat worker berhenti. Status selesai hanya muncul setelah konfirmasi chain.
- Arya dan Rakha menyetujui field API serta perubahan tipe sebelum memperbarui OpenAPI dan IDL. Saldo dan status bonus berasal dari chain.

## Bukti sebelum integrasi

| Skenario | Bukti yang diperlukan |
| --- | --- |
| Semua settled lebih cepat | Finalisasi ditolak saat enrollment masih terbuka. Setelah enrollment tutup dan semuanya settled, snapshot dibekukan sekali. |
| Enrollment nol | Setelah enrollment tutup, pool bisa finalisasi dan ditutup dengan saldo tercatat nol, tanpa transfer atau pembagian dengan nol. |
| Deadline tiba dan masih ada settlement tertunda | Pool tetap terbuka. Finalisasi tanpa banding atau timeout mengikuti state. Slash yang diselesaikan menyusul masuk vault. Program membekukan snapshot setelah commitment terakhir settled. |
| Dua lulus, satu gagal | Slash 10 menghasilkan bonus 4 + 4 dan reserve 2 pada fee 0. Pokok dan bonus tetap tercatat terpisah. |
| Semua lulus, semua gagal, dan pembulatan | Tidak ada pembagian dengan nol. Saldo reserve, fee, dan bonus sesuai rumus. |
| Token di luar pembukuan | Transfer langsung ke vault tidak mengubah anggaran bonus atau fee dan tetap tertahan ketika pool ditutup. |
| Replay, batas waktu, dan role salah | Klaim ulang ditolak. Klaim tepat pada tenggat ditolak. Akun pool cohort lain, mint salah, ATA salah, signer salah, dan slash melebihi cap ditolak. |
| Kompatibilitas dan recovery | Cohort v1.1 tetap dapat settle sesuai policy lama. Jalur v2 tetap bisa klaim saat worker berhenti. |

Jalankan tes Anchor dan validator lokal pada kasus di atas. Setelah integrasi siap, jalankan satu cohort kecil di Devnet untuk jalur slash, pool, klaim, dan reserve. Bukti A5 v1.1 tetap digunakan untuk versi lama. [Rencana uji v1.2](lock-in-plan-v1.2.md#batch-5--verifikasi-perubahan-di-devnet)

## Yang perlu direview sebelum implementasi

Arya dan Rakha mereview layout akun, instruksi, bentuk data bonus yang dibaca app, dan default konfigurasi di atas. Saat menyiapkan cohort uji, isi alamat reserve dan alamat fee jika fee aktif.

## Handoff program ke app

- Baca tipe akun policy terlebih dahulu. Gunakan instruksi yang sudah ada untuk `CohortPolicy`. Gunakan instruksi dengan akhiran `_v2` untuk `CohortPolicyV2`, termasuk aksi learner, putusan verifier, pause, dan settlement.
- Siapkan konfigurasi protokol dengan `initialize_protocol_config` sebelum membuat cohort v2. Signer inisialisasi harus cocok dengan upgrade authority pada ProgramData. `update_protocol_config` mengubah cap untuk cohort yang akan dibuat.
- Gunakan `bonus_pool` dengan seed `["bonus_pool", policy]`. Vault-nya adalah ATA untuk PDA tersebut dan mint policy. Inisialisasi menerima ATA kanonik yang sudah dibuat. Bukti klaim memakai seed `["bonus_claim", bonus_pool, commitment]`.
- `claim_bonus_v2` menerima payer yang menanggung biaya transaksi. Destination tetap ATA learner dari commitment. Saat menutup pool, siapkan ATA reserve atau fee jika jumlah kiriman ke tujuan itu positif.
- Gunakan [IDL](../contracts/anchor/lock_in.json) dan [tipe TypeScript](../contracts/anchor/lock_in.ts) dari build yang sama. Jalankan `npm run program:check`, `npm run program:build`, dan `npm run program:test` untuk memeriksa jalur program secara lokal sebelum integrasi.
