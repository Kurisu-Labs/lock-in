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

**Closed.** See the [Sprint 1 closeout](lock-in-phase-b-sprint-1-closeout.md) for the merged work, verification evidence, and manual test waiver.

### B1-01 — Kontrak learning path dan akses course

**Rakha · Done.** The learning path and private lab contract, generated types, and fixtures were approved and merged in [PR #29](https://github.com/Kurisu-Labs/lock-in/pull/29).

### B1-02 — Course kedua dan alur learning path

**Arya · Done.** The Course 2 overview and learning path UI were merged in [PR #27](https://github.com/Kurisu-Labs/lock-in/pull/27). Mock exercises remain limited to mock mode.

### B1-03 — Verifikasi PASS dan proteksi akses di server

**Rakha · Done.** The private routes verify the wallet session and on-chain prerequisite PASS. The implementation and its access tests were merged in [PR #30](https://github.com/Kurisu-Labs/lock-in/pull/30).

### B1-04 — Integrasi app dengan keputusan akses

**Arya · Done.** The live UI integration and wallet-session regression tests were merged in [PR #32](https://github.com/Kurisu-Labs/lock-in/pull/32).

### B1-05 — Smoke learning path di Devnet

**Rakha + Arya · Manual check waived.** The team closed the sprint using the automated suite, Devnet backend preflight, and signed-out browser check. The [closeout](lock-in-phase-b-sprint-1-closeout.md#verification-evidence) records the evidence and the unrun two-wallet Phantom check.

### PB-01 — Selaraskan janji reward dan aturan slash

**Rakha + Arya · On hold.** Resume when both owners schedule the [reward and slash discussion](lock-in-phase-b-development-plan.md#alignment-reward-dan-slash).

- [ ] Isi matriks hasil untuk PASS, tidak submit, FAIL, mundur, banding, dan timeout review. Untuk setiap hasil, tulis refund, kapan slash berlaku, sumber bonus, serta tujuan sisa dana.
- [ ] Catat apakah bonus adalah bagian dari slash, dana sponsor, atau mode terpisah. Tetapkan cara menyampaikan bonus kondisional dan siapa yang menanggung biayanya.
- [ ] Rekam putusan bersama dan poin yang masih terbuka. Rujuk hasilnya sebelum merancang pool self-paced dan sebelum menyetujui aturan dana Sprint 6.

## Sprint 2 — Self-paced dan perpanjangan

The approved [parallel workflow](lock-in-phase-b-sprints-2-6-workflow-proposal.md) assigns end-to-end ownership of Sprint 2 to Rakha. Arya can review shared interfaces and learner-facing deadline behavior.

**Closed for internal Devnet.** The [Devnet delivery](lock-in-self-paced-devnet-evidence.md) connects the application to the self-paced program. It verifies different learner cutoffs, one extension, independent settlement, and full principal refunds in the internal smoke cohort.

Review the policy, local model, and demo together at the end of Sprint 2 in [PR #35](https://github.com/Kurisu-Labs/lock-in/pull/35).

### B2-01 — Desain policy dan waktu self-paced

**Rakha · Design complete for the local prototype.** See the [self-paced policy design](lock-in-b2-01-self-paced-policy-design.md) for the timing rules and prototype examples.

- [ ] Tentukan kapan jam tiap learner mulai, formula cutoff dan review, dan syarat menggunakan satu perpanjangan sebelum cutoff. Tulis contoh dari dua waktu mulai berbeda beserta nilai timestamp yang diharapkan.
- [ ] Putuskan apakah demo membuktikan refund pokok dengan mode self-paced sederhana atau perlu window pengelompokan untuk pool. Catat keputusan tentang banding, timeout, dan settlement manual. Review kompatibilitas jika bentuk policy atau instruksi berubah.

### B2-02 — Terapkan cutoff dan perpanjangan

**Rakha · Implemented.** The local timing, receipt, and refund model is included in [PR #35](https://github.com/Kurisu-Labs/lock-in/pull/35).

- [ ] Implementasikan policy tes dan simpan cutoff efektif yang sama untuk grading, app, dan settlement. Pakai sumber waktu yang disepakati.
- [ ] Tambahkan tes dua waktu mulai, perpanjangan pertama, permintaan duplikat, permintaan saat atau setelah cutoff, dan timeout. Verifikasi refund pokok dan jalur manual saat worker mati.
- [ ] Jika desain mengubah program, build Anchor dan cocokkan IDL. Jalankan cek web dan validator lokal yang terdampak.

### B2-03 — Tampilkan jadwal dan demo self-paced

**Rakha · Demo complete.** The [CLI demo](lock-in-b2-01-self-paced-policy-design.md#prototype-demo) shows both deadlines, the extension, and each learner's refund.

- [ ] Tampilkan cutoff, sisa waktu, status perpanjangan, dan tanda hasil final untuk learner. Refresh data setelah perpanjangan.
- [ ] Demo dua learner dengan cutoff berbeda dan satu perpanjangan valid. Catat rejection untuk perpanjangan ulang serta status settlement yang terlihat di app.

## Sprint 3 — Credential SBT

End-to-end owner: **Arya** (per [Phase B workflow proposal](lock-in-phase-b-sprints-2-6-workflow-proposal.md)). Rakha reviews issuer authority, on-chain data visibility, duplicate prevention, and additive HTTP contract.

### B3-01 — Rancang credential, issuer, dan privasi

**Arya · Done.** [B3-01 completion credential design](lock-in-b3-01-completion-credential-design.md) merged in [PR #36](https://github.com/Kurisu-Labs/lock-in/pull/36).

- [x] Tetapkan issuer, wallet penerima, ID credential, relasi dengan proof PASS, dan skema metadata minimum. Pilih mekanisme yang dapat memverifikasi sifat non-transferable di Devnet.
- [x] Tulis keputusan mengenai penerbitan ulang, opt-in, dan tier. Gunakan satu credential kelulusan sebagai baseline jika tier belum disepakati.

### B3-02 — Terbitkan dan verifikasi credential tes

**Arya · Done.** Token-2022 non-transferable issuance & verification APIs, `006_completion_credentials.sql`, automated tests, and Devnet proof ([B3-02 Devnet evidence](lock-in-b3-02-credential-devnet-evidence.md)).

- [x] Bangun jalur penerbitan yang memeriksa PASS dan wallet penerima. Buat identitas yang stabil agar pengulangan permintaan tidak menghasilkan credential ganda.
- [x] Uji PASS yang sah, bukti dari wallet lain, referensi salah, penerbitan ulang, dan aturan non-transferable. Simpan alamat dan signature credential tes bila diterbitkan di Devnet.

### B3-03 — Opt-in dari app dan demo credential

**Arya · Review.** Opt-in modal, verification status panel on `/verify/[id]`, mock/live demo flows (opt-in, cancel, already issued), and baseline tier decision (`PASS` only; grade tiers deferred until rubric thresholds and learner utility are agreed upon).

- [x] Tambahkan tindakan opt-in di halaman bukti lulus dan tampilkan status konfirmasi dan verifikasi credential. Jangan tampilkan nilai mentah atau link artefak di metadata publik.
- [x] Demo PASS yang memilih menerbitkan, wallet yang membatalkan tindakan, dan PASS yang sudah punya credential. Catat keputusan apakah tier dibutuhkan.

## Sprint 4 — Prototipe verifier B2B internal

End-to-end owner: **Arya** (per [Phase B workflow proposal](lock-in-phase-b-sprints-2-6-workflow-proposal.md)).

### B4-01 — Kontrak attestation

**Arya · Done.** [B4-01 B2B attestation contract](lock-in-b4-01-b2b-attestation-contract.md), OpenAPI `POST /v1/internal/b2b/attestations`, and Ed25519-verified shared fixtures (`contracts/fixtures/b2b-attestations.json` and `contracts/fixtures/http.json`).

- [x] Tentukan versi format, issuer dan kunci publiknya, policy, commitment, hasil, cluster atau domain, kedaluwarsa, dan identitas keputusan. Tetapkan bytes kanonik yang ditandatangani, aturan replay, serta respons issuer dicabut.
- [x] Simpan satu fixture sah dan fixture untuk signature tidak sah, issuer belum terdaftar, kedaluwarsa, policy berbeda, dan replay sebagai kontrak bersama.

### B4-02 — Validasi dan teruskan hasil ke jalur verifier

**Arya · Done.** Internal verifier (`apps/web/lib/server/b2b-verifier.ts`), `POST /v1/internal/b2b/attestations`, `007_b2b_attestations.sql`, and replay/scope/revocation tests (`apps/web/tests/b2b-attestation-verifier.test.ts`).

- [x] Implementasikan validator internal dengan registry kunci simulasi. Teruskan hasil sah melalui jalur review yang sudah ada setelah state dan scope commitment diverifikasi.
- [x] Uji bahwa satu attestation menghasilkan satu keputusan. Uji replay identik dan replay dengan isi berbeda, serta pastikan hasil yang ditolak tidak membuat keputusan baru.

### B4-03 — Contoh integrator dan catatan kesiapan Tahap C

**Arya · Done.** Thin TypeScript SDK (`apps/web/lib/b2b/sdk.ts`), runnable demo (`npm run demo:b2b`), SDK/demo tests (`apps/web/tests/b2b-sdk-b4-03.test.ts`), and [B4-03 integrator guide & Phase C notes](lock-in-b4-03-b2b-integrator-guide-and-phase-c-notes.md).

- [x] Buat satu klien contoh internal, dokumentasikan payload, cara verifikasi, status, dan retry. Jalankan demo satu hasil sah dan satu penolakan.
- [x] Catat pekerjaan tersisa untuk integrasi mitra, termasuk cara mendaftarkan dan mencabut issuer. Bawa kebutuhan SDK publik atau zkTLS ke perencanaan Tahap C.

## Sprint 5 — Reputasi

End-to-end owner: **Arya** (per [Phase B workflow proposal](lock-in-phase-b-sprints-2-6-workflow-proposal.md)).

### B5-01 — Sepakati manfaat dan aturan challenge

**Arya · Done.** [B5-01 reputation challenge rules](lock-in-b5-01-reputation-challenge-rules.md) defines `solana-escrow-audit-challenge`, deduplication by `courseId`, approved policy allowlist rules, and additive OpenAPI endpoints.

- [x] Pilih satu manfaat konkret. Usulan awal adalah akses ke satu challenge tes untuk wallet yang punya dua kelulusan dari course berbeda.
- [x] Tetapkan unit deduplikasi, policy mana yang diakui, dan informasi yang ditampilkan ke learner. Catat kriteria sebagai aturan yang bisa diuji.

### B5-02 — Hitung kelayakan challenge

**Arya · Done.** Server eligibility engine (`reputation-service.ts`), server-only challenge content (`escrow-audit-challenge.ts`), private routes (`GET /v1/reputation/challenge`, `GET /v1/challenges/[slug]`), and unit/bundle tests.

- [x] Gunakan kelulusan yang terverifikasi dan hilangkan penghitungan ganda untuk course yang sama sesuai policy. Ikat hasil ke wallet dari sesi.
- [x] Uji kelayakan untuk dua PASS yang berbeda, satu PASS, kelulusan duplikat, dan bukti milik wallet lain.

### B5-03 — Tampilkan eligibilitas dan demo challenge

**Arya · Done.** Eligibility view (`/challenges`), server-gated challenge workspace (`/challenges/solana-escrow-audit-challenge`), qualified vs locked demo flows, and UI/integration tests.

- [x] Tampilkan mana yang sudah dihitung, apa yang masih dibutuhkan, dan langkah masuk challenge bagi wallet yang memenuhi syarat.
- [x] Demo satu wallet yang memenuhi syarat dan satu yang belum memenuhi. Verifikasi akses langsung ke challenge memakai aturan server yang sama.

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
