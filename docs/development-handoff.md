# Lock-In Development Handoff

Tahap A siap dimulai. Handoff ini memasangkan keputusan di [Lock-In Final Plan v1.1](lock-in-final-plan-v1.1.md) dengan pembagian pekerjaan untuk dua orang, kontrak integrasi, backlog awal, dan panduan setup repository. Gunakan [kontrak HTTP Tahap A](../contracts/lock-in-phase-a.openapi.yaml) sebagai lampiran yang dapat langsung disalin ke repo.

## 1. Hasil yang harus dicapai

Bangun satu alur B2C di Solana devnet. Learner undangan membuka course dasar Solana yang dikurasi tim, menghubungkan wallet, membaca aturan, mengunci USDC tes, mengerjakan quiz dan menyertakan artefak bila diminta, lalu melihat hasil dan penyelesaian dana. Tim dapat menguji banding tanpa mempertaruhkan uang nyata.

**Demo integrasi pertama** mencakup hasil lulus, gagal setelah tenggat banding, dan gagal yang diajukan banding lalu berubah menjadi lulus. Sesudah demo itu, selesaikan jalur timeout, mundur, dan recovery sebelum merekrut cohort devnet. Secara paralel, jalankan validasi manual dan uji kemauan membayar.

**Batas tahap.** Satu cohort, satu course, satu harga free + stake, satu mint uji, dan satu aturan slash. Fitur berbayar, mainnet, pooled reward, fee slash, B2B eksternal, on-ramp, zkTLS, dan credential publik mengikuti tahapan di Final Plan. Keputusan bisnis dan hukum untuk uang nyata tetap terbuka.

## 2. Keputusan kerja untuk dua orang

| Penanggung jawab | Milik utama | Serah terima |
| --- | --- | --- |
| **A — Protocol & settlement** | Program Solana, account dan instruksi, test mint, kewenangan operator, pengujian saldo dan waktu, serta skrip operasi devnet. | Anchor IDL dan tipe hasil build, daftar program/mint devnet, fixture transaksi dan akun uji, cara seed satu cohort, serta bukti settlement. |
| **B — App B2C & pilot** | Web app English-first, wallet dan sesi, course dan rubrik, API privat, penyimpanan bukti, dashboard, reminder, serta pencatatan validasi. | UI dan API yang lolos kontrak, alur demo learner, dan ringkasan peserta, completion, drop-off, serta minat membayar. |
| **A + B — Integrasi** | Sepakati perubahan kontrak, jalankan demo, audit saldo uji, dan putuskan kelanjutan. | Satu PR integrasi atau PR kecil berurutan, checklist penerimaan, dan keputusan yang dicatat di issue. |

**Default teknis handoff.** Jika repo sudah punya fondasi yang cocok, pakai fondasi itu. Untuk repo kosong, gunakan satu monorepo, Rust + Anchor untuk program, satu app Next.js/TypeScript dengan route handler untuk API privat, dan PostgreSQL untuk sesi, submission, keputusan, dan pekerjaan sinkronisasi. Simpan course dan soal awal sebagai konten yang diberi versi di repo. Pakai satu command operasi di sisi server untuk menerbitkan putusan yang tercatat dan menangani kasus yang perlu review manusia. Untuk tahap ini, operator bisa menjalankannya dari CLI dengan kunci reviewer yang berwenang. Pin toolchain dan dependensi setelah build program dan TypeScript client kompatibel. Gunakan IDL hasil build sebagai kontrak program untuk app. [Anchor IDL](https://www.anchor-lang.com/docs/basics/idl)

## 3. Parameter pilot

| Parameter | Default kerja Tahap A |
| --- | --- |
| Cohort | Satu course pendek, durasi usulan 14 hari. Waktu buka, tutup enrollment, dan deadline course diisi saat membuat cohort. |
| Eligibility | Undangan tertutup. Satu wallet per undangan dan satu commitment per wallet per cohort. Usulan 20–30 undangan untuk validasi. |
| Dana | 20 token tes dengan 6 desimal per learner. Simpan sebagai `20000000` unit terkecil. Slash kegagalan final 5.000 basis points. Fee dan bonus nol. |
| Penerima slash | Wallet simulasi yang ditetapkan saat policy dibuat. Akun penerima diturunkan dari wallet dan mint yang sama. |
| Penilaian | Satu rubric versi tetap, satu retake sebelum batas submission, nol grace pass. Bantuan AI boleh untuk artefak, sesuai kriteria yang diumumkan. |
| Tenggat | Maksimum 48 jam untuk hasil awal, 72 jam untuk mengajukan banding, dan 72 jam untuk putusan banding. Gunakan waktu singkat hanya di fixture pengujian. |

Gunakan mint tes yang secara eksplisit disetujui untuk devnet. Label UI **Test USDC · Devnet**. Catat alamat mint dan program devnet sebagai konfigurasi publik repo ketika sudah tersedia. Nilai port, nama repo, alamat program/mint, tanggal cohort, dan nama dua penanggung jawab diisi saat bootstrap. Ketentuan di tabel adalah default implementasi uji.

## 4. Sumber kebenaran dan kontrak program

- **Program Solana** menentukan saldo, state escrow, wallet penerima, timestamp transisi, dan apakah tindakan final bisa dijalankan. Gunakan waktu program untuk perbandingan tenggat on-chain.
- **Database app** menyimpan undangan, sesi, course, bukti dan receipt submission, log keputusan, serta notifikasi dan tugas sinkronisasi. Hasil dari API adalah tampilan data program dan data privat dari aplikasi. UI tidak menampilkan pembayaran berhasil sebelum settlement terverifikasi.
- **Kontrak HTTP** dimulai dari lampiran OpenAPI dan masuk ke `contracts/lock-in-phase-a.openapi.yaml`. B mengelola provider. A meninjau field chain dan perubahan state. Buat tipe serta fixture app dari kontrak yang sama. Versi endpoint `/v1` mempertahankan arti field dan enum yang sudah diterbitkan. [OpenAPI 3.1](https://spec.openapis.org/oas/v3.1)
- **Kontrak transaksi** adalah IDL hasil build milik A. App dan skrip membaca tipe dari IDL atau client yang dihasilkan. Kode app tidak menghitung slash final dari input UI.

### Data minimum on-chain

| Record | Field |
| --- | --- |
| `CohortPolicy` | ID cohort, mint dan token program, pokok, tarif slash, tujuan slash, window enrollment dan deadline course, durasi review dan banding, cap enrollment, versi rubrik, otorisasi enrollment, signer verifier dan reviewer banding. Snapshot policy setelah enrollment dibuka. Flag pause enrollment dikelola terpisah. |
| `EnrollmentPermit` | Cohort + wallet. Operator memberikan izin sebelum deposit. Pakai akun program yang deterministik untuk lookup dan verifikasi izin. |
| `Commitment` | Cohort, wallet learner, state, waktu lock dan mundur bila ada, waktu review/tenggat yang relevan, outcome, saldo refund/slash yang ditetapkan saat final, dan penanda settlement. Satu alamat deterministik untuk pasangan cohort/wallet. |
| Vault | Satu token account escrow per commitment. Program menjaga otoritas transfer. Refund dikunci ke akun token wallet learner untuk mint yang sama, slash ke akun token tujuan policy. |

Program memakai state `ACTIVE`, `PROVISIONAL_FAIL`, `APPEALED`, `FINAL`, dan `SETTLED`. Outcome `PASS`, `FAIL`, atau `CANCELLED` hanya ada di `FINAL` dan `SETTLED`. Saat status belum final, UI menampilkan preview refund/slash dari policy. Untuk mint yang sama, akun token tujuan dapat diturunkan kembali dari wallet bila perlu pemulihan. [Solana token accounts](https://solana.com/developers/docs/tokens/basics/create-token-account)

### Tindakan dan otorisasi

| Tindakan | Pelaksana | Syarat dan hasil |
| --- | --- | --- |
| `openCommitment` | Learner, tanda tangan wallet | Enrollment terbuka, permit valid, mint benar, cap belum tercapai. Transfer pokok dan buat `ACTIVE` atomik. Pengulangan untuk pasangan cohort/wallet yang sudah ada ditolak. |
| `requestWithdrawal` | Learner | Hanya `ACTIVE` dan sebelum deadline. Tetapkan waktu mundur sekali. Status tetap `ACTIVE` sampai hasil, dengan cutoff submission dipercepat. |
| `recordPass` | Verifier | `ACTIVE`, hasil memenuhi rubrik dari bukti yang diterima sebelum cutoff, dan masih di dalam waktu review. Jadikan `FINAL / PASS`. Bisa sebelum deadline. |
| `recordProvisionalFail` | Verifier | `ACTIVE`, cutoff sudah tiba, review masih valid, dan alasan sudah tersedia di app. Jadikan `PROVISIONAL_FAIL` dan mulai jendela banding lewat waktu transaksi. |
| `appeal` | Learner | Hanya `PROVISIONAL_FAIL` sebelum tenggat banding. Jadikan `APPEALED`. Simpan bukti opsional di kanal dukungan privat setelah transaksi. Banding tetap tercatat walau API sedang gagal. |
| `finalizeUnappealedFail` | Siapa pun | Setelah tenggat banding untuk `PROVISIONAL_FAIL`. Jadikan `FINAL / FAIL`. |
| `resolveAppeal` | Reviewer banding | `APPEALED`, sebelum tenggat putusan. Reviewer beda dari pemeriksa awal. Tetapkan `FINAL / PASS`, `FAIL`, atau `CANCELLED` dengan alasan yang dicatat. |
| `cancelTimedOut` | Siapa pun | `ACTIVE` setelah tenggat review atau `APPEALED` setelah tenggat putusan. Jadikan `FINAL / CANCELLED`. |
| `cancelIncident` | Operator yang berwenang | Commitment masih terbuka dan insiden tercatat. Jadikan `FINAL / CANCELLED` dengan refund penuh ke learner. |
| `settleCommitment` | Siapa pun, termasuk relayer dan learner | Hanya `FINAL`. Transfer refund/slash ke tujuan tetap, lalu tulis `SETTLED` dalam transaksi yang sama. `SETTLED` selalu menolak settlement ulang. |

**Batas waktu.** Cutoff submission adalah deadline atau waktu mundur yang tervalidasi di chain, mana yang lebih awal. Waktu receipt harus **kurang dari** cutoff, dengan presisi detik UTC untuk evaluasi. Submission yang masuk di detik yang sama dengan cutoff dinilai lewat. Program menerima hasil awal selama waktunya **kurang dari** cutoff + 48 jam. Pada atau setelah batas itu, timeout dapat memberi refund penuh. Aturan `<` untuk tindakan dan `>=` untuk finalisasi atau timeout juga berlaku pada kedua window 72 jam. Mulai banding dari waktu transaksi hasil gagal. Sebelum menandatanganinya, operator memastikan alasan tersedia untuk learner di dashboard. Jika gangguan app menghalangi akses, gunakan jalur pembatalan insiden selama commitment masih terbuka.

**Saldo dan recovery.** `slash = floor(principal × slashBps / 10000)` untuk `FAIL`. `refund = principal − slash`. `PASS` dan `CANCELLED` mengembalikan seluruh pokok. Hitung dengan integer, pakai perantara yang cukup lebar, dan periksa batas hasil. UI memproses jumlah sebagai string desimal integer atau `bigint`. Rekonsiliasi pokok yang tercatat, bukan saldo vault mentah bila ada transfer token langsung yang tidak terkait deposit. Pause menghalangi pembukaan commitment baru. Review, banding, timeout, dan settlement tetap bisa berjalan. Jalur klaim manual memakai instruksi settlement yang sama. Saat akun token tujuan belum tersedia, pihak pengirim transaksi dapat menyiapkannya, lalu mengulang settlement. [Solana transaction structure](https://solana.com/developers/docs/core/transactions/transaction-structure)

## 5. Kontrak app dan alur operasi

| Permukaan | Cara kerja |
| --- | --- |
| `GET /v1/course` | Course dan cohort yang sedang dipublikasikan beserta rubric, preview saldo, dan data on-chain yang boleh dilihat publik. |
| `POST /v1/auth/challenge` dan `POST /v1/auth/session` | Challenge wallet sekali pakai, usulan TTL 5 menit, terikat ke origin, wallet, dan lingkungan devnet. Verifikasi tanda tangan atas pesan yang persis diterbitkan. Konsumsi challenge ketika sesi dibuat. Gunakan cookie sesi server, HttpOnly, SameSite, Secure saat HTTPS. Untuk request perubahan dari browser, verifikasi origin. |
| `GET /v1/me/commitment` | Eligibility, commitment bila sudah teramati di chain, alasan hasil dari app bila relevan, waktu, dan sisa kesempatan submit. Kembalikan `null` bila chain berhasil dicek dan commitment memang belum ada. Jika sumber chain gagal, gunakan status error, jangan mengganti data dengan `null`. |
| `POST /v1/me/submissions` | Satu submission berisi jawaban quiz dan, jika diwajibkan rubrik, tautan artefak HTTPS. Server membuat receipt dan waktu. Browser tidak mengirim nilai, keputusan, atau timestamp. Tinjau artefak secara manual di pilot. |
| Instruksi dari wallet | Open, mundur, banding, finalisasi yang tersedia, timeout, dan klaim manual memakai Anchor IDL. App menampilkan fase konfirmasi hingga transaksi terlihat di sumber chain. |
| Operasi verifier | Agent/operator memakai data privat, memeriksa receipt dan versi rubric, lalu mengirim tindakan verifier melalui CLI server. Simpan alasan dan siapa yang memeriksa sebelum tindakan dipublikasikan. Hubungkan keputusan dengan signature transaksi setelah terverifikasi. |

- **Submission.** Backend cek wallet dan policy di chain sebelum menerima bukti, lalu memakai receipt server sebagai waktu masuk. Tinjau ulang cutoff chain saat menerbitkan hasil agar request yang balapan dengan mundur dinilai konsisten. Lock jumlah attempt secara atomik di database. Satu attempt awal dan satu retake. Usulan retake terbuka setelah attempt pertama gagal dalam pemeriksaan rubric dan sebelum cutoff. Header `Idempotency-Key` berlaku per commitment. Replay dengan isi sama mengembalikan receipt awal. Isi berbeda untuk key yang sama mengembalikan konflik. App mempertahankan key ketika mengulang request yang sama.
- **Sinkronisasi.** Poll daftar kecil wallet undangan dan commitment terkait. Penyegaran saat membuka dashboard dan setelah transaksi cukup untuk demo. Tambahkan satu worker berkala untuk memantau batas waktu dan menjalankan settlement otomatis. Rekonsiliasi rekening berdasarkan data chain yang sudah final. Saat klien baru mengirim transaksi, tampilkan status lokal menunggu, lalu baca ulang API. Worker dapat diulang dan mencatat kegagalan beserta signature bila ada. Jalur manual harus tetap bisa dipakai saat worker offline.
- **Privasi.** Simpan skor, jawaban, tautan artefak, alasan reviewer, data undangan, dan bukti banding off-chain dengan akses terbatas. Log publik mengikuti transaksi dan state yang memang dibutuhkan escrow. App menjelaskan bahwa pola settlement bisa mengungkap hasil melalui wallet.

## 6. Bootstrap repo dan project management

Di sesi berikutnya, buka folder repo yang memang akan dipakai. Periksa status kerja dan konvensinya sebelum membuat folder. Jika repo kosong, pakai struktur sempit ini dan biarkan layout tooling mengikuti Anchor serta app yang dipilih. Setelah menyalin tiga file, sesuaikan tautan relatif di handoff dengan lokasi baru.

```text
README.md                 cara setup, demo, dan rujukan dokumen
docs/
  lock-in-final-plan-v1.1.md
  development-handoff.md
contracts/
  lock-in-phase-a.openapi.yaml
apps/web/                 app B2C, route API, worker dan CLI ops
programs/lock-in/          program escrow Anchor
```

**Tracker.** Jika repo memakai GitHub, gunakan Issues untuk setiap pekerjaan dan satu Project dengan status **Backlog → Ready → In progress → Review → Done**. Jika tracker sudah ada, pakai tracker itu. Untuk bootstrap lokal tanpa akses tracker, pakai satu file `docs/backlog.md` sementara, lalu pindahkan isinya ketika tracker tersedia. Issue memuat pemilik, hasil yang diharapkan, acceptance criteria, dependensi, dan tautan PR/demo. Handoff ini hanya menjadi sumber backlog awal. Setelah issue dibuat, status terkini mengikuti tracker.

**Kerja bersama.** Gunakan branch pendek per issue. Perubahan kontrak HTTP atau IDL dibahas berdua dan disepakati sebelum app dan program mengandalkannya. Jika repo baru, PR pertama cukup menyiapkan struktur, lint/build minimum, file contoh konfigurasi tanpa secret, perintah validasi kontrak, dan fixture bersama. Setup repo bisa dimulai dari handoff ini. Aktivasi layanan eksternal, pembuatan repo remote, dan pengisian tracker mengikuti akses dan arahan yang tersedia di sesi baru.

### Backlog awal

ID di bawah adalah label kerja untuk bootstrap. Tautkan dengan nomor issue aktual ketika tracker dibuat.

| ID | Pemilik | Pekerjaan | Dependensi dan bukti selesai |
| --- | --- | --- | --- |
| A0 | A + B | Bootstrap repo dan tracker, pilih wallet dan lingkungan uji, adopsi OpenAPI serta rencana IDL. | Kedua orang bisa menjalankan repo dan memvalidasi fixture; owner issue dan akses sudah tercatat. |
| A1 | A | Registry, permit, mint uji, escrow lock, dan settlement lulus. | A0. Salah mint, enrollment dobel, dan bayar ulang ditolak. IDL dan fixture dibagikan. |
| A2 | A | Jalur gagal, mundur, banding, timeout, pause, dan refund penuh. | A1. Tes persis di batas waktu, reviewer salah, relayer offline, tujuan transfer tetap, dan konservasi saldo. |
| A3 | B | Course dan rubric, dashboard English-first, layar rules, mock wallet/escrow. | A0. UI bisa mendemokan lock, progres, lulus, gagal, dan banding dengan fixture dari kontrak. Bisa dikerjakan paralel A1. |
| A4 | B | Sesi wallet, submission dan retake, koneksi IDL, dashboard status dan reminder. | Mulai dari A0 dan A3; transaksi nyata menunggu IDL A1/A2. Uji kontrak provider, idempotensi, dan submission terlambat. |
| A5 | A + B | Integrasi devnet dan dry run operator. | A1–A4. Demo lulus, gagal dan banding, lalu timeout/withdrawal/recovery. Catat hasil transaksi dan periksa saldo. |
| A6 | B, dibantu A | Pilot manual dan evaluasi produk/bisnis. | Rekrut dan uji pemahaman aturan sejak A0. Cohort devnet menunggu A5. Laporkan hasil per undangan dan per peserta. |

## 7. Penerimaan sprint dan validasi

### Demo pertama

- **Lulus** — Lock 20 token tes, terbitkan `PASS`, settle, dan buktikan learner menerima 20.
- **Gagal** — Terbitkan hasil sementara dengan alasan. Buktikan settlement ditolak selama window banding. Setelah window tutup, finalisasi dan cek 10 kembali, 10 ke tujuan simulasi.
- **Banding** — Learner mengajukan banding sebelum batas. Reviewer kedua mengubah hasil menjadi `PASS`. Buktikan 20 kembali dan settlement ulang tidak memindahkan token.

### Sebelum cohort devnet

- Uji mundur dengan dan tanpa bukti lulus, timeout review, timeout banding, salah mint, wallet salah, reviewer salah, dan race tepat di batas waktu.
- Matikan relayer saat hasil final. Buktikan klaim manual berhasil walau enrollment dipause dan akun token tujuan perlu dibuat ulang.
- Cocokkan saldo awal, deposit, refund, dan slash. Buktikan lampiran OpenAPI, mock, dan response provider memakai kontrak yang sama, termasuk error dan nullable field.
- Tunjukkan rules dan rubrik ke calon learner. Catat apakah mereka memahami kapan uang tes kembali dan apa yang terjadi saat gagal. Tetapkan penanggung jawab review dan support.

### Metrik pilot

Ajak 20–30 orang. Usulkan ambang awal 30% aktivasi dari orang yang **ditawari** alur commitment. Simpan jumlah undangan, penerimaan, lock, submission, lulus, mundur, banding, pemakaian ulang yang diminati, dan alasan berhenti. Jika memungkinkan, acak penawaran alur dengan dan tanpa commitment menggunakan course serta deadline yang sama. Laporkan completion per undangan dan per peserta aktif, plus ukuran tiap kelompok.

Uji satu penawaran berbayar yang menyebut harga, pihak pembayar, dan manfaat. Catat biaya mentor, support, transaksi, serta waktu kedua orang. Devnet menguji alur dan memberi sinyal adopsi. Pengaruh kehilangan uang sungguhan baru dapat diuji dalam mode yang sudah lolos gate Final Plan §12.

## 8. Prompt untuk sesi Codex baru

```text
Saya membuka repo Lock-In untuk dikerjakan dua orang. Gunakan Lock-In Final Plan v1.1, Lock-In Development Handoff, dan lock-in-phase-a.openapi.yaml sebagai konteks. Inspeksi repo dan konvensi yang ada, lalu kerjakan A0. Jika repo kosong, gunakan struktur monorepo dan default teknis yang dicatat di handoff. Masukkan dokumen dan kontrak ke lokasi yang sesuai. Siapkan validasi kontrak serta fixture bersama agar pekerjaan program dan app dapat dimulai paralel. Atur backlog A0–A6 di tracker yang tersedia dan saya izinkan; jika belum ada akses, buat backlog lokal siap dipindahkan. Jika repo atau tracker memiliki pola yang sudah berjalan, gunakan pola itu.

Laporkan target repo yang diperiksa, perubahan yang dibuat, cara menjalankan cek, serta issue Ready untuk masing-masing orang. Penamaan pemilik boleh memakai A/B sampai kami mengisi nama. Tahap ini hanya simulasi/devnet dan setup lokal. Ikuti Final Plan untuk setiap gate uang nyata atau fitur lanjutan.
```
