# Lock-In — Backlog Phase B

Acuan pengerjaan ada di [handoff dan rencana Phase B](lock-in-phase-b-development-plan.md). Setiap kartu bisa dipindahkan ke GitHub Issue dengan judul, owner, dependensi, dan cek penerimaan berikut. Status awal mengikuti alur repo **Backlog → Ready → In progress → Review → Done**.

Masing-masing mulai satu kartu implementasi. Rakha mengambil **B1-01**, Arya mengambil **B1-02**. **PB-01** adalah pembahasan bersama yang bisa berlangsung paralel. Kartu lain masuk Ready ketika input yang dibutuhkannya tersedia. Sprint memakai urutan pengerjaan, dengan tanggal ditetapkan bersama saat sprint dibuka.

| Sprint | Demo penutup | Prasyarat implementasi |
| --- | --- | --- |
| 1 | Wallet PASS membuka lab kedua. Wallet lain tetap terkunci. | Baseline v1.2 di `main`, fixture PASS dan belum PASS. |
| 2 | Dua learner punya cutoff berbeda. Perpanjangan dan refund diuji. | Review alur waktu dan putusan ruang lingkup bonus self-paced dari B2-01. |
| 3 | Wallet PASS memilih menerbitkan credential yang dapat diverifikasi. | Sepakati issuer, metadata, dan rujukan bukti PASS. |
| 4 | Integrator simulasi mengirim satu keputusan bertanda tangan. | Sepakati format attestation dan aturan replay. |
| 5 | Riwayat PASS membuka satu challenge internal. | Sepakati manfaat dan syarat challenge. |
| 6 | Simulasi pembayaran, stake, dan cashback menghasilkan saldo yang cocok. | Kesepakatan produk dan alur dana dari PB-01 serta B6-01. |

## Sprint 1 — Learning path

### B1-01 — Kontrak learning path dan akses course

**Rakha · Ready.** Arya review bentuk respons. Acuan awal adalah [usulan kontrak Sprint 1](lock-in-phase-b-development-plan.md#kontrak-yang-diusulkan-untuk-sprint-1).

- [ ] Tetapkan satu path dengan dua course. Catat `courseId`, slug, policy Course 1 yang disetujui, dan kondisi `AVAILABLE`, `LOCKED`, serta `PASSED`.
- [ ] Buat kontrak aditif di `contracts/lock-in-phase-a.openapi.yaml`, fixture respons di `contracts/fixtures/http.json`, dan tipe hasil generate. Sertakan kondisi 401 tanpa sesi dan 503 saat sumber data gagal. `GET /v1/course` dan `GET /v1/me/commitment` mempertahankan kontrak default yang dipakai app saat ini.
- [ ] Sepakati dengan Arya method, path, bentuk respons, dan status error untuk endpoint privat konten lab Course 2 di samping `GET /v1/learning-path`. Tentukan cara server memeriksa akses saat learner membuka URL lab langsung.
- [ ] Pertemukan fixture dengan Arya sebelum integrasi. `npm run contract:check` lulus.

### B1-02 — Course kedua dan alur learning path

**Arya · Ready.** Mulai dari fixture dan usulan kontrak. Ketergantungan pada B1-01 berlaku saat menyelaraskan field akhir.

- [ ] Tambahkan satu lab tes pendek dan halaman path dengan dua langkah. Siapkan tampilan untuk belum login, belum memenuhi prasyarat, sudah memenuhi prasyarat, dan gangguan layanan.
- [ ] Gunakan katalog dan pola tampilan repo. Konten lab yang dibatasi dipisahkan dari ringkasan publik agar dapat dimuat sesudah verifikasi server.
- [ ] Tunjukkan demo mock yang bisa dibuka Rakha. Saat PASS aktif, tindakan utama membawa learner ke lab. Dalam state terkunci, learner melihat syarat Course 1. Build web lulus.

### B1-03 — Verifikasi PASS dan proteksi akses di server

**Rakha · Backlog.** Mulai setelah B1-01. Basisnya `apps/web/lib/server/auth.ts`, `pass-proof.ts`, dan `solana.ts`.

- [ ] Implementasikan lookup policy Course 1 dari pemetaan server. Ambil wallet dari sesi dan cocokkan commitment kanonik beserta owner program, policy, wallet, dan hasil `FINAL/PASS` atau `SETTLED/PASS`. Terapkan pengecekan yang sama pada route konten Course 2.
- [ ] Tambahkan tes layanan untuk PASS pada policy sah, belum lulus, gagal, policy berbeda, bukti milik wallet lain, sesi kadaluwarsa, dan RPC gagal. Pengecekan RPC gagal mengembalikan 503.
- [ ] Uji bentuk respons terhadap kontrak di B1-01 dan jalankan `npm run test:web`. Siapkan catatan cara menerbitkan permit Course 2 jika demo dilanjutkan sampai lock.

### B1-04 — Integrasi app dengan keputusan akses

**Arya · Backlog.** Mulai setelah B1-02 dan B1-03.

- [ ] Sambungkan halaman path dan lab ke status server. Refresh setelah perubahan PASS. Status yang dipakai berasal dari sesi wallet aktif.
- [ ] Cek wallet yang berganti, akses dari URL langsung, kondisi refresh, dan retry saat RPC gagal. Konten lab hanya muncul jika respons server mengizinkan.
- [ ] Jalankan regresi alur Course 1 dari app dan `npm run check`, `npm run test:web`, serta `npm run build`.

### B1-05 — Smoke learning path di Devnet

**Rakha + Arya · Backlog.** Mulai setelah B1-04.

- [ ] Siapkan dua wallet tes dengan status prasyarat berbeda. Coba path dan URL Course 2 dari kedua wallet. Dokumentasikan konfigurasi publik course dan policy yang dipakai.
- [ ] Buktikan wallet dengan PASS dapat membaca lab, wallet belum PASS tetap terkunci, dan course default lama masih berjalan. Jika menguji lock Course 2, verifikasi permit hanya diberikan kepada wallet yang lolos.
- [ ] Simpan hasil aktual, commit, dan signature jika ada transaksi baru. Lampirkan bukti ke PR sebelum menutup sprint.

### PB-01 — Selaraskan janji reward dan aturan slash

**Rakha + Arya · Ready, paralel dengan Sprint 1.** Pakai [pertanyaan alignment](lock-in-phase-b-development-plan.md#alignment-reward-dan-slash) dan contoh Batch 5 sebagai bahan diskusi.

- [ ] Isi matriks hasil untuk PASS, tidak submit, FAIL, mundur, banding, dan timeout review. Untuk setiap hasil, tulis refund, kapan slash berlaku, sumber bonus, serta tujuan sisa dana.
- [ ] Catat apakah bonus adalah bagian dari slash, dana sponsor, atau mode terpisah. Tetapkan cara menyampaikan bonus kondisional dan siapa yang menanggung biayanya.
- [ ] Rekam putusan bersama dan poin yang masih terbuka. Rujuk hasilnya sebelum merancang pool self-paced dan sebelum menyetujui aturan dana Sprint 6.

## Sprint 2 — Self-paced dan perpanjangan

### B2-01 — Desain policy dan waktu self-paced

**Rakha · Backlog.** Arya review dampak UX. Gunakan PB-01 bila cakupan mencakup pool bonus.

- [ ] Tentukan kapan jam tiap learner mulai, formula cutoff dan review, dan syarat menggunakan satu perpanjangan sebelum cutoff. Tulis contoh dari dua waktu mulai berbeda beserta nilai timestamp yang diharapkan.
- [ ] Putuskan apakah demo membuktikan refund pokok dengan mode self-paced sederhana atau perlu window pengelompokan untuk pool. Catat keputusan tentang banding, timeout, dan settlement manual. Review kompatibilitas jika bentuk policy atau instruksi berubah.

### B2-02 — Terapkan cutoff dan perpanjangan

**Rakha · Backlog.** Menunggu desain B2-01 disepakati.

- [ ] Implementasikan policy tes dan simpan cutoff efektif yang sama untuk grading, app, dan settlement. Pakai sumber waktu yang disepakati.
- [ ] Tambahkan tes dua waktu mulai, perpanjangan pertama, permintaan duplikat, permintaan saat atau setelah cutoff, dan timeout. Verifikasi refund pokok dan jalur manual saat worker mati.
- [ ] Jika desain mengubah program, build Anchor dan cocokkan IDL. Jalankan cek web dan validator lokal yang terdampak.

### B2-03 — Tampilkan jadwal dan demo self-paced

**Arya · Backlog.** Tampilan mock bisa mulai setelah B2-01. Integrasi menunggu B2-02.

- [ ] Tampilkan cutoff, sisa waktu, status perpanjangan, dan tanda hasil final untuk learner. Refresh data setelah perpanjangan.
- [ ] Demo dua learner dengan cutoff berbeda dan satu perpanjangan valid. Catat rejection untuk perpanjangan ulang serta status settlement yang terlihat di app.

## Sprint 3 — Credential SBT

### B3-01 — Rancang credential, issuer, dan privasi

**Rakha · Backlog.** Arya review pengalaman opt-in. Sumber PASS dari v1.2 atau B1-03.

- [ ] Tetapkan issuer, wallet penerima, ID credential, relasi dengan proof PASS, dan skema metadata minimum. Pilih mekanisme yang dapat memverifikasi sifat non-transferable di Devnet.
- [ ] Tulis keputusan mengenai penerbitan ulang, opt-in, dan tier. Gunakan satu credential kelulusan sebagai baseline jika tier belum disepakati.

### B3-02 — Terbitkan dan verifikasi credential tes

**Rakha · Backlog.** Menunggu B3-01 disepakati.

- [ ] Bangun jalur penerbitan yang memeriksa PASS dan wallet penerima. Buat identitas yang stabil agar pengulangan permintaan tidak menghasilkan credential ganda.
- [ ] Uji PASS yang sah, bukti dari wallet lain, referensi salah, penerbitan ulang, dan aturan non-transferable. Simpan alamat dan signature credential tes bila diterbitkan di Devnet.

### B3-03 — Opt-in dari app dan demo credential

**Arya · Backlog.** Mock bisa mulai setelah B3-01. Demo menggunakan hasil B3-02.

- [ ] Tambahkan tindakan opt-in di halaman bukti lulus dan tampilkan status konfirmasi dan verifikasi credential. Jangan tampilkan nilai mentah atau link artefak di metadata publik.
- [ ] Demo PASS yang memilih menerbitkan, wallet yang membatalkan tindakan, dan PASS yang sudah punya credential. Catat keputusan apakah tier dibutuhkan.

## Sprint 4 — Prototipe verifier B2B internal

### B4-01 — Kontrak attestation

**Rakha · Backlog.** Arya review contoh integrasi. Gunakan [Final Plan §11](lock-in-final-plan-v1.1.md#11-integrasi-b2b).

- [ ] Tentukan versi format, issuer dan kunci publiknya, policy, commitment, hasil, cluster atau domain, kedaluwarsa, dan identitas keputusan. Tetapkan bytes kanonik yang ditandatangani, aturan replay, serta respons issuer dicabut.
- [ ] Simpan satu fixture sah dan fixture untuk signature tidak sah, issuer belum terdaftar, kedaluwarsa, policy berbeda, dan replay sebagai kontrak bersama.

### B4-02 — Validasi dan teruskan hasil ke jalur verifier

**Rakha · Backlog.** Menunggu B4-01.

- [ ] Implementasikan validator internal dengan registry kunci simulasi. Teruskan hasil sah melalui jalur review yang sudah ada setelah state dan scope commitment diverifikasi.
- [ ] Uji bahwa satu attestation menghasilkan satu keputusan. Uji replay identik dan replay dengan isi berbeda, serta pastikan hasil yang ditolak tidak membuat keputusan baru.

### B4-03 — Contoh integrator dan catatan kesiapan Tahap C

**Arya · Backlog.** Contoh pengirim bisa disiapkan setelah B4-01. Demo memakai B4-02.

- [ ] Buat satu klien contoh internal, dokumentasikan payload, cara verifikasi, status, dan retry. Jalankan demo satu hasil sah dan satu penolakan.
- [ ] Catat pekerjaan tersisa untuk integrasi mitra, termasuk cara mendaftarkan dan mencabut issuer. Bawa kebutuhan SDK publik atau zkTLS ke perencanaan Tahap C.

## Sprint 5 — Reputasi

### B5-01 — Sepakati manfaat dan aturan challenge

**Rakha + Arya · Backlog.** Gunakan PASS yang sudah terverifikasi. SBT dapat menjadi tampilan tambahan.

- [ ] Pilih satu manfaat konkret. Usulan awal adalah akses ke satu challenge tes untuk wallet yang punya dua kelulusan dari course berbeda.
- [ ] Tetapkan unit deduplikasi, policy mana yang diakui, dan informasi yang ditampilkan ke learner. Catat kriteria sebagai aturan yang bisa diuji.

### B5-02 — Hitung kelayakan challenge

**Rakha · Backlog.** Menunggu B5-01. Gunakan sumber PASS dari Sprint 1.

- [ ] Gunakan kelulusan yang terverifikasi dan hilangkan penghitungan ganda untuk course yang sama sesuai policy. Ikat hasil ke wallet dari sesi.
- [ ] Uji kelayakan untuk dua PASS yang berbeda, satu PASS, kelulusan duplikat, dan bukti milik wallet lain.

### B5-03 — Tampilkan eligibilitas dan demo challenge

**Arya · Backlog.** Menunggu B5-02 untuk integrasi.

- [ ] Tampilkan mana yang sudah dihitung, apa yang masih dibutuhkan, dan langkah masuk challenge bagi wallet yang memenuhi syarat.
- [ ] Demo satu wallet yang memenuhi syarat dan satu yang belum memenuhi. Verifikasi akses langsung ke challenge memakai aturan server yang sama.

## Sprint 6 — Simulasi paid + cashback dan hybrid

### B6-01 — Sepakati alur dana per mode

**Rakha + Arya · Backlog.** Menunggu putusan terkait dana dari PB-01.

- [ ] Tulis tabel arus dana untuk PASS, FAIL final, mundur, banding, dan timeout. Bedakan harga course untuk creator, saldo sponsor untuk cashback, stake learner, refund pembelian, dan reserve.
- [ ] Sepakati sumber dan tujuan setiap perpindahan, siapa yang menanggung biaya, serta apa yang terjadi jika sponsor batal atau anggaran tidak cukup. Pilih satu angka simulasi dan hasil yang diharapkan per skenario.

### B6-02 — Simulator saldo dan rekonsiliasi

**Rakha · Backlog.** Menunggu B6-01 disetujui.

- [ ] Buat fixture dan simulator lokal untuk paid + cashback. Tambahkan kasus hybrid menggunakan stake terpisah setelah model pertama seimbang.
- [ ] Uji konservasi saldo per sumber dana, retry tanpa pembayaran ganda, serta hasil PASS, FAIL, mundur, dan timeout sesuai keputusan B6-01.

### B6-03 — Pratinjau aturan dan rekomendasi mode

**Arya · Backlog.** Mock mulai setelah B6-01. Demo menunggu hasil B6-02.

- [ ] Sajikan harga, deposit, kondisi refund, dan cashback dengan contoh saldo. Cocokkan angka yang tampil dengan fixture rekonsiliasi.
- [ ] Catat satu mode yang layak dibahas lebih lanjut, asumsi biaya yang belum diuji, dan bukti tambahan yang dibutuhkan. Jika aturan dana tetap terbuka, tandai keputusan mode tertunda.
