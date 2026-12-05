# Lock-In PRD — Tahap A

## Tujuan dan pengguna

Lock-In membantu learner Web3 menuntaskan course lewat komitmen dengan rubrik, tenggat, dan konsekuensi yang jelas sejak awal. App B2C English-first menjadi pengguna pertama protocol escrow Lock-In. Pilot menguji apakah calon learner memahami aturan, memilih mengunci token tes, dan menyelesaikan course, serta apakah ada calon pembayar untuk penawaran yang terpisah.

Pilot menargetkan 20–30 undangan dari satu komunitas Web3 yang bisa dijangkau tim. Learner menggunakan wallet Solana sendiri. Verifier menilai hasil awal, reviewer berbeda menangani banding, dan operator mengelola cohort serta rekonsiliasi.

## Scope pilot

- Satu cohort undangan, satu course dasar Solana/Anchor yang dikurasi tim, durasi usulan 14 hari, dan satu versi rubrik yang berlaku sejak enrollment.
- Mode free + stake di Solana Devnet, dengan label **Test USDC · Devnet**. Default pilot adalah 20 token tes berdesimal 6 per learner, 50% slash untuk gagal final, satu retake sebelum cutoff, dan nol grace pass, fee slash, atau bonus. Alamat penerima slash simulasi terkunci dalam policy.
- Course, rules, practice quiz atau contoh soal, progres, reminder, submission, review, banding, dan settlement. Bukti berupa jawaban quiz serta tautan artefak HTTPS saat rubrik memerlukannya. Artefak ditinjau manual untuk pilot.

## Alur dan kriteria penerimaan

| Tahap | Hasil yang bisa dibuktikan |
| --- | --- |
| Membaca rules dan lock | Learner melihat rubrik, pokok, refund dan slash untuk setiap hasil, tujuan slash, biaya jaringan, deadline lokal, retake, serta banding sebelum menandatangani. Satu wallet undangan memperoleh satu commitment per cohort dengan mint dan policy yang disetujui. App menunggu konfirmasi chain sebelum menampilkan lock berhasil. |
| Belajar dan submit | Dashboard menampilkan progres, cutoff, dan sisa attempt. Server mencatat receipt dan mengecek cutoff dari chain. Submission diterima jika waktunya lebih awal dari cutoff. Satu retake boleh diberikan sesuai rubrik. Replay dengan key dan isi yang sama mengembalikan receipt awal. Saat learner mundur, cutoff dipercepat dan bukti yang sudah masuk tetap dinilai. |
| Review dan banding | Bukti tepat waktu bisa menghasilkan lulus sebelum deadline. Gagal sementara diterbitkan paling awal saat cutoff dan hanya ketika alasan sudah bisa dibaca learner. Review awal punya window 48 jam sejak cutoff. Learner punya 72 jam sejak gagal sementara untuk banding. Reviewer berbeda punya 72 jam sejak pengajuan untuk memutuskan banding. Escrow tetap terkunci selama status sementara. |
| Settlement dan recovery | Lulus atau batal mengembalikan 20 token tes. Gagal final mengembalikan 10 dan mengirim 10 ke alamat simulasi. Timeout review atau banding dan pembatalan insiden yang sah memberi refund penuh. Klaim manual tetap tersedia saat relayer offline atau enrollment dipause. Tujuan transfer tetap dan settlement ulang ditolak. Dashboard menyatakan settlement selesai setelah verifikasi chain. |

Waktu program menentukan batas transisi. Tindakan sebelum tenggat memakai `<`, sedangkan timeout atau finalisasi tanpa banding memakai `>=`. Program menentukan saldo, state, tujuan transfer, dan hasil final. App menyimpan data undangan, sesi, jawaban, skor, artefak, alasan, dan bukti banding dengan akses terbatas. Rules menjelaskan bahwa pola settlement publik bisa mengungkap hasil terkait wallet.

## Bukti sebelum membuka cohort

1. Jalankan demo lulus, gagal tanpa banding, dan gagal yang berubah menjadi lulus setelah banding.
2. Uji mundur, kedua timeout, salah mint atau signer, duplikat lock dan settlement, serta batas waktu persis.
3. Rekonsiliasi deposit, refund, dan slash. Jalankan klaim manual saat relayer offline dan enrollment dipause, termasuk pembuatan ulang akun token tujuan bila perlu.
4. Cocokkan respons provider dan fixture dengan OpenAPI. Uji pemahaman rules dan tetapkan pemilik review serta dukungan sebelum menerima peserta devnet.

## Metrik dan keputusan

| Hipotesis | Pengukuran |
| --- | --- |
| Adopsi dan kepercayaan | Target usulan aktivasi ≥30% dari learner yang ditawari commitment. Catat undangan, penerimaan, lock, pemahaman rules, drop-off wallet, alasan penolakan, dan minat mengulang. |
| Completion | Catat submission, hasil, mundur, dan banding. Laporkan completion per undangan dan per peserta aktif, beserta ukuran sampel. Bila memungkinkan, acak penawaran course dengan dan tanpa commitment memakai rubrik, reminder, dan deadline yang sama. |
| Bisnis | Uji satu penawaran dengan harga, pihak pembayar, dan manfaat konkret. Catat biaya akuisisi, review, support, transaksi, dan waktu tim. Gunakan simulasi margin dengan pendapatan slash nol. |
| Operasi | Target nol selisih saldo, pembayaran ganda, dan dana macet pada pengujian. Catat waktu review, banding, dan settlement. |

Tahap A menjadi dasar keputusan untuk satu iterasi setelah E2E lulus dan hasil pilot mendukungnya. Devnet memberi bukti alur dan sinyal adopsi. Dampak kerugian finansial memerlukan pengujian tahap D dengan persetujuan mode dan versi program sesuai gate. Mode berbayar, B2B eksternal, pooled reward, fee slash, on-ramp, zkTLS, serta credential publik mengikuti tahapan dan keputusan masing-masing.

## Rujukan

- [Final Plan v1.1](lock-in-final-plan-v1.1.md), termasuk [gate uang nyata](lock-in-final-plan-v1.1.md#12-risiko-dan-legal) dan [kriteria tahap](lock-in-final-plan-v1.1.md#13-scope-mvp).
- [Development Handoff](development-handoff.md) untuk aturan operasi, batas waktu, dan pembagian pemilik.
- [OpenAPI](../contracts/lock-in-phase-a.openapi.yaml) untuk HTTP dan [backlog A0–A6](backlog.md) untuk penerimaan per pekerjaan.
