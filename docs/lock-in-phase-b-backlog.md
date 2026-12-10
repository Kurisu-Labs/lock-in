# Lock-In — Backlog Phase B

Use the [Vercel Preview runbook and manual checklist](lock-in-phase-b-preview.md) for the internal closeout walkthrough.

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

### PB-01 — Reward and slash rules

**Rakha + Arya · Devnet decision recorded.** Open self-paced Learn uses a fixed
10% bonus reserved at lock from a pool initially funded by Lock-In or a sponsor.
Final FAIL deductions replenish the pool. See the
[approved rules and funding behavior](lock-in-protocol-site-handoff.md#pb-01-decision-for-open-self-paced-learn).

- [x] Record funding, the fixed bonus, and settlement for PASS, final FAIL, and cancellation in open self-paced Devnet.
- [ ] Decide the final early-withdrawal rule, broader payment modes, and any real-funds rollout under the Final Plan.

### Protocol site — Homepage, Showcase, and Docs

**Arya · Ready.** Build `apps/protocol` using the
[Protocol site handoff](lock-in-protocol-site-handoff.md#first-pr-acceptance).
The first PR links to Learn, provides a runnable repo-local integration
quickstart, and keeps the existing Learn build independent.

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

**Arya · Done.** Thin TypeScript SDK (`apps/web/lib/b2b/sdk.ts`), runnable demo (`npm run demo:b2b`), SDK/demo tests (`apps/web/tests/b2b-sdk-b4-03.test.ts`), [B4-03 integrator guide & Phase C notes](lock-in-b4-03-b2b-integrator-guide-and-phase-c-notes.md), and on-chain worker execution + status endpoint (`b2b-worker.ts`, `008_b2b_onchain_execution.sql`, `GET /v1/internal/b2b/attestations/{issuerId}/{decisionId}`).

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

## Sprint 6 — Paid + cashback and Hybrid

The approved Hybrid Devnet scope for B6-01 through B6-03 is implemented. See the
[runbook and finalized results](lock-in-hybrid-devnet.md) and the
[local reconciliation examples](lock-in-sprint-6-payment-ledger.md). The broader
product payment policy remains open under PB-01.

### B6-01 — Define payment flows

**Rakha · Implemented for Hybrid Devnet.** The Test USDC rules define the
creator payment, sponsor prefund, stake, refund, and cancellation. Hybrid uses
the v2 withdrawal, appeal, and reserve rules. Paid + cashback without stake
remains a synthetic comparison until PB-01.

### B6-02 — Reconcile balances

**Rakha · Implemented.** The local ledger reconciles each funding stream and
tests replay. The validator covers PASS, final FAIL, and timeout cancellation.
The Devnet run reconciles PASS and timeout cancellation with two wallets.

### B6-03 — Show checkout and settlement terms

**Rakha · Implemented for Hybrid Devnet.** Checkout shows the price, stake,
cashback, and refund terms. My Progress shows how the course price and
cashback settled. The broader choice of payment mode and costs follows PB-01.
