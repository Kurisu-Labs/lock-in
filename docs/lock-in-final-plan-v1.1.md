# Lock-In Final Plan v1.1

Revisi terarah atas rencana 4 Desember 2026 untuk kelas rutin batch 5. Lock-In adalah **Commitment as a Service (CaaS)** yang **business-first** dan **protocol-first**. App B2C study commitment yang dikurasi sendiri, bergaya Cyfrin Updraft, menjadi etalase dan integrator pertama. Mitra B2B menyusul dengan protocol yang sama.

- **Arah produk** — Solana, USDC saja, English-first, dan akuisisi awal lewat komunitas Web3 yang bisa dijangkau.
- **Usulan default pilot** — Parameter berlabel *pilot* berlaku untuk simulasi dan devnet. Tim bisa mengubahnya sebelum pendaftaran dibuka.
- **Keputusan terbuka (TBD)** — Harga, aturan dana nyata, dan pasar yang boleh dilayani memerlukan persetujuan sesuai §12. Persiapan boleh berjalan di devnet.
- **Dasar revisi** — `Lock-In-Plan.md` sebagai naskah utama, `Lock-In-Plan.pdf` sebagai pembanding, serta `Audit-Lock-In-CaaS.pdf`, `Lock-In-Advisor-Reviews.pdf`, dan [mediasi Menengahi Dua Audit](chatgpt-conversation://6b138730-7098-83ec-8ea9-fdec85f1fdfd).

---

## Peran

```text
Protocol (Lock-In)
  └── Integrator (app B2C sendiri dulu, mitra B2B kemudian)
        ├── Creator (pembuat course, dalam batas protocol dan integrator)
        └── Learner (memasang stake dan menyelesaikan course)
```

- **Protocol** menetapkan batas stake dan slash, aturan verifikasi dan settlement, serta kebijakan fee yang sudah disetujui.
- **Integrator** mengoperasikan aplikasi dan menanggung biaya operasionalnya. Integrator pertama adalah app B2C kurasi Lock-In.
- **Creator** menyusun course, tes, dan rubrik dalam batas integrator dan protocol. App sendiri diisi tim dan kreator yang dikurasi. Mitra B2B dapat memakai kreatornya sendiri.
- **Learner** memilih commitment setelah melihat syarat lulus, deadline, dan hasil settlement yang mungkin. Course biasa tetap didukung sebagai bentuk pembelajaran.

---

## 1. Masalah dan positioning

Learner sering kesulitan menuntaskan course. Penyelenggara perlu cara untuk membantu learner tetap konsisten dan mengukur penyelesaian. Lock-In menyediakan commitment dengan tujuan, batas waktu, bukti, aturan dana, dan jalur banding yang ditetapkan sejak awal.

Produk pertama adalah app B2C study commitment. Nilai jangka panjang protocol ada pada escrow yang dapat diperiksa, settlement yang mengikuti aturan tersimpan, dan kemampuan beberapa integrator memakai mekanisme yang sama. Verifier dan admin tetap punya kewenangan terbatas yang dijelaskan kepada learner (§7 dan §12). Manfaat credential portabel dan integrasi eksternal diuji saat ada kebutuhan yang jelas.

---

## 2. Target

- **Beachhead** — Learner Web3 dan developer yang akrab dengan wallet Solana, direkrut dari satu komunitas yang bisa dijangkau tim.
- **Topik pertama** — Web3 atau blockchain development. Usulan pilot adalah satu course dasar Solana/Anchor buatan tim.
- **Bahasa dan pasar** — English-first. Untuk uang nyata, cakupan mengikuti allowlist yurisdiksi dan mode yang disetujui (§12).

Urutan penjajakan B2B tetap dimulai dari (1) komunitas atau ekosistem Web3, (2) coding bootcamp, (3) kampus, dan (4) kreator independen. Komunitas Web3 menjadi calon integrator eksternal pertama.

---

## 3. Model bisnis

App B2C dan integrasi B2B memakai protocol yang sama. B2C menjadi pintu masuk untuk menguji apakah learner memakai produk dan bersedia membayar. B2B menguji apakah organizer mau membayar untuk meningkatkan penyelesaian dan mengelola cohort.

| Mode harga | Akuntansi | Status v1.1 |
| --- | --- | --- |
| Free + stake | Harga course nol. Pokok dicatat di escrow dan mengikuti §6. | Satu-satunya mode pilot. |
| Paid + cashback | Harga course adalah pembayaran terpisah. Cashback adalah rebate tetap yang didanai lebih dulu oleh integrator atau sponsor di saldo terpisah. Setelah lulus final, rebate dibayar ke learner. Jika gagal atau mundur, saldo rebate kembali ke penyandang dana sesuai syarat yang diumumkan. Payout dasar creator mengikuti pembelian course dan kebijakan refund pembelian. | Tahap lanjutan setelah ekonomi, kebijakan refund, dan alur dana disetujui. |
| Hybrid | Harga course dan pokok stake masuk pencatatan terpisah. Payout creator dan revenue share berasal dari pembayaran course. Refund dan slash hanya dihitung atas pokok stake. Jika ada cashback, ikuti aturan pendanaan terpisah di atas. | Tahap lanjutan setelah mode dasar tervalidasi. |

**Hipotesis pendapatan.** Uji satu penawaran B2C berupa service fee tetap atau paid course dengan revenue share, serta satu penawaran B2B berupa SaaS atau fee per learner aktif. Sponsored challenge dan fee pengelolaan cohort tetap peluang lanjutan. Harga, pihak pembayar, dan persentase revenue share masih TBD. Pendapatan inti ditargetkan tetap berjalan ketika completion tinggi.

**Fee 10% dari slash** dari rencana awal tetap menjadi opsi. Default pilot adalah **0%**. Untuk mengaktifkannya, tim perlu menyetujui basis fee atas slash final, pengungkapan ke learner, tujuan sisa dana, hasil simulasi margin, dan mitigasi konflik kepentingan, serta mendapat persetujuan hukum atas alur itu. Opsi fee dan opsi membayar bonus dari kegagalan learner lain punya keputusan aktivasi masing-masing (§6 dan §12). Reviewer dibayar dari anggaran operasional integrator dengan tarif tetap per review. Keputusan lulus atau gagal tidak memengaruhi bayarannya.

---

## 4. Struktur course

- Stake dipasang per course utuh atau per learning path. Pilot memakai satu course pendek dalam satu cohort dengan jadwal bersama. Self-paced, learning path, dan course tambahan tetap tersedia sebagai arah pengembangan setelah pilot.
- Milestone berupa quiz, coding test, atau project sesuai rubrik. **Usulan pilot** memakai satu hasil akhir *pass/fail* untuk seluruh course. Tarif slash diterapkan sekali jika hasilnya gagal. Milestone menunjukkan progres tanpa membuka escrow per tahap. Milestone escrow dapat diuji terpisah jika peserta sering berhenti setelah tertinggal.
- Tim mengkurasi course pertama. Saat creator eksternal dibuka, integrator meninjau rubrik, setelan, dan aturan slash sebelum enrollment. Aturan dalam commitment aktif mengikuti versi yang disetujui learner saat lock.

---

## 5. Alur dan aturan slash

1. **Sebelum lock.** Tampilkan pokok stake, jumlah yang kembali atau dipotong untuk setiap hasil, tujuan dana jika dipotong, biaya jaringan bila ada, rubrik, deadline dengan zona waktu lokal, retake, review, dan banding. Sediakan contoh soal atau practice quiz.
2. **Saat aktif.** Tampilkan progres dan countdown. Kirim reminder sebelum deadline. Submission yang diterima tepat waktu tetap dinilai saat review selesai setelah deadline. Jika learner masih punya retake dan belum mundur, hasil tes yang gagal selama course adalah umpan balik sampai deadline.
3. **Saat mundur.** Tampilkan preview refund minimum dan batas maksimum slash. Pengajuan mundur menutup submission baru. Bukti yang sudah diterima sebelum pengajuan tetap dinilai. Lulus mendapat refund penuh. Gagal mengikuti rumus yang sama seperti gagal di deadline, tanpa diskon berbasis progres.
4. **Saat deadline.** Jika syarat lulus tidak terpenuhi, terbitkan hasil gagal sementara dengan alasan dan tenggat banding. Ketentuan §8 berlaku juga untuk mundur. Setelah hasil final, jalankan settlement per commitment (§6).

**Usulan default pilot** — 20 USDC tes seragam per learner, potong 50% dari pokok untuk kegagalan final, satu retake sebelum deadline, dan nol grace pass. Rentang stake, cap, dan tarif slash untuk uang nyata masih TBD. Grace pass untuk cohort serta satu perpanjangan gratis sekitar 24 jam untuk self-paced tetap opsi lanjutan. Durasi dan syarat pemakaian ditetapkan sebelum enrollment. Perpanjangan berbayar ditunda.

---

## 6. Pembagian dana

### Settlement pilot per commitment

Gunakan tiga keluaran final. Saldo gagal devnet memakai alamat tujuan simulasi yang dipasang sejak awal. Saldo tersebut hanya berguna untuk menguji settlement.

| Hasil final | Kembali ke learner | Slash | Contoh dari 20 USDC tes |
| --- | --- | --- | --- |
| Lulus | Seluruh pokok | 0 | 20 kembali |
| Gagal, termasuk mundur dengan hasil gagal | Pokok dikurangi slash | `floor(pokok × tarif_slash_bps / 10.000)` | 10 kembali, 10 ke alamat simulasi |
| Batal karena kesalahan penyelenggara atau batas waktu review terlampaui (§8) | Seluruh pokok | 0 | 20 kembali |

Hitung dalam unit terkecil USDC (6 desimal). Untuk skema pilot, **pokok = refund + dana slash**. Biaya jaringan, harga course, dan rebate bersaldo terpisah. Creator dibayar lewat harga course atau fee tetap dan mendapat 0% dari slash. Pilot memiliki fee slash 0%, bonus pool 0, dan anggaran reviewer terpisah.

Settle segera setelah hasil per learner final, termasuk pada self-paced jika dibuka nanti. Refund dapat diproses oleh relayer atau diklaim oleh learner. Gunakan tujuan transfer yang terikat ke wallet learner dan kebijakan saat enrollment agar jalur otomatis dan klaim manual tidak membayar dua kali. Tampilkan status klaim atau transaksi. Dana seluruh cohort tidak perlu ditutup bersama untuk menyelesaikan pokok masing-masing.

### Disposisi dana nyata dan opsi distribusi

- **TBD sebelum menerima uang nyata** — Jika mode memakai slash, tim dan penasihat hukum harus menyetujui penerima yang sah, mekanisme transfer, dan pengungkapan sebelum deposit dibuka. Kunci alamat tujuan per policy. Charity atau scholarship boleh dipertimbangkan sebagai opsi bisnis. Jika tujuan dana belum disetujui, mode slash nyata tetap tertutup.
- **Jika fee slash disetujui** — Untuk tarif kandidat awal 10%, hitung `fee = floor(slash_final × 1.000 / 10.000)` dalam unit terkecil. Treasury menerima fee eksplisit itu dan penerima yang disetujui menerima `slash_final − fee`. Tarif aktual masih TBD dan diuji terpisah dari revenue share course.
- **Jika pooled reward kelak disetujui** — Desain awal 10% treasury dan 90% untuk completer menjadi kandidat evaluasi. Bonus tetap di luar default dan butuh gate sendiri (§12). Batasi pada cohort dengan waktu pendaftaran, deadline, dan batas finalisasi banding yang tetap. Pokok diselesaikan per learner, sementara perhitungan bonus dilakukan sekali setelah semua hasil final. Sebelum aktivasi, tetapkan rumus kelayakan dan pembobotan, cap, tujuan dana untuk sisa pembulatan dan kelebihan cap, kondisi nol completer, dan saldo bonus tak diklaim. Tutup kemungkinan rollover antar-cohort. Uji bahwa `slash_final = fee + bonus_teralokasi + sisa_ke_tujuan_disetujui` untuk keseluruhan cohort. Belanja reviewer tetap berasal dari anggaran operasional.

---

## 7. Verifikasi

1. **Auto-check** quiz dan coding test dengan rubrik yang diterbitkan sebelum enrollment. Untuk project, nilai artifact sesuai acceptance criteria.
2. **Review mentor** jika ada bukti ambigu, indikasi plagiarisme, atau bagian yang tidak dapat dites otomatis. Sinyal otomatis memicu pemeriksaan manusia.
3. **Fallback reviewer Lock-In** ketika mentor tidak tersedia atau melewati SLA. Reviewer kedua yang berbeda menangani banding (§8). Simpan alasan, waktu, versi rubrik, dan identitas reviewer dalam log akses terbatas.

Setiap cohort menetapkan aturan penggunaan AI di rubrik. Usulan course dasar mengizinkan bantuan AI dan menilai artifact dengan kriteria yang sama. Gunakan satu enrollment per learner undangan dan per wallet dalam cohort. Pemeriksaan tambahan perlu dikaitkan dengan tujuan course dan diumumkan di awal.

Verifier dibuat sebagai antarmuka terpisah dari escrow. Integrator kooperatif memakai signed attestation (§11). zkTLS dipertimbangkan secara selektif untuk bukti dari platform eksternal tanpa attestation yang bisa diandalkan. Bukti asal data tetap perlu dinilai terhadap syarat lulus. ZK privacy dan verifiable zk grading masuk roadmap.

---

## 8. Sengketa

**Usulan default pilot** — satu banding gratis per commitment, termasuk koreksi bug penilaian. App menampilkan alasan hasil, bukti yang dirujuk, cara mengajukan banding, dan waktu status akan berubah.

- Verifier boleh menerbitkan hasil lulus sebelum deadline begitu semua syarat terpenuhi. Hasil gagal baru bisa diterbitkan setelah deadline atau pengajuan mundur, mana yang lebih dulu. Untuk commitment yang masih terbuka, terbitkan hasil paling lambat **48 jam** sejak titik itu. Jika mentor lewat SLA internal, alihkan ke fallback reviewer dalam tenggat yang sama. Jika hasil belum terbit pada batas 48 jam, learner dapat memicu pembatalan dengan refund penuh.
- Hasil lulus dapat diselesaikan saat diterbitkan. Hasil gagal berstatus sementara selama **72 jam** sejak dipublikasikan dan pemberitahuan tersedia bagi learner. Simpan waktu mulai window. Tanpa banding, hasil gagal dapat difinalkan setelah window tutup.
- Jika banding masuk tepat waktu, escrow tetap terkunci. Reviewer yang berbeda dan bebas konflik memutuskan dalam **72 jam** sejak pengajuan, dengan alasan tertulis. Hasilnya bisa pertahankan gagal, ubah ke lulus, atau batalkan jika platform/penyelenggara membuat verifikasi yang adil mustahil. Jika keputusan banding melewati batas, learner dapat memicu refund penuh.
- Admin dapat menghentikan enrollment baru atau menandai commitment yang masih terbuka untuk pembatalan karena insiden yang terdokumentasi. Pembatalan hanya mengembalikan pokok ke learner. Settlement final menjadi penutup alur escrow. Jika insiden diketahui sesudahnya, penanganan dilakukan melalui dukungan dan kebijakan pemulihan terpisah.

---

## 9. Credential dan reputasi

Dashboard menampilkan penyelesaian course. Sertifikat PDF atau tautan dapat diterbitkan off-chain bila diperlukan. SBT dan skor reputasi menunggu bukti kebutuhan. Jika SBT diaktifkan, gunakan opt-in dan cetak ke wallet pilihan learner dengan metadata minimum: course, creator, tanggal lulus, dan tingkat nilai bila disetujui. Skor mentah tetap off-chain.

Riwayat progres dan gagal di dashboard bersifat privat. Penghapusan data off-chain mengikuti kebijakan retensi dan kewajiban penyimpanan yang berlaku. Transaksi, nominal, dan pola settlement di Solana dapat dikaitkan dengan wallet dan bisa mengungkap hasil melalui inferensi. Jelaskan batas privasi ini sebelum lock.

---

## 10. Chain dan UX

| Item | Keputusan |
| --- | --- |
| Chain | Solana. Pilot awal memakai devnet. |
| Stablecoin | USDC saja. Mint tes untuk devnet dan mint yang disetujui untuk mainnet. |
| Wallet | Web app dengan koneksi wallet Solana milik learner. Login email dan embedded wallet ditunda sampai ada kebutuhan. |
| Gas | Integrator menyiapkan relayer terbatas untuk settlement. UI menampilkan biaya atau subsidi transaksi sebelum konfirmasi. Klaim manual tetap tersedia. |
| On-ramp dan off-ramp kartu | Ditunda. Jika dibuka kelak, alur fiat memakai provider terpisah dan tanggung jawab Lock-In atas escrow serta settlement tetap ditinjau. |

---

## 11. Integrasi B2B

App B2C memakai core protocol lebih dulu. Tahap C menguji API minimal dengan satu komunitas atau ekosistem Web3. SDK publik, widget embed, dan dashboard no-code menyusul jika dibutuhkan. Branding learner tetap bisa memakai merek mitra dengan “Powered by Lock-In”.

- Default mitra kooperatif adalah attestation bertanda tangan yang terikat ke integrator, commitment, versi kebijakan, hasil, dan masa berlaku. Kunci penerbit didaftarkan. Cabut akses untuk bukti baru jika terbukti ada pemalsuan, dan arahkan commitment aktif ke fallback review atau pembatalan sesuai §8.
- Uji nilai bisnis lewat penawaran pilot dengan harga dan pihak pembayar yang konkret. Data completion, beban review, dan biaya operasional menjadi dasar model berikut.

| Level harga B2B | Hipotesis |
| --- | --- |
| Gratis | Kuota learner aktif untuk evaluasi, jumlah TBD. |
| Per learner aktif | Tarif per learner dengan commitment aktif pada periode tagihan, satu kali per learner per periode. Tarif dan periode TBD. |
| Langganan per tier | Kuota termasuk, dengan tarif kelebihan per learner aktif. Harga dan kuota TBD. |

---

## 12. Risiko dan legal

### Gate uang nyata

Escrow Tahap A sampai C berjalan tanpa dana nyata. Tahap D hanya dibuka jika syarat berikut terpenuhi untuk **mode dan versi program yang akan dipakai**.

1. **Legal dan privacy.** Review tertulis untuk kewajiban operator dan yurisdiksi pilot, termasuk bentuk commitment, escrow dan kewenangan admin/verifier, tujuan dana, pembayaran dan pajak, perlindungan konsumen, privasi dan retensi, serta pemeriksaan pengguna yang diperlukan. Tetapkan allowlist per mode, pilot 18+, pengungkapan risiko, dan kontrol yang bisa dijalankan sebelum deposit.
2. **Keamanan dana.** Selesaikan review keamanan independen atas program dan infrastruktur settlement sebelum eksposur dana, perbaiki temuan material, dan uji ulang. Uji invariant saldo, pembulatan, pengulangan transaksi, batas waktu, banding, relayer gagal, serta jalur refund dan klaim ketika enrollment dihentikan. Terapkan cap per learner dan cap total pilot, pause enrollment, dan admin/upgrade via multisig dengan kewenangan yang diungkapkan. Review ulang perubahan material sebelum perluasan cap atau integrator.
3. **Kesiapan operasi dan bisnis.** Tim menyetujui policy dana final, reviewer dan anggarannya, pemilik insiden, rekonsiliasi, dan batas untuk menghentikan enrollment. Validasi mengikuti §13. Hentikan penambahan dana bila ada selisih saldo, pembayaran salah, atau dana tertahan tanpa jalur pemulihan.

### Gate tambahan untuk pooled reward

Keputusan aktivasi terpisah dari gate uang nyata. Butuh review hukum tertulis untuk mode pooled reward per pasar, keputusan bisnis tim atas biaya dan daya tarik produk, simulasi cap/kelayakan dan dana sisa (§6), pengujian anti-abuse yang proporsional serta review keamanan atas settlement cohort. Eksperimen reward sponsor memakai dana sponsor yang dipisah dan ditinjau sebagai alur tersendiri.

Simpan rubrik, bukti, nilai, dan data peserta off-chain dengan akses terbatas. Publikasikan data transaksi dan status settlement yang diperlukan program, serta hash atau bukti hanya jika diperlukan. Dokumentasikan peran verifier, multisig, dan relayer kepada learner.

---

## 13. Scope MVP

| Tahap | Isi | Syarat lanjut |
| --- | --- | --- |
| A | Uji manual, lalu escrow devnet untuk app B2C, satu course dan cohort, free + stake tes, auto-check, mentor, reminder, progres, banding, dan settlement. | E2E lulus dan hasil pilot mendukung satu iterasi lanjutan. |
| B | Rapikan UX dan operasi B2C setelah A. Validasi satu penawaran berbayar. Course kedua, self-paced, learning path, dan mode paid atau hybrid masuk setelah ada kebutuhan dan alur dana disetujui. | Ada permintaan yang bisa ditindaklanjuti dan biaya operasi terukur. |
| C | Satu integrator komunitas Web3 di lingkungan uji, API minimal dan signed attestation. | Mitra menyelesaikan dry run dan menyepakati penawaran pilot bersyarat dengan harga konkret sebelum memperluas API. |
| D | Mainnet terbatas untuk mode yang lolos §12. Uji komitmen finansial nyata bila mode slash disetujui. | Tinjau hasil dan insiden sebelum menaikkan limit atau memperluas pasar. |

### Validasi dan keputusan pilot

Usulan target awal untuk disetujui sebelum rekrutmen, dengan **20–30 undangan**. Gunakan course, deadline, reminder, dan rubrik yang sama untuk pembanding. Jika memungkinkan, acak penawaran antara alur standar dan alur commitment untuk mengurangi bias seleksi. Catat semua yang ditawari, termasuk yang menolak, dan laporkan ukuran sampel per kelompok.

| Hipotesis | Bukti yang dicari |
| --- | --- |
| Produk dan kepercayaan | Target awal ≥30% learner yang ditawari alur commitment mengaktifkannya di simulasi. Catat alasan menolak, drop-off wallet, pemahaman risiko, dan minat ikut lagi. Tanyakan kesediaan mengunci USDC nyata pada nominal contoh secara terpisah. |
| Perilaku belajar | Ukur completion per undangan dan per peserta aktif, serta penyelesaian terlambat dan pengunduran diri. Laporkan pembanding dan catat self-selection. Data devnet menguji alur dan memberi sinyal awal. Efek tekanan finansial memerlukan uji uang nyata setelah gate. |
| Bisnis | Skala setelah ada setidaknya satu calon pembayar yang menyetujui harga dan ruang lingkup pilot secara tertulis, atau transaksi B2C yang sah untuk penawaran terpisah. Catat biaya akuisisi, mentor, support, transaksi, dan infrastruktur per cohort. Simulasikan margin pada completion tinggi dengan pendapatan slash nol. |
| Operasi | Nol selisih saldo, pembayaran ganda, atau dana macet pada pengujian. Uji hasil lulus, gagal, mundur, banding, timeout, relayer offline, dan klaim manual. Catat waktu review, banding, dan settlement. |

Jika adopsi di bawah target, perbaiki satu hambatan terbesar dan ulangi cohort kecil sebelum menambah fitur. Jika hasil belajar lemah, periksa efek course, dropout, dan seleksi sebelum mengubah mekanisme stake. Jika sinyal bayar lemah, tahan ekspansi sampai penawaran diuji kembali. Untuk masalah dana, perbaiki dan ulangi pengujian sebelum memproses deposit baru.

---

## Roadmap

Urutan mengikuti hasil pilot dan gate masing-masing.

- Self-paced, learning path, dan opsi milestone escrow, grace pass, atau perpanjangan.
- Paid + cashback, hybrid, sponsored challenge, dan fee pengelolaan sponsor.
- BYOC atau hosted cohort bila ada mitra dan kebutuhan verifikasi. Gunakan zkTLS secara selektif.
- SDK publik, widget embed, dashboard no-code, embedded wallet, serta on-ramp/off-ramp bila ada kebutuhan.
- Sertifikat yang bisa dibagikan, SBT opt-in, reputasi dengan utilitas yang jelas, ZK privacy, verifiable zk grading, dan pemeriksaan identitas atau AI yang proporsional.
- Panel banding lanjutan bila volume membutuhkan, serta eksplorasi multi-chain.
- DeFi yield atas dana escrow dikeluarkan dari roadmap v1.1.

---

## Implementation notes

Default simulasi hanya boleh hidup di konfigurasi devnet. Mainnet memakai konfigurasi terpisah dan dinonaktifkan sampai §12 terpenuhi. Pooled reward tetap dinonaktifkan. Parameter TBD untuk dana nyata memerlukan keputusan eksplisit sebelum deployment atau aktivasi.

### Program Registry

- Catat integrator, creator, course, dan versi policy. Kunci mint, pokok, tarif slash, tujuan dana, jadwal, grace atau retake, tenggat review dan banding, serta rujukan rubrik pada saat enrollment. Validasi terhadap cap protocol.
- Gunakan policy baru untuk commitment baru. Jangan ubah syarat atau penerima dana commitment aktif lewat perubahan Registry.

### Escrow Vault

- Pisahkan saldo per commitment dan tolak mint yang berbeda dari konfigurasi. Uji pencatatan di unit terkecil USDC serta validasi bahwa cap per learner dan cap total berlaku di jalur deposit.
- Catat `active → provisional_fail → appealed → final → settled` untuk jalur banding, dengan transisi langsung ke final untuk lulus, gagal tanpa banding setelah window tutup, dan batal menurut §8. Dana tetap terkunci saat hasil sementara dan banding.
- Pause menolak enrollment dan deposit baru. Jalur banding, refund atau klaim yang sah, serta refund penuh saat timeout tetap tersedia. Jangan gunakan pause untuk membatalkan slash yang sudah final.
- Off-chain relayer mengirim transaksi otomatis. Jika relayer gagal atau token account tujuan belum ada, learner tetap bisa membuat ulang token account yang sah dan menyelesaikan klaim ke wallet terdaftar. Batasi biaya relayer dan catat SOL/rent sebagai biaya operasi terpisah.

### Verifier interface

- Ikat hasil ke commitment dan versi policy. Hanya verifier yang terdaftar boleh menerbitkan hasil. Setelah banding diajukan, putusan mensyaratkan otorisasi reviewer berbeda sesuai §8.
- Gunakan waktu mulai sengketa yang tercatat bersama hasil sementara. Tunda publikasi hasil sementara saat kanal pemberitahuan gagal. Batas review tetap menuju pembatalan dan refund penuh jika hasil belum diterbitkan.
- Jaga bukti dan alasan penilaian off-chain. Untuk B2B, periksa tanda tangan, penerbit, cakupan commitment, masa berlaku, serta penggunaan ulang attestation.

### Settlement + Credential

- Rekonsiliasi deposit, refund, dan slash per commitment terhadap transaksi Solana. Tulis transfer dan status settled dalam satu transaksi atomik. Jika transaksi gagal, commitment tetap bisa diselesaikan. Jalur relayer dan manual memakai instruksi settlement yang sama dengan perlindungan terhadap eksekusi ulang.
- Untuk mode harga yang dibuka kemudian, pisahkan ledger pokok escrow, pembayaran course, rebate prefunded, pendapatan fee, dan biaya operasi. Rekonsiliasi refund pembelian dan refund stake berdasarkan kebijakan masing-masing.
- Catat completion off-chain. Jangan aktifkan mint SBT atau skor reputasi di pilot.

---

## Pertanyaan terbuka / TBD

| Item | Keputusan yang diperlukan |
| --- | --- |
| Parameter uang nyata dan pasar | Setujui mode, yurisdiksi, cap per learner dan total, tarif slash, penerima forfeit, serta kebijakan refund. Wajib sebelum Tahap D. |
| Fee 10% dan pool | Putuskan fee dan pool secara terpisah. Jika pool disetujui, tetapkan rumus, cap bonus, dan tujuan seluruh saldo sisa sebelum aktivasi. |
| Monetisasi | Pilih pihak pembayar, harga B2C/B2B, revenue share paid course, dan anggaran reviewer. Uji dengan penawaran nyata. |
| Pengembangan course | Tentukan kapan membuka self-paced, durasi perpanjangan, grace pass, dan apakah milestone escrow memberi manfaat. |
| Credential dan pitching | Tinjau kebutuhan credential. Pitching ditunda. |

---

## LoveChain dan pitching

LoveChain v2 tetap menjadi ide cadangan untuk dibahas bersama mentor kelas. Pitching Lock-In ditunda.

---

## Langkah berikutnya

Tim menyepakati parameter uji, memilih satu course dan komunitas, lalu menjalankan uji manual dan devnet. Gunakan hasilnya untuk menilai adopsi, menyusun satu penawaran harga, dan menentukan kondisi pembukaan mainnet sebelum menerima deposit nyata.
