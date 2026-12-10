# Lock-In — Rencana development Phase B

Rakha dan Arya sepakat membagi development Phase B menjadi enam sprint dan mulai dari Sprint 1. Urutan fitur di bawah adalah usulan berdasarkan daftar kandidat sebelumnya. Setiap sprint punya hasil yang bisa diperiksa bersama. Durasi ditetapkan setelah cakupan sprint disetujui.

Gunakan dokumen ini sebagai handoff produk dan teknis. [Backlog Phase B](lock-in-phase-b-backlog.md) berisi pekerjaan per owner, status, dependensi, dan cek penerimaan. ID backlog lokal bisa dicantumkan di judul issue jika dipindah ke GitHub.

## Titik mulai dan batas

- Gunakan program v2, grading server, worker, dan halaman bukti lulus dari v1.2. [Rencana v1.2](lock-in-plan-v1.2.md) · [Bukti Devnet v1.2](lock-in-v1.2-batch5-devnet-evidence.md)
- Development dan demo memakai validator lokal atau Solana Devnet dengan wallet dan token tes. Pilot A6 serta login email dan embedded wallet ditunda.
- Uji internal memberi bukti teknis. Syarat kelulusan bisnis Tahap B adalah permintaan yang bisa ditindaklanjuti dan biaya operasi yang terukur. Integrasi mitra eksternal mengikuti Tahap C. Aktivasi dana nyata mengikuti Tahap D dan gate tambahan untuk pooled reward. [Final Plan §11–13](lock-in-final-plan-v1.1.md#11-integrasi-b2b)
- Sprint 1 memberi dasar untuk beberapa course. Sprint 3 dan 4 bisa memakai bukti kelulusan dan verifier yang sudah tersedia. Sprint 5 memakai riwayat PASS terverifikasi, sehingga demo bisa berjalan sebelum penerbitan SBT siap. Sprint 6 menunggu aturan dana disepakati.

## Handoff untuk Arya

Mulai dari [B1-02 — Course kedua dan alur learning path](lock-in-phase-b-backlog.md#b1-02--course-kedua-dan-alur-learning-path) dengan fixture. Rakha mulai dari [B1-01 — Kontrak learning path dan akses course](lock-in-phase-b-backlog.md#b1-01--kontrak-learning-path-dan-akses-course). Cocokkan bentuk respons dan arti status di awal. UI dapat dibangun dari fixture sambil Rakha menyiapkan evaluasi PASS di server. Setelah keduanya siap, sambungkan UI ke respons nyata dan jalankan demo dua wallet lewat app.

- **Target demo pertama:** satu wallet lulus Solana Foundations lalu masuk ke course kedua. Wallet lain masih terkunci dan mendapat penjelasan tentang prasyarat.
- **Acuan repo:** kode v1.2 berada di `main`. Laporan penutup v1.2 ada di [PR #25](https://github.com/Kurisu-Labs/lock-in/pull/25). Gunakan [DESIGN.md](../DESIGN.md) untuk keputusan tampilan dan copy.
- **Tanggung jawab:** Arya pegang katalog, materi, dan alur learner. Rakha pegang pemetaan policy, evaluasi akses, permit Devnet, dan verifikasi transaksi. Review silang untuk OpenAPI, perubahan akses, dan konfigurasi cohort.

## Baseline teknis

| Bagian | Implementasi sekarang | Implikasi Phase B |
| --- | --- | --- |
| Katalog dan materi | Katalog publik di [policy.ts](../apps/web/lib/policy.ts), halaman course di `apps/web/app/courses/[slug]/` | Tambahkan satu pasangan course dan satu path. Konten Course 2 yang dibatasi harus dilayani setelah pengecekan akses di server. |
| Konteks course | [config.ts](../apps/web/lib/server/config.ts) memilih satu course dan satu cohort default | Tambahkan pemetaan eksplisit untuk path. Ambil course dan policy dari konfigurasi server. Pertahankan arti default endpoint v1 yang sudah ada. |
| Identitas learner | Sesi wallet berasal dari signature Phantom dan cookie server | Pakai wallet dari sesi untuk akses Course 2. Tampilan browser boleh memilih course, tetapi server menentukan policy dan wallet yang diperiksa. |
| Sumber PASS | [pass-proof.ts](../apps/web/lib/server/pass-proof.ts) memeriksa program owner, PDA commitment, policy, dan status final | Gunakan sumber kelulusan yang sama. Ikat hasil ke wallet sesi dan policy Course 1 yang disetujui khusus untuk path. Status umum dari tautan bukti publik tidak memberi izin belajar. |
| Grading dan operasi | DB menyimpan submission, milestone, undangan, serta keputusan. Worker saat ini berjalan untuk cohort yang dikonfigurasi. | Sprint 1 menggunakan worker Course 1 yang ada. Jalankan Course 2 sebagai course pendek yang bisa dibuka dan dibaca setelah PASS. Settlement Course 2 baru masuk cakupan setelah flow dan rubric course itu disetujui. |
| Tipe dan kontrak | [OpenAPI v1](../contracts/lock-in-phase-a.openapi.yaml), fixture, dan tipe hasil generate | Tambahkan endpoint secara aditif. Ubah IDL hanya pada sprint dengan desain transaksi yang memerlukannya. |

## Sprint 1 — Learning path

**Closed.** See the [Sprint 1 closeout](lock-in-phase-b-sprint-1-closeout.md) for the evidence and the B1-05 manual test waiver.

**Hasil.** Learner yang memperoleh PASS di Solana Foundations bisa masuk ke course kedua dalam satu learning path internal.

- **Arya** menyiapkan satu course tes pendek dan halaman learning path. App menampilkan urutan course, progres, alasan akses terkunci, dan tindakan setelah Course 2 terbuka.
- **Rakha** menetapkan aturan akses di server. Cocokkan wallet dari sesi pengguna dengan PASS pada policy Course 1 yang disetujui. Kaitkan course, rubric, dan cohort dengan ID stabil. Operator bisa memberi permit Course 2 lewat alur internal setelah syarat diperiksa.
- **Bersama** gunakan mapping eksplisit untuk dua course dan cohort tes. App saat ini memilih satu course dan satu cohort dari konfigurasi, sehingga endpoint dan alur course lama perlu tetap bisa dipakai selama penambahan konteks course.

**Selesai saat** wallet yang sama dapat menyelesaikan Course 1 dan masuk Course 2 setelah PASS terkonfirmasi. Wallet aktif, gagal, atau dengan bukti milik wallet lain tetap tidak memenuhi syarat, termasuk bila membuka URL tujuan langsung. Akses course dan izin lock diuji terpisah. Demo mencakup alur Course 1 yang sudah ada.

### Kontrak yang diusulkan untuk Sprint 1

| Bagian | Usulan |
| --- | --- |
| Learning path | Satu path `solana-basics`. Langkah pertama Solana Foundations. Langkah kedua satu lab pendek, dengan slug usulan `solana-transaction-lab`. |
| Pemetaan | Registrasi server menghubungkan setiap langkah dengan `courseId`, `slug`, dan policy yang disetujui. Gunakan allowlist policy Course 1. Satu policy tes per course cukup untuk demo. |
| Progres pengguna | `GET /v1/learning-path` memakai sesi wallet dan respons privat `Cache-Control: no-store`. Respons berisi `pathId` dan `steps[]`, masing-masing dengan `courseId`, `slug`, `title`, dan `status`. Status `AVAILABLE` berarti learner memenuhi prasyarat. `LOCKED` berarti belum memenuhi. `PASSED` memerlukan hasil final PASS yang sudah terkonfirmasi. |
| Halaman Course 2 | Ringkasan course boleh tampil publik. `GET /v1/courses/{slug}/lab` mengirim isi lab setelah server memeriksa sesi dan PASS dari wallet yang sama pada policy prasyarat yang disetujui. B1-04 memuat materi live dari endpoint ini. Materi live disimpan di sisi server. |
| Respons akses | Sesi hilang mengembalikan 401 pada endpoint privat. Kegagalan RPC mengembalikan 503 dan UI memberi pilihan coba lagi. Jika prasyarat belum terpenuhi, progres menampilkan `LOCKED` dan endpoint lab mengembalikan 403. Slug lab yang tidak dikenal mengembalikan 404 setelah sesi diperiksa. Kedua endpoint privat memakai `Cache-Control: no-store`. |
| Permit | Status learning path mengatur akses di app. Jika demo dilanjutkan sampai lock di Course 2, operator hanya menerbitkan permit untuk wallet yang eligibility-nya telah diperiksa. Jalur permit memakai instruksi program yang sudah tersedia. |

Gunakan sumber status `FINAL/PASS` atau `SETTLED/PASS`. Dalam dua keadaan itu review sudah menghasilkan PASS. Pembayaran refund dan bonus memiliki state sendiri. Pemilihan slug dan bentuk respons di atas adalah proposal kerja yang bisa dikoreksi saat B1-01.

## Sprint 2 — Self-paced dan perpanjangan

**Hasil.** Dua learner dapat memulai course tes pada waktu berbeda, punya cutoff masing-masing, dan menyelesaikan refund pokok sesuai hasilnya.

- **Rakha** susun desain jam mulai, cutoff per learner, waktu review, dan satu perpanjangan yang ditetapkan sebelum enrollment. Bandingkan jadwal individu dalam satu cohort dengan window pengelompokan tetap untuk bonus. Rekomendasi awal adalah membuktikan refund pokok pada self-paced sebelum menambahkan pool bonus ke mode ini.
- **Arya** tampilkan cutoff per learner, status perpanjangan, dan status penyelesaian di app. Gunakan waktu yang dikembalikan dari server dan chain.
- **Bersama** sepakati sumber jam dan aturan perubahan tenggat sebelum mengubah program. Pastikan jalur banding dan timeout punya batas yang jelas untuk setiap learner.

**Selesai saat** dua waktu mulai menghasilkan dua cutoff yang benar, perpanjangan sah tercatat sekali, permintaan ulang atau lewat batas ditolak, dan settlement tetap bisa dijalankan saat worker berhenti. Catat keputusan soal pool bonus self-paced untuk sprint yang memerlukannya.

## Sprint 3 — Credential SBT dan tier

**Hasil.** Learner dengan proof PASS dapat memilih menerbitkan credential on-chain yang tidak bisa dipindahtangankan di Devnet.

- **Rakha** definisikan issuer, cara memverifikasi sumber bukti, identitas credential, dan aturan penerbitan sekali untuk satu kelulusan.
- **Arya** sambungkan tindakan opt-in dari halaman bukti lulus. Publikasikan metadata minimum yang disepakati. Grade mentah dan artefak disimpan di luar chain.
- **Bersama** putuskan apakah satu tingkat PASS cukup untuk demo. Tambahkan tier nilai hanya setelah batas dan kegunaannya disepakati.

**Selesai saat** credential bisa diterbitkan untuk PASS yang sah, dicek kembali melalui wallet atau halaman verifikasi, dan penerbitan ulang untuk kelulusan yang sama tidak membuat duplikat. Uji juga bahwa wallet tanpa PASS tidak bisa menerbitkannya.

## Sprint 4 — Prototipe verifier B2B internal

**Hasil.** Satu integrator simulasi dapat mengirim keputusan bertanda tangan untuk satu commitment tes.

- **Rakha** definisikan format attestation yang mengikat issuer, commitment, versi policy, hasil, dan waktu kedaluwarsa. Tetapkan cara mendaftarkan kunci publik issuer dan menjalankan ulang permintaan tanpa keputusan ganda.
- **Arya** buat contoh pengirim internal dan dokumentasikan payload, status, dan respons penolakan. Gunakan jalur keputusan verifier yang ada untuk menerapkan hasil yang sah.
- **Bersama** catat pelajaran yang dibutuhkan untuk Tahap C. SDK publik dan pemilihan mitra masuk rencana Tahap C. Pertimbangkan zkTLS setelah sumber bukti eksternal diketahui.

**Selesai saat** satu attestation sah menghasilkan satu keputusan, dan bukti kedaluwarsa, issuer tidak terdaftar, hasil untuk commitment lain, serta replay ditangani sesuai aturan. Demo memakai integrator simulasi.

## Sprint 5 — Reputasi dengan satu fungsi

**Hasil.** Riwayat kelulusan terverifikasi memberi satu manfaat yang dapat ditunjukkan. Usulan awal adalah syarat masuk challenge internal berdasarkan beberapa kelulusan yang sah.

- **Arya** tampilkan kelulusan yang diperhitungkan dan alasan learner memenuhi syarat atau belum.
- **Rakha** tentukan bukti mana yang dihitung, cara mencegah satu kelulusan dihitung dua kali, dan batas data yang boleh muncul di publik.
- **Bersama** gunakan kejadian kelulusan yang terverifikasi sebagai sumber. Catat kebutuhan penggunaan sebelum merancang skor publik.

**Selesai saat** riwayat yang memenuhi syarat membuka challenge, riwayat yang belum cukup menampilkan kondisi yang jelas, dan credential atau bukti yang sama dua kali menghasilkan perhitungan yang sama dengan sekali.

## Sprint 6 — Simulasi paid + cashback dan hybrid

**Hasil.** Tim punya satu simulasi alur uang yang dapat direkonsiliasi dan dasar untuk memutuskan mode mana yang masuk desain lanjutan.

- **Rakha** modelkan harga course, stake, cashback sponsor, refund pembelian, dan tujuan dana. Simulasikan paid + cashback terlebih dahulu, lalu cek bagaimana stake tambahan bekerja pada hybrid. Kasus minimal mencakup PASS, FAIL final, mundur, dan timeout review.
- **Arya** buat alur pratinjau yang memperlihatkan jumlah dibayar, jumlah dikunci, kondisi pengembalian, dan pihak penerima dana. Gunakan simulasi lokal atau Test USDC sesuai kebutuhan demo.
- **Bersama** setujui skenario dan tujuan setiap dana sebelum perubahan program. Catat biaya operasi serta asumsi harga sebagai bahan evaluasi penawaran.

**Selesai saat** saldo awal dan akhir cocok untuk semua skenario yang dipilih, aturan refund tiap jenis dana dapat dijelaskan, dan pembagian dana cocok dengan kebijakan yang ditampilkan app. Pembayaran nyata, on-ramp, dan deployment mainnet mengikuti gate Final Plan.

## Alignment reward dan slash

Rakha mencatat kekhawatiran bahwa gambaran reward dan slash v1.2 mungkin berbeda dari maksud awal. Pakai hasil Devnet sebagai contoh implementasi saat ini. Putuskan rancangan berikutnya dari sudut pandang peserta dan bisnis sebelum mengubah aturan.

| Pertanyaan | Putusan yang dibutuhkan |
| --- | --- |
| Apa yang dijanjikan kepada peserta yang selesai? | Pokok kembali, bonus kondisional, reward dari sponsor, atau kombinasi dengan syarat yang dinyatakan sebelum lock. |
| Kapan peserta yang belum selesai menanggung potongan? | Bedakan tidak submit, gagal setelah dinilai, mundur, banding, dan tim review yang melewati tenggat. Tentukan waktu saat potongan menjadi final. |
| Siapa yang mendanai reward dan menerima sisa? | Tetapkan sumber reward, batas pembayaran, tujuan reserve, dan kondisi saat semua lulus atau semua gagal. |

PB-01 records the [fixed 10% bonus for open self-paced Learn on Devnet](lock-in-protocol-site-handoff.md#pb-01-decision-for-open-self-paced-learn). The broader payment and real-funds decisions remain open.

## Cara kerja Rakha dan Arya

1. Tetapkan satu demo dan cek penerimaan sebelum mulai tiap sprint.
2. Sepakati kontrak app, bentuk data, atau IDL yang harus dipakai bersama. Rakha dan Arya bisa bekerja paralel setelah kontraknya jelas.
3. Tutup sprint dengan PR yang direview, hasil tes fitur dan regresi yang relevan, dan catatan demo. Pakai Devnet bila sprint perlu membuktikan transaksi. Kerjakan skenario batas di tes lokal.

## Checklist review dan cara menjalankan cek

- **Sebelum review** sebutkan skenario learner yang berubah, kontrak yang dipakai, migrasi jika ada, serta cara menjalankan demo. Cantumkan ID backlog pada PR. Simpan alamat dan signature publik di bukti Devnet. Simpan keypair, database URL, email, dan catatan learner di luar PR.
- **Untuk app**, jalankan `npm run check`, `npm run test:web`, dan `npm run build` dari root repo. Cek kontrak sudah mencakup lint OpenAPI, fixture, dan tipe hasil generate. Saat OpenAPI berubah, jalankan `npm run contract:types` sebelum cek. Uji mock dan, bila memakai Devnet, jalankan smoke yang sesuai dengan sprint.
- **Untuk program atau perubahan IDL**, jalankan juga `npm run program:check`, `npm run program:build`, dan `npm run program:test`. Cocokkan IDL dan tipe hasil build dengan artefak bersama di `contracts/anchor/`.
- **Untuk demo Sprint 1**, pakai tiga fixture app: PASS dengan policy yang benar, belum PASS, dan RPC gagal. Pada smoke Devnet, gunakan satu wallet PASS dan satu wallet yang belum memenuhi prasyarat. Cek akses URL langsung dan alur Course 1 lama. Simpan signature hanya untuk transaksi baru yang dijalankan saat demo.
- **Sebelum menutup sprint**, catat commit yang diuji, environment, hasil aktual, temuan yang masih terbuka, dan keputusan yang diperlukan untuk sprint berikutnya. Status Done berlaku untuk hasil dan bukti yang sudah tersedia.
