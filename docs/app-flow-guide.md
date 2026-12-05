# Lock-In Phase A: Application Flow & Page Architecture Guide

Dokumen ini menjadi panduan terpadu untuk seluruh alur aplikasi, arsitektur halaman, komponen, state, dan integrasi **Lock-In Phase A** (pilot B2C terkurasi di **Solana Devnet**). Seluruh isi diselaraskan dengan dokumen sumber kebenaran di repository:

- Strategi & aturan protocol: [Lock-In Final Plan v1.1](./lock-in-final-plan-v1.1.md)
- Ruang lingkup & kriteria pilot: [Phase A PRD](./prd.md)
- Kontrak program & handoff A/B: [Development Handoff](./development-handoff.md)
- Pembagian kerja A0–A6: [Backlog](./backlog.md)
- Arah visual & guardrails UI: [DESIGN.md](../DESIGN.md)
- Kontrak HTTP & fixture: [OpenAPI Phase A](../contracts/lock-in-phase-a.openapi.yaml), [HTTP Fixtures](../contracts/fixtures/http.json), [Settlement Fixtures](../contracts/fixtures/settlement.json)

---

## 1. Tujuan Project & Batasan Phase A

### 1.1 Tujuan Inti
Lock-In adalah aplikasi komitmen belajar (*Commitment as a Service / CaaS*) berbahasa Inggris (**English-first**) yang didukung program escrow di **Solana**. Masalah yang diselesaikan adalah rendahnya *completion rate* kursus online: learner mengunci dana komitmen sebelum belajar dengan rubrik, batas waktu, konsekuensi slash, dan jalur banding yang transparan sejak awal.

### 1.2 Ruang Lingkup Pilot (Phase A)
- **Cohort & Course:** 1 cohort undangan tertutup (target 20–30 dev/learner Web3), 1 course pendek buatan tim (`Solana Foundations`, durasi usulan 14 hari), 1 versi rubrik tetap (`solana-foundations-v1`).
- **Jaringan & Aset:** Solana Devnet, token tes 6 desimal berlabel wajib **`Test USDC · Devnet`** di setiap route.
- **Mode & Kebijakan Default Pilot:** `Free + stake` seragam `20.00 Test USDC` (`20000000` unit terkecil), tarif slash kegagalan final `5000 bps` (50% = `10.00` kembali, `10.00` ke alamat penerima slash simulasi), **0% protocol fee**, **0% bonus pool**, **1 retake** sebelum *cutoff*, **0 grace pass**.
- **Batas Waktu Review & Banding:** Review awal maks **48 jam** (`172800` detik) sejak *cutoff*; window pengajuan banding **72 jam** (`259200` detik) sejak *provisional fail* dipublikasikan; keputusan banding oleh **reviewer berbeda** maks **72 jam** (`259200` detik) sejak pengajuan banding.
- **Wallet Referensi:** Ekstensi desktop **Phantom** milik learner sendiri di Devnet (tanpa email login, tanpa embedded wallet, tanpa card on-ramp).

### 1.3 Pembagian Sumber Kebenaran (*Source of Truth*)
| Lapisan | Sumber Kebenaran | Data yang Dikelola |
| :--- | :--- | :--- |
| **Program Solana (Anchor)** | Pemilik: Rakha (A) | `CohortPolicy` (snapshot immutable), `EnrollmentPermit`, `Commitment` (state, timestamp transisi, outcome, `FinalFunds`), `Vault` escrow per commitment, transfer refund/slash atomik. |
| **Next.js Private API + PostgreSQL** | Pemilik: Arya (B) | Daftar undangan, challenge & sesi wallet (`HttpOnly` cookie), konten course & rubrik berversi, submission & idempotency receipt, alasan keputusan privat, log reviewer, reminder, dan worker sinkronisasi/settlement. |
| **UI Web App (`apps/web`)** | Pemilik: Arya (B) | Tampilan proyeksi dari API + transaksi langsung ke Anchor IDL lewat wallet learner. UI **tidak pernah** menghitung slash final dari input client dan **tidak pernah** menampilkan lock/settlement berhasil sebelum terverifikasi di chain. |

---

## 2. Diagram Alur Aplikasi & State Machine

### 2.1 Sitemap & User Journey End-to-End

```mermaid
flowchart TD
    Home["/ (Landing & Cohort Overview)"]
    Course["/courses/solana-foundations (Curriculum, Practice Quiz, Rubric & Graded Submit)"]
    Rules["/rules (Pre-Lock Policy Disclosures & Commitment Lock)"]
    Dash["/dashboard (Learner Commitment Command Center)"]

    AuthModal["Modal: Connect Phantom & Sign Challenge"]
    LockModal["Modal: Confirm Lock 20.00 Test USDC"]
    WithdrawModal["Modal: Request Withdrawal (Danger Confirm)"]
    AppealModal["Modal: Submit Appeal + Private Evidence"]

    Home -->|"Review rules & commitment"| Rules
    Home -->|"Preview course & practice quiz"| Course
    Home -->|"Open dashboard"| Dash

    Rules -->|"Not signed in"| AuthModal
    Dash -->|"Not signed in (401)"| AuthModal
    AuthModal -->|"Session cookie active"| Rules
    AuthModal -->|"Session cookie active"| Dash

    Rules -->|"Eligible + checkboxes accepted"| LockModal
    LockModal -->|"openCommitment tx confirmed"| Dash

    Dash -->|"ACTIVE: Go to course & submit"| Course
    Course -->|"POST /v1/me/submissions (201/200)"| Dash
    Dash -->|"ACTIVE before deadline"| WithdrawModal
    WithdrawModal -->|"requestWithdrawal tx confirmed"| Dash

    Dash -->|"PROVISIONAL_FAIL before appealClosesAt"| AppealModal
    AppealModal -->|"appeal tx confirmed"| Dash

    Dash -->|"FINAL (Relayer offline or manual claim)"| Settle["settleCommitment tx (Refund / Slash)"]
    Settle -->|"Confirmed on Devnet"| Dash
```

### 2.2 Commitment State Machine & Batas Waktu On-Chain

Semua transisi status dan perbandingan batas waktu mengikuti **waktu program Solana**: tindakan sebelum tenggat memakai `<`, sedangkan finalisasi tanpa banding dan timeout memakai `>=`.

```mermaid
stateDiagram-v2
    [*] --> NO_COMMITMENT: Wallet connected (canEnroll true/false)

    NO_COMMITMENT --> ACTIVE: openCommitment (Learner signs, transfers 20 Test USDC)

    ACTIVE --> ACTIVE: requestWithdrawal (Learner, now < deadline; accelerates cutoffAt)
    ACTIVE --> FINAL_PASS: recordPass (Verifier, now < cutoff + 48h)
    ACTIVE --> PROVISIONAL_FAIL: recordProvisionalFail (Verifier, now >= cutoff & now < cutoff + 48h)
    ACTIVE --> FINAL_CANCELLED: cancelTimedOut (Anyone, now >= cutoff + 48h)
    ACTIVE --> FINAL_CANCELLED: cancelIncident (Operator, documented incident)

    PROVISIONAL_FAIL --> APPEALED: appeal (Learner, now < appealClosesAt, 72h window)
    PROVISIONAL_FAIL --> FINAL_FAIL: finalizeUnappealedFail (Anyone, now >= appealClosesAt)
    PROVISIONAL_FAIL --> FINAL_CANCELLED: cancelIncident (Operator)

    APPEALED --> FINAL_PASS: resolveAppeal PASS (Different Reviewer, now < appealReviewDueAt, 72h)
    APPEALED --> FINAL_FAIL: resolveAppeal FAIL (Different Reviewer, now < appealReviewDueAt)
    APPEALED --> FINAL_CANCELLED: resolveAppeal CANCELLED (Different Reviewer)
    APPEALED --> FINAL_CANCELLED: cancelTimedOut (Anyone, now >= appealReviewDueAt)
    APPEALED --> FINAL_CANCELLED: cancelIncident (Operator)

    FINAL_PASS --> SETTLED: settleCommitment (Relayer or Learner, 20 refund / 0 slash)
    FINAL_FAIL --> SETTLED: settleCommitment (Relayer or Learner, 10 refund / 10 slash)
    FINAL_CANCELLED --> SETTLED: settleCommitment (Relayer or Learner, 20 refund / 0 slash)

    SETTLED --> [*]
```

### 2.3 Sequence Diagram: Auth, Lock, Submit, Review, Appeal & Settlement

```mermaid
sequenceDiagram
    actor Learner as Learner (Browser + Phantom)
    participant API as Next.js API + PostgreSQL
    participant Chain as Solana Program (Anchor Devnet)
    participant Ops as Operator CLI / Sync Worker

    Note over Learner,API: 1. Wallet Authentication
    Learner->>API: POST /v1/auth/challenge (wallet)
    API-->>Learner: 201 WalletChallenge (5 min TTL, origin + devnet bound)
    Learner->>Learner: Phantom signs UTF-8 message (base64 64-byte sig)
    Learner->>API: POST /v1/auth/session (challengeId, signature)
    API-->>Learner: 200 { wallet } + Set-Cookie: lockin_session (HttpOnly)

    Note over Learner,Chain: 2. Pre-Lock Check & Commitment Lock
    Learner->>API: GET /v1/course & GET /v1/me/commitment
    API->>Chain: Read CohortPolicy, EnrollmentPermit, Commitment PDA
    API-->>Learner: 200 { canEnroll: true, commitment: null }
    Learner->>Chain: openCommitment tx (transfers 20 Test USDC to Vault PDA)
    Chain-->>Learner: Tx confirmed (state = ACTIVE)
    Learner->>API: Refresh GET /v1/me/commitment

    Note over Learner,API: 3. Work Submission (Idempotent, max 2 attempts)
    Learner->>API: POST /v1/me/submissions (Idempotency-Key, answers, artifactUrl)
    API->>Chain: Verify active commitment & cutoffAt
    API-->>Learner: 201 SubmissionReceipt (submissionId, attempt, receivedAt)

    Note over Ops,Chain: 4. Review & Optional Appeal
    Ops->>API: Store private review reason & reviewer ID before chain publish
    alt Rubric met
        Ops->>Chain: recordPass (state FINAL, outcome PASS)
    else Rubric not met after cutoff
        Ops->>Chain: recordProvisionalFail (PROVISIONAL_FAIL, 72h appeal window)
        Learner->>Chain: appeal tx before appealClosesAt (state APPEALED)
        Ops->>Chain: resolveAppeal by different reviewer (state FINAL PASS/FAIL/CANCELLED)
    end

    Note over Learner,Ops: 5. Atomic Settlement (Auto Relayer or Manual Claim)
    Ops->>Chain: settleCommitment (or Learner calls directly if relayer offline)
    Chain-->>Learner: Atomic SPL transfer (Refund to learner ATA + Slash to policy ATA, state SETTLED)
    Learner->>API: GET /v1/me/commitment (state SETTLED, FinalFunds verified)
```

### 2.4 Alur Dana & Konservasi Saldo (Pilot Default)

```mermaid
flowchart LR
    Deposit["Learner Locks 20.00 Test USDC (20000000 units)"] --> Vault["Escrow Vault PDA (1 Vault per Commitment)"]
    Vault --> Final{"Final On-Chain Outcome"}

    Final -->|"PASS (Initial or Appeal Overturned)"| RefundPass["20.00 Test USDC Refund to Learner ATA (Slash: 0)"]
    Final -->|"CANCELLED (48h/72h Timeout or Incident)"| RefundCancel["20.00 Test USDC Refund to Learner ATA (Slash: 0)"]
    Final -->|"FAIL (Unappealed, Appeal Upheld, or Withdrawn Fail)"| SplitFail["Integer Math: slash = floor(20000000 * 5000 / 10000)"]

    SplitFail --> RefundFail["10.00 Test USDC Refund to Learner ATA"]
    SplitFail --> SlashFail["10.00 Test USDC to Fixed Policy Slash Destination (Fee: 0, Bonus: 0)"]
```

---

## 3. Peta Halaman & Arsitektur Route (`apps/web/app/`)

Aplikasi Phase A sengaja dibatasi pada **4 halaman utama learner** + **Global App Shell** + **4 Modal Interaktif** + **1 Dev Scenario Drawer (khusus mode mock A3)**. Tidak ada halaman ekstra atau link navigasi mati (selaras `antislop` R-24 & C-3).

| Route | File Next.js | Peran Utama | Akses | Notch Tab Hero (`DESIGN.md`) |
| :--- | :--- | :--- | :--- | :---: |
| `/` | `apps/web/app/page.tsx` | Landing & ringkasan cohort aktif | Publik | Ya (Landing Hero) |
| `/rules` | `apps/web/app/rules/page.tsx` | Pengungkapan penuh aturan, preview dana, & eksekusi lock | Publik (baca); Wallet + Permit (lock) | Tidak |
| `/courses/solana-foundations` | `apps/web/app/courses/solana-foundations/page.tsx` | Materi course, *practice quiz*, rubrik, & form *graded submission* | Publik (materi, practice, rubrik); `ACTIVE` (submit) | Ya (Course Hero) |
| `/dashboard` | `apps/web/app/dashboard/page.tsx` | Pusat kendali status commitment, countdown, withdraw, appeal, timeout, & settlement | Wallet Sign-In (menampilkan prompt connect bila `401`) | Tidak (Shell 8+4) |

---

## 4. Global App Shell, Modal & Dev Tooling (`apps/web/app/layout.tsx` & `_components/`)

Komponen berikut hadir lintas halaman dan wajib memegang aturan [DESIGN.md](../DESIGN.md) (`Dial: ENERGY 2 / RHYTHM 2 / MOTION 2`):

### 4.1 Global Persistent Shell
1. **Pre-Paint Theme Script (`<head>`):** Membaca `localStorage` / `prefers-color-scheme` sebelum *first paint* agar dark mode ("Late-night study") tidak pernah berkedip terang.
2. **Skip Link (`Skip to main content`):** Target keyboard pertama menuju `#main-content`.
3. **Persistent Environment Strip:** Baris tipis permanen di paling atas pada setiap route berlabel **`Test USDC · Devnet`** (role status `warning` dengan ikon + teks, bukan warna saja). Pada mode simulasi A3 (`LOCKIN_MODE=mock`), tambahkan penanda jujur `Local simulation`.
4. **Top Navigation Header (1 baris di desktop maupun mobile 390px):**
   - **Kiri:** Wordmark **`LOCK-IN`** dengan motif *latch cut* (`aria-label="Lock-In"`, mask hilang saat `forced-colors: active`).
   - **Tengah (Desktop):** 4 tautan nyata saja: `Overview` (`/`), `Rules` (`/rules`), `Course` (`/courses/solana-foundations`), `Dashboard` (`/dashboard`). Status aktif ditandai warna `--maroon` + bobot + garis indikator (bukan warna saja).
   - **Kanan:**
     - **Wallet Chip:** Menampilkan status `Disconnected` (chip tenang, bukan primary CTA di halaman dashboard disconnected), `Connecting` (spinner), `Connected` dengan dot status + alamat **Solana Base58** disingkat mis. `AG9Z…JDWM` (mono, `white-space: nowrap`, **bukan** prefix `0x` EVM seperti typo kecil di `DESIGN.md` L127) + tombol salin alamat, atau `Wrong network` (danger outline + `Switch to Devnet`).
     - **Light / Dark Theme Toggle:** Tombol ber-`aria-label`, kedua tema terverifikasi kontrasnya.
     - **Mobile Menu Trigger (<768px):** Membuka *navigation sheet* (Escape menutup, fokus kembali ke trigger, target sentuh min 44px).
5. **Minimal Footer:** Hanya tautan yang benar-benar ada (navigasi 4 route utama, keterangan `Solana Devnet pilot · No real funds`, dan versi rubrik aktif dari `GET /v1/course`). Tanpa 4 kolom template palsu.

### 4.2 Empat Modal Global (Focus-Trapped, Esc & Backdrop Close)
| Modal | Dipicu Dari | Isi Wajib | Aksi & Gaya Tombol |
| :--- | :--- | :--- | :--- |
| **1. Wallet Connect & Sign-In** | Wallet chip, `/rules`, `/dashboard` (saat `401`) | Deteksi Phantom desktop, cek cluster Devnet, jelaskan pesan challenge 5 menit (`POST /v1/auth/challenge` → sign UTF-8 → base64 64-byte → `POST /v1/auth/session`). Tampilkan error jelas untuk penolakan user, `401 CHALLENGE_INVALID`, `429`, atau `503`. | Primary: `Sign in with Phantom` · Secondary: `Cancel` |
| **2. Confirm Commitment Lock** | `/rules` (tombol `Lock 20.00 Test USDC`) | Ringkasan final: pokok `20.00 Test USDC`, pass = `20.00` kembali, fail = `10.00` kembali + `10.00` ke alamat slash simulasi, tanggal cutoff (lokal + UTC), konfirmasi bahwa transaksi Devnet menunggu finalisasi chain. | Primary: `Confirm & sign transaction` · Secondary: `Go back` |
| **3. Request Withdrawal** | `/dashboard` (saat `ACTIVE` sebelum deadline) | Peringatan tegas: mundur menutup submission baru, mempercepat `cutoffAt` menjadi waktu transaksi sekarang, bukti yang sudah masuk tetap dinilai, dan bila gagal tetap kena slash `50%` (tanpa diskon progres). | **Satu-satunya filled danger button di produk:** `Confirm withdrawal` · Secondary: `Keep studying` |
| **4. Submit Appeal** | `/dashboard` (saat `PROVISIONAL_FAIL` sebelum `appealClosesAt`) | Ringkasan alasan gagal awal, tenggat banding, penjelasan bahwa transaksi `appeal` mengunci escrow di chain dan reviewer berbeda wajib memutus dalam 72 jam, serta panduan kanal dukungan privat untuk mengirim bukti banding opsional setelah transaksi tercatat. | Primary: `Sign appeal transaction` · Secondary: `Cancel` |

### 4.3 Dev-Only Scenario Simulator Drawer (Khusus A3 / `LOCKIN_MODE=mock`)
- **Penempatan:** Disematkan di pojok kiri bawah dalam keadaan terlipat (`Dev: fixture`), tidak pernah diletakkan di atas konten utama learner (`DESIGN.md` §6).
- **Kontrol:** Menggunakan **radio group** (bukan tab) agar developer dan reviewer dapat berpindah antar semua fixture di [http.json](../contracts/fixtures/http.json):
  - *Auth & Error:* `unauthenticated` (401), `chainUnavailable` (503)
  - *Pre-Lock:* `eligible` (`canEnroll: true, commitment: null`), `noPermit` (`canEnroll: false, commitment: null`)
  - *Active Flow:* `active`, `retakeAvailable`, *(tambahan mock A3: `withdrawn` dengan `withdrawnAt != null`)*
  - *Review & Appeal:* `provisionalFail`, `appealed`
  - *Final & Settled:* `finalPass`, *(tambahan mock A3: `finalFail`)*, `reviewTimedOut` (`FINAL / CANCELLED`), `settledPass`, `settledFail`, `appealOverturned` (`SETTLED / PASS`)
  - *Submission Mock Mode (di `/courses/solana-foundations`):* `submissionAccepted` (201), `submissionReplay` (200), `submissionConflict` (409), `submissionClosed` (409).
- **Aturan Produksi/Devnet Live:** Disembunyikan otomatis saat `LOCKIN_MODE !== "mock"`.

---

## 5. Spesifikasi Detail Per Halaman

> **Aturan Umum Copy & Data (Berlaku di Semua 4 Halaman):**
> - Seluruh teks UI berbahasa **Inggris** (English-first), lugas, sudut pandang orang kedua (*"you"*), tanpa *em dash* (`—`), tanpa emoji dekoratif, tanpa buzzword AI, tanpa testimoni atau statistik palsu.
> - **Semua angka uang, bps, attempt, dan durasi** wajib ditarik dari data `GET /v1/course` / `SETTLEMENT_POLICY` dan diformat dengan `BigInt` (`formatUsdcAmount`) + `JetBrains Mono` + `tabular-nums` + `white-space: nowrap`.
> - **Semua deadline** wajib menampilkan **waktu lokal browser + timestamp UTC eksak** (contoh: `Jan 15, 2027, 07:00 WIB (2027-01-15T00:00:00Z)`).
> - Maksimal **1 primary CTA** (`--maroon`) dan maksimal **1 aksen brass** (`--brass`) per layar.

---

### Halaman 1: `/` — Landing & Cohort Overview

- **File:** `apps/web/app/page.tsx`
- **Pekerjaan Utama Halaman:** Menjelaskan secara jujur apa itu Lock-In Pilot, menampilkan ringkasan kebijakan cohort aktif, dan mengarahkan learner ke `/rules` (sebelum mengunci) atau `/courses/solana-foundations` (untuk melihat materi lebih dulu).
- **Sumber Data:** `GET /v1/course` (fixture: `course`), opsional cek status sesi untuk menyesuaikan CTA sekunder ke `/dashboard`.
- **Layout (`DESIGN.md`):** Panel-panel membulat (`28px` desktop / `20px` mobile) mengapung di atas `--bezel`. Hero panel memakai `--hero-grad` dan **Notch Tab** di atas, diikuti garis *latch line* 2px maroon. Ritme seksi bervariasi (tidak mengulang pola kartu seragam).

#### Konten Per Section di `/`
1. **Hero Panel (dengan Notch Tab):**
   - Headline `display-xl` (`Archivo` stretch 112–125%), dengan satu kata kunci memakai motif *latch cut* (contoh: `Finish your Solana course, backed by escrow.`).
   - Subheadline singkat dan jujur: menjelaskan cohort undangan Devnet memakai `Test USDC`, tanpa uang nyata, dengan rubrik & jalur banding tetap.
   - **Primary CTA (satu-satunya tombol maroon terisi):** `Review rules & commit` → `/rules`.
   - **Secondary CTA (outline):** `Preview course & practice quiz` → `/courses/solana-foundations`.
   - **Cohort Snapshot Strip (data asli dari `GET /v1/course`, bukan stat palsu):** Nama course (`Solana Foundations`), pokok stake (`20.00 Test USDC`), batas enrollment & deadline course (lokal + UTC), dan status enrollment (`Open` / `Paused`).
2. **Alur Komitmen Nyata (Commit Flow Strip — 3 fase faktual Lock-In):**
   - *(Catatan R-05/R-37: hindari bentuk template 3 kartu ikon bulat 1-2-3 yang identik; gunakan strip ledger bernomor gelap `--ink` pill sesuai `DESIGN.md` §6 yang memetakan alur nyata protocol)*:
     1. **Read rules & lock escrow** — Hubungkan Phantom Devnet, tinjau rubrik & konsekuensi dana, lalu kunci `20.00 Test USDC` ke vault on-chain.
     2. **Complete modules & submit work** — Pelajari materi, kerjakan *practice quiz*, lalu kirim jawaban quiz + tautan artefak HTTPS sebelum cutoff (termasuk 1 retake bila tersedia).
     3. **Verify, appeal if needed, & settle** — Reviewer memeriksa dalam 48 jam. Gagal bersifat sementara selama 72 jam untuk banding ke reviewer berbeda. Settlement berjalan otomatis via relayer atau lewat klaim manual.
3. **Settlement Outcome Preview Table (dari `cohort.openingPreview`):**
   - Tabel jelas 4 kolom: `Outcome` | `Refund to your wallet` | `Slashed amount` | `Condition`
   - Baris `PASS`: `20.00 Test USDC` | `0.00 Test USDC` | Submission meets published rubric (`solana-foundations-v1`).
   - Baris `FAIL (after appeal window)`: `10.00 Test USDC` | `10.00 Test USDC` (`50%`) | Cutoff missed, withdrawal with failing work, or appeal upheld.
   - Baris `CANCELLED (timeout / incident)`: `20.00 Test USDC` | `0.00 Test USDC` | Initial review (>48h), appeal review (>72h), or operator incident cancellation.
   - Di mobile (390px): tabel berubah menjadi baris label/nilai bertumpuk tanpa memotong angka.
4. **Active Course Preview Panel:**
   - Judul (`course.title`), deskripsi (`course.description`), versi rubrik (`course.rubricVersion`), ringkasan cakupan modul, dan link langsung `Open course workspace` → `/courses/solana-foundations`.

#### State yang Wajib Ditangani di `/`
- **Loading:** Skeleton terstruktur untuk hero snapshot & tabel outcome (menyebut *"Loading active cohort policy..."*).
- **Course 404 (`COHORT_NOT_FOUND`):** Empty state jujur: *"No cohort is currently published for enrollment."*
- **Error 503 (`TEMPORARILY_UNAVAILABLE`):** Banner error jelas dengan tombol `Retry`.
- **Enrollment Paused (`cohort.enrollmentPaused === true`):** Badge netral/warning jelas *"Enrollment paused"* pada snapshot cohort; CTA tetap mengarah ke `/rules` untuk melihat detail status & jalur recovery.

---

### Halaman 2: `/rules` — Pre-Lock Rules, Policy Disclosures & Commitment Lock

- **File:** `apps/web/app/rules/page.tsx`
- **Pekerjaan Utama Halaman:** Menjadi gerbang kepercayaan sebelum learner menandatangani transaksi `openCommitment`. Learner harus memahami seluruh aturan, risiko, jadwal, dan tujuan dana sebelum mengunci token tes.
- **Sumber Data:** `GET /v1/course` + `GET /v1/me/commitment` (jika sudah sign-in) + Anchor IDL `openCommitment` (A4) / simulasi lock (A3).
- **Layout (`DESIGN.md`):** Tanpa notch tab. Layout 2 kolom di desktop (8 kolom rincian aturan & pengungkapan + 4 kolom panel aksi *Eligibility & Lock* yang lengket/terstruktur rapi; 1 kolom di mobile).

#### Konten Per Section di `/rules`
1. **Page Header:** Judul `h1` (`Commitment Rules & Pre-Lock Disclosure`), versi rubrik aktif (`solana-foundations-v1`), cluster (`devnet`), dan alamat kontrak (`programId`, `cohortAddress`, `testMint` dalam `JetBrains Mono` dengan tombol salin).
2. **Financial Terms & Settlement Table:**
   - Pokok stake (`20.00 Test USDC`, 6 desimal), tarif slash (`5000 bps` / 50%), hasil lengkap untuk `PASS`, `FAIL`, dan `CANCELLED`.
   - **Slash Destination Address:** Menampilkan alamat penerima slash simulasi yang terkunci di policy *(lihat Bagian 7 terkait penambahan field `slashDestination` di OpenAPI; selama A3 mock, ambil dari konstanta policy terpusat dan tandai dengan jelas sebagai alamat simulasi Devnet)*.
   - **Fee & Bonus Disclosure:** Secara eksplisit menyatakan `Protocol slash fee: 0%`, `Pooled bonus: 0`, dan `Network transaction fee`: jelaskan biaya SOL Devnet saat learner menandatangani lock/withdraw/appeal serta subsidi relayer terbatas untuk settlement (+ klaim manual tetap tersedia).
3. **Timeline & Boundaries (`<` vs `>=`):**
   - Enrollment opens (`enrollmentOpensAt`), Enrollment closes (`enrollmentClosesAt`), Course submission deadline (`courseDeadlineAt`) — semuanya dalam **waktu lokal + UTC eksak**.
   - Aturan ketat batas detik UTC: submission harus diterima **sebelum** (`<`) `cutoffAt`; pengajuan mundur mempercepat `cutoffAt`.
   - Tenggat review awal (`48 hours`), window pengajuan banding (`72 hours`), dan batas putusan reviewer banding berbeda (`72 hours`), plus hak refund penuh saat timeout.
4. **Attempts, Withdrawal, Rubric & AI Policy:**
   - Maksimal `2` attempt (`1` attempt awal + `1` retake setelah attempt pertama gagal pemeriksaan rubrik sebelum cutoff).
   - `0` grace pass pada pilot.
   - Aturan mundur: menutup submission baru, bukti yang sudah masuk tetap dinilai, kegagalan tetap memakai tarif slash 50% (tanpa diskon progres).
   - Aturan penggunaan AI: bantuan AI diizinkan untuk artefak selama memenuhi kriteria rubrik `solana-foundations-v1` yang dipublikasikan.
   - Tautan langsung ke `Inspect full rubric & try practice quiz` → `/courses/solana-foundations`.
5. **On-Chain Privacy & Authority Disclosure (`v1.1 §9 & §12`):**
   - Pengungkapan jujur: jawaban quiz, skor, artefak, dan alasan reviewer disimpan privat off-chain, **tetapi** pola transaksi deposit dan settlement di Solana bersifat publik dan dapat dikaitkan dengan wallet Anda.
   - Penjelasan singkat peran Verifier (menerbitkan hasil), Reviewer Banding berbeda, Operator (pembatalan insiden / pause enrollment baru), dan Relayer (settlement otomatis).
6. **Side Panel: Eligibility, Risk Checkboxes & Lock Action:**
   - **Jika belum connect / `401`:** Menampilkan status `Wallet not connected` + Primary CTA `Connect Phantom to check eligibility`.
   - **Jika `503`:** Error state eksplisit (*"Cannot verify Devnet eligibility right now"*) + `Retry` (tombol lock nonaktif).
   - **Jika `canEnroll: false, commitment: null` (`noPermit`):** Status netral `Invite required` — menjelaskan bahwa cohort pilot ini bersifat undangan tertutup dan wallet aktif belum memiliki *EnrollmentPermit* (dengan link ke `/courses/solana-foundations` untuk tetap membaca materi & mencoba *practice quiz*).
   - **Jika sudah punya `commitment != null`:** Status `Already enrolled` + tombol `Go to your dashboard` → `/dashboard` (mencegah lock ganda).
   - **Jika `cohort.enrollmentPaused === true`:** Status warning `Enrollment paused` (tombol lock nonaktif).
   - **Jika `canEnroll: true, commitment: null` (`eligible`):**
     - 3 kotak centang konfirmasi eksplisit (`<label>` visible + `cursor: pointer`):
       1. Saya memahami ini adalah cohort pilot `Test USDC · Devnet` tanpa uang nyata.
       2. Saya memahami aturan deadline (UTC), 50% slash pada gagal final (termasuk mundur dengan hasil gagal), dan jendela banding 72 jam.
       3. Saya memahami transaksi escrow di Solana bersifat publik dan dapat menampakkan pola settlement wallet saya.
     - **Primary CTA:** `Lock 20.00 Test USDC` (aktif hanya bila 3 centang terisi → membuka **Modal Confirm Commitment Lock**).
     - **Signature Moment (`DESIGN.md` §7):** Begitu transaksi `openCommitment` terkonfirmasi (atau selesai di simulasi A3), tampilkan **Locked Brass Seal** (*latch cut* menutup 450ms, satu-satunya momen brass di layar) bertuliskan `20.00 Test USDC locked` + tombol lanjut ke `/dashboard`.

---

### Halaman 3: `/courses/solana-foundations` — Course Workspace, Practice Quiz, Rubric & Graded Submission

- **File:** `apps/web/app/courses/solana-foundations/page.tsx` (tepat cocok dengan `course.courseUrl` di [http.json](../contracts/fixtures/http.json#L11)).
- **Pekerjaan Utama Halaman:** Menyediakan materi belajar yang ringkas dan dapat diikuti publik, *practice quiz* tanpa risiko sebelum lock, rubrik penilaian resmi, serta form *graded submission* yang aman secara idempotensi untuk learner berstatus `ACTIVE`.
- **Sumber Data:** Konten course & rubrik berversi di repo (`solana-foundations-v1`) + `GET /v1/course` + `GET /v1/me/commitment` + `POST /v1/me/submissions`.
- **Layout (`DESIGN.md`):** Hero panel memakai **Notch Tab** & judul `display`, diikuti layout terstruktur dengan navigasi seksi internal (`Curriculum` | `Practice Quiz` | `Rubric` | `Graded Submission` — setiap tab/anchor bekerja penuh secara keyboard & URL hash).

#### Konten Per Section di `/courses/solana-foundations`
1. **Course Hero Panel (dengan Notch Tab):**
   - Judul `Solana Foundations`, deskripsi singkat, badge versi rubrik (`solana-foundations-v1`), estimasi durasi 14 hari, dan status personal ringkas (mis. `Preview mode` jika belum lock, atau `Active · Cutoff in Xd Yh · 0/2 attempts used` jika sudah lock).
2. **Section 1: Versioned Curriculum Modules (3–4 modul pendek terkurasi):**
   - Modul 1: *Solana Account Model* (owner, executable flag, lamports, rent, data buffer).
   - Modul 2: *PDAs & Program Derived Addresses* (seeds, bump, deterministic vault/commitment lookup).
   - Modul 3: *Reading & Tracing a Solana Transaction* (signatures, account keys, instructions, token balance diffs di Explorer Devnet).
   - Modul 4: *Hands-On Artifact Task* (membuat & mendokumentasikan bukti lookup akun/transaksi pada Solana Devnet sesuai kriteria rubrik).
   - Progres baca lokal (disimpan di client untuk kenyamanan belajar tanpa mengubah status on-chain; progress bar 10px `--surface-tint` / `--maroon`).
3. **Section 2: Practice Quiz (Ungraded — Bisa Dicoba Sebelum Lock):**
   - 3–5 contoh soal pilihan ganda dengan format persis seperti kuis penilaian (mis. pertanyaan *account owner*, *PDA derivation*, *cutoff timestamp*).
   - Memberikan umpan balik langsung per soal setelah dicek, plus penjelasan jelas bahwa ini latihan dan **tidak** mengurangi kuota attempt maupun dikirim ke server.
4. **Section 3: Published Rubric & Acceptance Criteria (`solana-foundations-v1`):**
   - Syarat lulus eksplisit (mis. skor minimum kuis + kriteria wajib artefak HTTPS: demonstrasi account lookup & trace transaksi).
   - Aturan penggunaan AI (diizinkan untuk membantu artefak selama memenuhi semua kriteria rubrik) & kebijakan *retake* (1 retake sebelum cutoff jika Attempt 1 gagal pemeriksaan rubrik).
   - Aturan URL artefak: wajib `https://` (disarankan tautan *immutable* seperti commit SHA GitHub / Explorer Devnet agar bukti tidak berubah setelah cutoff).
5. **Section 4: Graded Submission Panel (`POST /v1/me/submissions`):**
   - **Kondisi Gating:**
     - Belum login / belum lock (`commitment === null`): Menampilkan info tenang *"Lock your commitment on the Rules page to unlock graded submissions"* + tombol ke `/rules`.
     - State bukan `ACTIVE` (`PROVISIONAL_FAIL`, `APPEALED`, `FINAL`, `SETTLED`) atau `canSubmit === false`: Form terkunci (read-only/disabled) dengan penjelasan penyebab (`Submission window closed`, `Attempt limit reached (2/2)`, atau `Withdrawal submitted — awaiting review`).
     - State `ACTIVE` & `canSubmit === true`:
       - Menampilkan indikator attempt (`Attempt 1 of 2` atau `Retake: Attempt 2 of 2`), cutoff lokal + UTC.
       - Daftar soal kuis pilihan ganda (setiap `questionId` unik, semua `<label>` terpasang jelas, keyboard-accessible).
       - Input opsional/wajib sesuai rubrik: `Artifact URL (https://...)` dengan validasi format `^https://` dan maks 2048 karakter sebelum submit.
       - **Idempotency Handling (Kritis di A4):** Client membangkitkan UUID `Idempotency-Key` per payload unik dan mempertahankannya selama retry jaringan atas isi yang sama; bila user mengubah jawaban/URL setelah konflik, client membangkitkan key baru.
       - **Primary CTA:** `Submit attempt 1` (atau `Submit retake (attempt 2)`), dengan state `submitting` (loading spinner + tombol disabled agar tidak double-click).
   - **Hasil & Error Handling Submission:**
     - `201 Created`: Tampilkan **Submission Receipt Card** (`submissionId`, `attempt`, `receivedAt` lokal + UTC) dan tautan ke `/dashboard`.
     - `200 OK` (`submissionReplay`): Tampilkan receipt asli dengan catatan tenang *"Original submission receipt returned."*
     - `409 IDEMPOTENCY_CONFLICT`: Error jelas *"This submission key was used with different answers. Review your answers and submit again."*
     - `409 SUBMISSION_CLOSED` / `RETAKE_NOT_AVAILABLE` / `ATTEMPT_LIMIT_REACHED`: Tampilkan pesan error spesifik dari server dan kunci form.
     - `400` / `429` / `503`: Pertahankan isi form user agar tidak hilang, tampilkan penyebab dan aksi berikutnya (`Retry`).

---

### Halaman 4: `/dashboard` — Learner Commitment Command Center

- **File:** `apps/web/app/dashboard/page.tsx`
- **Pekerjaan Utama Halaman:** Satu layar pusat bagi learner untuk memantau status on-chain commitment mereka secara real-time, melihat tenggat waktu aktif, mengirim/memantau banding, dan mengklaim settlement secara manual bila diperlukan.
- **Sumber Data:** `GET /v1/course` + `GET /v1/me/commitment` + Anchor IDL (`requestWithdrawal`, `appeal`, `finalizeUnappealedFail`, `cancelTimedOut`, `settleCommitment`).
- **Layout (`DESIGN.md`):** Tanpa notch tab. **8 kolom main panel + 4 kolom side panel** di desktop (`>=1024px`), 1 kolom bertumpuk di mobile. Tidak memakai layout *"4 stat card angka palsu + grafik donat"* (`antislop-ui` *Default Dashboard Shell*).

#### Struktur Panel `/dashboard`
- **Main Panel (8 kolom):** Fokus pada **status saat ini dan 1 keputusan utama** yang harus diambil learner sekarang (Status Banner + Countdown + Alasan Keputusan jika ada + Primary CTA + Aksi Pemulihan/Banding/Settlement).
- **Side Panel (4 kolom):** Ringkasan Ledger Escrow (`Commitment PDA`, `Principal`, `Preview/Final Refund`, `Preview/Final Slash`, `Cohort Policy & Rubric Version`, Timeline Tanggal Penting: `lockedAt`, `cutoffAt`, `withdrawnAt`, `reviewDueAt`, `appealClosesAt`, `appealReviewDueAt` dalam lokal + UTC, serta tombol `Refresh chain state`).

#### Matriks Lengkap State `/dashboard` (Pemetaan ke `http.json` & Anchor IDL)

| Kondisi / Fixture (`http.json`) | Status Badge (`DESIGN.md`) | Konten Main Panel | Primary CTA (1 per layar) | Aksi Sekunder & Instruksi Chain |
| :--- | :--- | :--- | :--- | :--- |
| **Loading** | — | Skeleton 8+4 berlabel *"Loading commitment state from Solana Devnet..."* | — | — |
| **Unauthenticated (`401` — `unauthenticated`)** | `neutral`: `Not signed in` | Prompt tenang untuk menghubungkan Phantom Devnet & menandatangani challenge sesi. *(Wallet chip di header tetap tenang; tombol connect utama berada di main panel sesuai `DESIGN.md` §6).* | `Connect wallet` (buka Auth Modal) | `Browse rules` → `/rules` |
| **Chain / API Error (`503` — `chainUnavailable`)** | `danger`: `Devnet unavailable` | Pesan error jujur: *"Devnet state is temporarily unavailable. Your funds and commitment state were not altered."* **Jangan pernah mengganti 503 dengan `commitment: null`!** | `Retry sync` | Tautan `View course offline` → `/courses/solana-foundations` |
| **No Permit (`noPermit`: `canEnroll: false, commitment: null`)** | `neutral`: `Invite required` | Menjelaskan wallet terhubung belum terdaftar di daftar undangan cohort aktif. | `Preview course & practice quiz` → `/courses/solana-foundations` | `Read commitment rules` → `/rules`, `Switch wallet` |
| **Eligible (`eligible`: `canEnroll: true, commitment: null`)** | `info`: `Eligible to enroll` | Empty state terarah: wallet memiliki permit undangan dan belum mengunci komitmen. Tampilkan tenggat pendaftaran (`enrollmentClosesAt`). | `Review rules & lock 20.00 Test USDC` → `/rules` | `Try practice quiz first` → `/courses/solana-foundations` |
| **Active (`active`: `attemptsUsed: 0, canSubmit: true`)** | `info`: `Active` | **Locked Brass Seal** (`20.00 Test USDC locked` — 1 momen brass), countdown menuju `cutoffAt` (lokal + UTC), status `0 / 2 attempts used`. | `Open course & submit work` → `/courses/solana-foundations` | `Request withdrawal` (buka Withdrawal Modal → `requestWithdrawal`) |
| **Active + Retake (`retakeAvailable`: `attemptsUsed: 1, canSubmit: true`)** | `info`: `Retake available` | Menunjukkan Attempt 1 telah tercatat dan 1 kesempatan retake masih terbuka sebelum `cutoffAt`. | `Submit retake (attempt 2)` → `/courses/solana-foundations` | `Request withdrawal` → Withdrawal Modal |
| **Active + Withdrawn *(edge case: `withdrawnAt != null`)* ** | `warning`: `Withdrawn · Under review` | Menampilkan waktu mundur (`withdrawnAt`), `cutoffAt` yang dipercepat, dan status bahwa bukti sebelumnya sedang ditinjau hingga `reviewDueAt`. Jika `now >= reviewDueAt`, aktifkan tombol timeout. | `Refresh status` *(atau `Claim timeout refund` via `cancelTimedOut` jika `now >= reviewDueAt`)* | `Review rubric` → `/courses/solana-foundations` |
| **Provisional Fail (`provisionalFail`)** | `warning`: `Provisional fail · Appeal open` | Menampilkan **alasan gagal dari verifier** (`commitment.reason`), keterangan escrow masih terkunci penuh, dan countdown menuju `appealClosesAt` (72 jam). | `Submit appeal` (buka Appeal Modal → `appeal`) | Jika `now >= appealClosesAt`: tombol `Finalize unappealed fail` (`finalizeUnappealedFail`) |
| **Appealed (`appealed`)** | `warning`: `Appeal under review` | Menampilkan alasan awal (`commitment.reason`), jaminan bahwa **reviewer berbeda** sedang meninjau, dan countdown menuju `appealReviewDueAt` (72 jam). | `Refresh status` *(atau `Claim timeout refund` via `cancelTimedOut` jika `now >= appealReviewDueAt`)* | Link info kanal dukungan bukti banding privat |
| **Final (`finalPass`, `reviewTimedOut` = `CANCELLED`, atau `FINAL / FAIL`)** | `success` (`PASS`), `neutral` (`CANCELLED`), `danger` (`FAIL`) | Menampilkan `outcome`, `reason`, dan rincian **`FinalFunds` final dari chain** (`principal`, `refund`, `slash`). Menjelaskan bahwa relayer akan memproses settlement otomatis, namun learner dapat menarik sendiri kapan saja (termasuk saat relayer offline / enrollment dipause). | `Claim manual settlement` (`settleCommitment` via Anchor IDL) | `Refresh chain status` |
| **Settled (`settledPass`, `appealOverturned`, `settledFail`, `SETTLED / CANCELLED`)** | `success` (`PASS`), `danger` (`FAIL`), `neutral` (`CANCELLED`) | Untuk `PASS` / `appealOverturned`: tampilkan headline *latch cut* **`PASSED`** / **`REFUNDED`** + shimmer brass halus pada seal (`DESIGN.md` §7) + alasan final + rincian saldo akhir `20.00` kembali (`0.00` slash). Untuk `FAIL`: tampilkan tanpa gaya selebrasi/fun, alasan final jelas, rincian `10.00` kembali & `10.00` di-slash ke alamat simulasi. Tombol settlement ulang tidak ditampilkan. | `Review course material` → `/courses/solana-foundations` | Tautan Solana Explorer Devnet untuk komitmen/transaksi |

---

## 6. Alur Non-UI: Private API, Operator CLI & Sync Worker (Issue A4)

Bagian ini berjalan di server (`apps/web/`) dan tidak memerlukan halaman admin web di Phase A:

### 6.1 Endpoint HTTP (`contracts/lock-in-phase-a.openapi.yaml`)
| Method & Path | `operationId` | Auth | Peran & Perilaku Kunci |
| :--- | :--- | :---: | :--- |
| `GET /v1/course` | `getCourse` | Publik | Mengembalikan metadata course, versi rubrik, dan policy cohort immutable (`200`, `404`, `503`). |
| `POST /v1/auth/challenge` | `createWalletChallenge` | Publik | Menerbitkan pesan UTF-8 sekali pakai (TTL 5 menit), terikat ke `wallet`, `origin`, dan `devnet` (`201`, `400`, `429`, `503`). |
| `POST /v1/auth/session` | `createWalletSession` | Publik | Memverifikasi signature base64 64-byte atas pesan challenge eksak, mengonsumsi challenge (sekali pakai), dan menyetel cookie `lockin_session` (`HttpOnly`, `SameSite=Lax`, `Secure` di HTTPS) (`200`, `400`, `401`, `429`, `503`). |
| `GET /v1/me/commitment` | `getMyCommitment` | Cookie | Membaca state on-chain & data privat PostgreSQL. Mengembalikan `commitment: null` hanya bila chain sukses dicek dan commitment memang belum ada; kembalikan `503` bila RPC/chain gagal (`200`, `401`, `404`, `503`). |
| `POST /v1/me/submissions` | `submitWork` | Cookie + `Idempotency-Key` | Mengecek cutoff & state on-chain, mengunci attempt secara atomik di DB (maks 2), mencatat `receivedAt` server. Replay key + body sama → `200` receipt asli (bahkan setelah cutoff); key sama + body beda → `409 IDEMPOTENCY_CONFLICT`; melewati cutoff → `409 SUBMISSION_CLOSED`. |

### 6.2 Operator CLI & Worker Sinkronisasi
1. **Operator CLI (Server-Side Command):**
   - Dipakai verifier/reviewer berwenang untuk memproses keputusan (`recordPass`, `recordProvisionalFail`, `resolveAppeal`, `cancelIncident`).
   - **Urutan Wajib:** (a) Simpan alasan keputusan, ID reviewer, dan versi rubrik di PostgreSQL terlebih dulu agar langsung dapat dibaca learner di `/dashboard`; (b) Kirim instruksi on-chain dengan keypair verifier/reviewer banding berbeda; (c) Tautkan signature transaksi terkonfirmasi ke log keputusan di DB.
2. **Periodic Sync & Settlement Worker:**
   - Memantau daftar kecil wallet undangan & commitment aktif di Devnet.
   - Mengirim pengingat (*reminder*) kepada learner sebelum `courseDeadlineAt`.
   - **Alert SLA 48 Jam & 72 Jam:** Mengirim peringatan internal (mis. pada jam ke-24 & ke-36 setelah cutoff) agar verifier tidak melewati batas 48 jam (termasuk bagi learner yang tidak mengumpulkan apa pun, karena timeout 48 jam otomatis membuka `cancelTimedOut` refund 100%).
   - Menjalankan `settleCommitment` otomatis untuk semua commitment berstatus `FINAL` dengan *retry* aman dan log signature. Bila worker mati, jalur manual learner di `/dashboard` memakai instruksi `settleCommitment` yang persis sama.

---

## 7. Gap Kecil Kontrak untuk Disepakati A & B (Sebelum A4)

Pekerjaan mock **A3** tetap bisa berjalan hari ini tanpa menunggu, namun 6 hal berikut perlu disepakati bersama Rakha (Owner A) sebelum wiring penuh **A4**:

1. **Tambahan Field di `GET /v1/course` (`Cohort`):** Tambahkan `slashDestination` (`PublicKey`) agar layar `/rules` menampilkannya langsung dari policy (sudah dicatat di [backlog.md](./backlog.md#L64)), serta `reviewSeconds`, `appealSeconds`, `appealReviewSeconds` agar frontend tidak perlu hardcode 48h/72h.
2. **Endpoint Logout (`DELETE /v1/auth/session`):** Diperlukan untuk menghapus cookie `HttpOnly` `lockin_session` dan mencabut sesi server saat learner klik *Sign out* atau berpindah akun Phantom.
3. **Riwayat Submission / Umpan Balik Retake (`GET /v1/me/submissions` atau ringkasan di `SubmissionStatus`):** Agar learner yang me-reload halaman setelah Attempt 1 gagal dapat melihat receipt terakhir dan alasan kenapa retake tersedia.
4. **Field Opsional `lockSignature` & `settlementSignature` di `Commitment`:** Memudahkan dashboard menampilkan tautan verifikasi Solana Explorer Devnet secara langsung.
5. **Tambahan Fixture Mock di `http.json` & Kebijakan `artifactUrl`:** Tambahkan fixture `withdrawn` (`ACTIVE` dengan `withdrawnAt != null`), `finalFail` (`FINAL / FAIL` sebelum settle), dan `settledCancelled`; serta dorong penggunaan tautan artefak *pinned* (mis. commit SHA / link tx Devnet) agar artefak tidak diubah setelah deadline.
6. **Helper Type Guard TypeScript:** Karena [phase-a.ts](../apps/web/lib/generated/phase-a.ts#L176-L193) menghasilkan `& (unknown & unknown & unknown)` dari `if/then/else` OpenAPI 3.1, siapkan *type guard* kecil di `apps/web/lib/` (mis. `isFinalOrSettled(c)`) agar narrowing `outcome` dan `funds` aman tanpa operator `!`.

---

## 8. Batas Out-of-Scope Phase A & Urutan Eksekusi A3 → A4

### Jangan Dibangun di Phase A (Masuk Tahap B–D / Roadmap)
- Login email, *embedded wallet*, *card on-ramp/off-ramp* fiat.
- Mode *Paid + cashback*, *Hybrid*, *self-paced*, *learning path*, atau *milestone escrow*.
- Pooled bonus 90%, protocol slash fee 10%, dan DeFi yield.
- Mint SBT, skor reputasi publik, `zkTLS`, `zk privasi`, atau *verifiable zk grading*.
- SDK/API B2B eksternal, widget embed, atau halaman admin web kompleks.
- Angka/testimoni palsu, tautan navbar mati, atau nilai kebijakan yang di-hardcode di UI.

### Urutan Praktis Pengerjaan A3 (Mock UI & Course) → A4 (Integrasi Penuh)
1. **Fondasi Design System (`apps/web/app/globals.css`, `layout.tsx`, `lib/policy.ts`):** Definisikan seluruh token Light/Dark dari [DESIGN.md](../DESIGN.md), font `Archivo` (`axes: ["wdth"]`) + `JetBrains Mono`, script tema *pre-paint*, helper `formatUsdcAmount` (`BigInt`), formatter tanggal lokal + UTC, dan *type guard* untuk `phase-a.ts`.
2. **Global Shell, Modals & Dev Fixture Drawer (`apps/web/app/_components/`):** Bangun strip `Test USDC · Devnet`, header 1 baris + mobile sheet, Solana Base58 wallet chip, 4 modal dengan *focus trap*, dan drawer `Dev: fixture` (radio group di kiri bawah).
3. **Empat Halaman Utama (Mode Mock A3):**
   - `/` (Landing & outcome preview dari `http.json`)
   - `/rules` (Pengungkapan penuh, 3 checkbox, simulasi lock + animasi *brass seal*)
   - `/courses/solana-foundations` (Materi berversi `solana-foundations-v1`, *practice quiz* interaktif, rubrik, form *graded submission* + simulasi 201/200/409)
   - `/dashboard` (Seluruh 12+ state di Matriks §5, terhubung langsung ke Dev Fixture Drawer)
4. **Gate Kualitas A3 (`antislop` Mode `DURING`):** Jalankan `npm run check` & `npm run build`, uji responsif 390px + Light/Dark + keyboard-only + kontras WCAG AA, lalu lampirkan laporan **Delivery Gate PASS/FAIL** di PR A3.
5. **Wiring A4 (Setelah IDL A1/A2 dari Rakha Siap):** Pasang PostgreSQL + route handler `/v1/*`, verifikasi signature Phantom nyata, hubungkan instruksi Anchor IDL di `/rules` & `/dashboard`, bangun Operator CLI + Sync/Settlement Worker, lalu lanjut dry run Devnet (**A5**).
