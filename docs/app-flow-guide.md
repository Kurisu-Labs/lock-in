# Lock-In Phase A: Application Flow & Page Architecture Guide

Dokumen ini menjadi panduan terpadu untuk seluruh alur aplikasi, arsitektur halaman, komponen, state, dan integrasi **Lock-In Phase A** (pilot B2C terkurasi di **Solana Devnet**). Seluruh isi diselaraskan dengan dokumen sumber kebenaran di repository:

- Strategi & aturan protocol: [Lock-In Final Plan v1.1](./lock-in-final-plan-v1.1.md)
- Ruang lingkup & kriteria pilot: [Phase A PRD](./prd.md)
- Kontrak program & handoff A/B: [Development Handoff](./development-handoff.md)
- Pembagian kerja A0–A6: [Backlog](./backlog.md)
- Arah visual & guardrails UI: [DESIGN.md](../DESIGN.md)

> **Catatan (Desember 2026):** layout dan komponen di dokumen ini (panel bezel, notch tab, menu "My Progress") mengikuti DESIGN v2 yang sudah diarsipkan. Learn sekarang memakai [DESIGN.md v3](../DESIGN.md): header tetap dengan menu Home, Courses, Paths, Challenges, My learning; halaman kursus dengan panel "What's on the line"; Join sebagai stepper tiga langkah; dan timeline komitmen di My learning. Peta fitur lengkap ada di DESIGN.md bagian 12. Alur data dan API di dokumen ini tetap berlaku.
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

Arsitektur route dirancang mengikuti bentuk produk **multi-course** penuh (`/` → `/courses` → `/courses/[slug]` → `/courses/[slug]/rules` + `/dashboard` berbasis daftar kelas), sementara data Phase A secara jujur hanya menayangkan **1 kelas pilot aktif (`Solana Foundations`)** dari `GET /v1/course`. Route `/rules` dipertahankan sebagai *redirect* ke `/courses/solana-foundations/rules`.

```mermaid
flowchart TD
    Home["/ (Product Home & Deposit Overview)"]
    Catalog["/courses (Course Catalog — 1 Active Pilot Class)"]
    Course["/courses/[slug] (Course Workspace: Lessons, Practice Quiz, Passing Guide & Submit)"]
    Rules["/courses/[slug]/rules (Per-Course Rules & Deposit Lock)"]
    LegacyRules["/rules (Redirect to active course rules)"]
    Dash["/dashboard (My Progress — Multi-Course List)"]

    AuthModal["Modal: Sign In with Phantom"]
    LockModal["Modal: Confirm Deposit Lock"]
    WithdrawModal["Modal: Leave Class Early (Danger Confirm)"]
    AppealModal["Modal: Request Review Appeal"]

    Home -->|"Browse courses"| Catalog
    Home -->|"My progress"| Dash
    Catalog -->|"Open course"| Course
    Catalog -->|"Rules & deposit"| Rules
    LegacyRules -.->|"Server redirect"| Rules
    Course -->|"Rules & deposit"| Rules

    Rules -->|"Not signed in"| AuthModal
    Dash -->|"Not signed in (401)"| AuthModal
    AuthModal -->|"Session cookie active"| Rules
    AuthModal -->|"Session cookie active"| Dash

    Rules -->|"Eligible + 3 confirmations"| LockModal
    LockModal -->|"openCommitment tx confirmed"| Dash

    Dash -->|"ACTIVE: Continue course / Submit retake"| Course
    Course -->|"POST /v1/me/submissions (201/200)"| Dash
    Dash -->|"ACTIVE before deadline"| WithdrawModal
    WithdrawModal -->|"requestWithdrawal tx confirmed"| Dash

    Dash -->|"PROVISIONAL_FAIL before appealClosesAt"| AppealModal
    AppealModal -->|"appeal tx confirmed"| Dash

    Dash -->|"FINAL (Auto relayer or manual claim)"| Settle["settleCommitment tx (Refund / Slash)"]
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

Aplikasi Phase A memakai arsitektur produk **multi-course** (`5 route aktif` + `1 redirect kompatibilitas`) + **Global App Shell** + **4 Modal Interaktif** + **1 Dev Scenario Drawer (khusus mode mock A3)**. Di Phase A, katalog hanya berisi **1 course nyata** (`Solana Foundations`) tanpa kartu kursus palsu (selaras `antislop` R-17, R-24, & R-38).

| Route | File Next.js | Peran Utama | Akses | Notch Tab Hero (`DESIGN.md`) |
| :--- | :--- | :--- | :--- | :---: |
| `/` | `apps/web/app/page.tsx` | Pengenalan produk Lock-In & cara kerja deposit studi (tanpa terikat 1 course) | Publik | Ya (Landing Hero) |
| `/courses` | `apps/web/app/courses/page.tsx` | Katalog kelas tersedia (`PUBLISHED_COURSES`, saat ini 1 kelas pilot aktif) | Publik | Tidak |
| `/courses/[slug]` | `apps/web/app/courses/[slug]/page.tsx` | Workspace per kelas: materi, *practice quiz*, passing guide, & form *submit work* | Publik (materi, practice, guide); `ACTIVE` (submit) | Ya (Course Hero) |
| `/courses/[slug]/rules` | `apps/web/app/courses/[slug]/rules/page.tsx` | Aturan deposit, jadwal, pengungkapan kontrak, & eksekusi lock untuk kelas terpilih | Publik (baca); Wallet + Permit (lock) | Tidak (Shell 8+4) |
| `/rules` | `apps/web/app/rules/page.tsx` | *Server redirect* menuju `/courses/solana-foundations/rules` agar tautan lama tidak 404 | Publik | Tidak |
| `/dashboard` | `apps/web/app/dashboard/page.tsx` | `My Progress` berbasis daftar kelas aktif (`getEnrolledCourses`), countdown, withdraw, appeal, & refund | Wallet Sign-In (prompt sign-in bila `401`) | Tidak (Shell 8+4) |

---

## 4. Global App Shell, Modal & Dev Tooling (`apps/web/app/layout.tsx` & `_components/`)

Komponen berikut hadir lintas halaman dan wajib memegang aturan [DESIGN.md](../DESIGN.md) (`Dial: ENERGY 2 / RHYTHM 2 / MOTION 2`) serta bahasa Inggris non-teknis yang ramah pengguna awam:

### 4.1 Global Persistent Shell
1. **Pre-Paint Theme Script (`<head>`):** Membaca `localStorage` / `prefers-color-scheme` sebelum *first paint* agar dark mode ("Late-night study") tidak pernah berkedip terang.
2. **Skip Link (`Skip to main content`):** Target keyboard pertama menuju `#main-content`.
3. **Persistent Environment Strip:** Baris tipis permanen di atas `--bezel` berlabel **`Test USDC · Devnet`** + keterangan singkat `Practice mode, no real money`.
4. **Top Navigation Header (1 baris di desktop maupun mobile 390px):**
   - **Kiri:** Wordmark **`LOCK-IN`** (`Archivo` lebar 120%, tanpa garis potong/strikethrough agar terbaca jelas).
   - **Tengah (Desktop):** 3 tautan utama yang nyata: `Home` (`/`), `Courses` (`/courses`), `My Progress` (`/dashboard`). Status aktif ditandai warna `--maroon` + bobot + garis bawah.
   - **Kanan:**
     - **Account / Wallet Chip:** `Sign in` (saat belum masuk, tanpa titik dekoratif), alamat **Solana Base58** disingkat mis. `AG9Z...JDWM` (dengan indikator hijau saat tersambung + tombol salin alamat di desktop), atau `Switch network` (danger outline bila salah jaringan).
     - **Light / Dark Theme Toggle:** Tombol ber-`aria-label` (pindah ke Mobile Menu Sheet pada `<768px` agar header 390px tidak meluber).
     - **Mobile Menu Trigger (<768px):** Membuka *navigation sheet* (Escape menutup, fokus kembali ke trigger, target sentuh min 44px).
5. **Minimal Footer:** Hanya 3 tautan navigasi nyata (`Home`, `Courses`, `My Progress`) dan catatan `Pilot test mode · No real money`. Tanpa 4 kolom template palsu.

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

> **Aturan Umum Copy & Data (Berlaku di Semua Halaman):**
> - Seluruh teks UI berbahasa **Inggris** (English-first), lugas, non-teknis (hindari jargon *on-chain*, *escrow*, *PDA*, *bps* di teks utama; detail teknis masuk `<details>`), sudut pandang orang kedua (*"you"*), tanpa *em dash* (`—`), tanpa pil eyebrow di atas `<h1>`, tanpa testimoni atau kursus palsu.
> - **Semua angka uang, bps, attempt, dan durasi** wajib ditarik dari data `GET /v1/course` / `SETTLEMENT_POLICY` dan diformat dengan `BigInt` (`formatUsdcAmount`) + `JetBrains Mono` + `tabular-nums` + `white-space: nowrap`.
> - **Semua deadline di UI utama** memakai format hari & jam yang ramah dibaca (contoh: `Fri, Jan 15 · 07:00`, bukan string mentah `UTC 2027-01-01T00:00:00Z`), dengan `<time dateTime={iso}>` dan waktu UTC di dalam panel *Technical details*.
> - Maksimal **1 primary CTA** (`--maroon`) dan maksimal **1 aksen brass** (`--brass`) per layar.

---

### Halaman 1: `/` — Product Home & Deposit Overview

- **File:** `apps/web/app/page.tsx`
- **Pekerjaan Utama Halaman:** Memperkenalkan Lock-In di level **produk** (bukan terikat ke 1 course), menjelaskan mekanisme deposit belajar yang dikembalikan penuh saat lulus, dan mengarahkan pengguna ke katalog `/courses`.
- **Layout (`DESIGN.md`):** 2 panel membulat di atas `--bezel`:
  1. **Hero Panel (Notch Tab, split asimetris):** Kiri berisi `<h1>Finish what you lock.</h1>`, 1 kalimat penjelasan deposit studi, primary CTA `Browse courses` → `/courses`, dan link tersier `My progress` → `/dashboard`. Kanan berisi *Deposit Slip* umum (`Refundable study deposit`, `100% back on pass`, `0%` platform fee, `1 free retake`, `72 hours appeal window`, tombol `See open courses (1)` → `/courses`).
  2. **How the Deposit Works (4+8 hairline ledger):** Penjelasan 3 kemungkinan hasil (`Pass before the deadline`, `Miss the deadline or fail`, `Review takes too long`) berbasis rasio kebijakan aktif dari `COURSE_DATA` & `SETTLEMENT_POLICY`.

---

### Halaman 2: `/courses` — Course Catalog

- **File:** `apps/web/app/courses/page.tsx`
- **Pekerjaan Utama Halaman:** Menjadi pintu masuk katalog kelas multi-course yang merender daftar `PUBLISHED_COURSES` (saat ini berisi 1 kelas nyata `Solana Foundations` dari `GET /v1/course`, tanpa kartu "coming soon" palsu).
- **Konten Utama:**
  - `<h1>Courses</h1>` + 1 kalimat pengantar.
  - Daftar baris hairline (`.catalog-row`) per kelas: judul kelas (tautan ke `/courses/[slug]`), tag status dinamis hanya bila user sudah bergabung (`Joined`/`Passed`) atau pendaftaran dipause (`Sign-ups paused`), deskripsi, jumlah materi & durasi (`4 lessons · 14 days · 2 tries allowed`), jumlah deposit (`20.00 Test USDC`), tenggat pengumpulan, serta tombol `Open course` (`/courses/[slug]`) dan `Rules & deposit` (`/courses/[slug]/rules`).
  - Catatan jujur satu kalimat di bawah daftar: *"One class is open during this pilot. More courses will be added in future batches."*

---

### Halaman 3: `/courses/[slug]/rules` (plus redirect `/rules`) — Per-Course Rules & Deposit Lock

- **File:** `apps/web/app/courses/[slug]/rules/page.tsx` + `course-rules.tsx` (dengan `apps/web/app/rules/page.tsx` melakukan `redirect("/courses/solana-foundations/rules")`).
- **Pekerjaan Utama Halaman:** Menjadi gerbang kepercayaan sebelum learner mengunci deposit untuk **kelas tertentu** (`Rules & deposit for {course.title}`). Dilengkapi breadcrumb `Courses / {course.title} / Rules & deposit`.
- **Sumber Data:** `CourseCatalogItem` (dari `GET /v1/course`) + `GET /v1/me/commitment` + Anchor IDL `openCommitment` (A4) / simulasi lock (A3).
- **Layout (`DESIGN.md`):** Tanpa notch tab. Layout 2 kolom di desktop (8 kolom rincian aturan & pengungkapan + 4 kolom panel aksi `Join {course.title}`; 1 kolom di mobile). Detail kontrak (`Program ID`, `Class policy ID`, `Test USDC mint`, `Passing guide version`, `Deadline in UTC`) diletakkan rapi di dalam `<details>Technical & contract details</details>`. Modal konfirmasi lock turut menampilkan baris `Class: {course.title}`.

---

### Halaman 4: `/courses/[slug]` — Dynamic Course Workspace, Practice Quiz, Passing Guide & Submit Work

- **File:** `apps/web/app/courses/[slug]/page.tsx` + `course-workspace.tsx` (menggunakan `generateStaticParams` dan `notFound()` untuk slug tak dikenal; mencocokkan `course.courseUrl` `/courses/solana-foundations` di [http.json](../contracts/fixtures/http.json#L11)).
- **Pekerjaan Utama Halaman:** Menyediakan ruang belajar per kelas lengkap dengan breadcrumb `Courses / {course.title}`, tombol akses cepat ke `Rules & deposit` (`/courses/[slug]/rules`) atau `View my progress`, progress bar baca materi, dan 4 tab: `Lessons (4)`, `Practice quiz`, `Passing guide`, dan `Submit work`.

---

### Halaman 5: `/dashboard` — My Progress (Multi-Course List)

- **File:** `apps/web/app/dashboard/page.tsx`
- **Pekerjaan Utama Halaman:** Menampilkan seluruh kelas yang sedang atau pernah diikuti learner melalui `getEnrolledCourses(scenario)` (saat ini 0 atau 1 kelas dari `GET /v1/me/commitment`, siap merender N kelas dari `GET /v1/me/commitments` di Phase B tanpa mengubah layout).
- **Struktur:**
  - Saat belum sign-in (`401`) atau error (`503`): tampilkan state jelas + CTA `Sign in with Phantom` / `Try again` + tautan `Browse courses` (`/courses`).
  - Saat belum ada kelas aktif (`0` commitment): panel kiri menampilkan status undangan/pause dengan CTA ke `/courses/[slug]/rules` atau `/courses`; panel kanan menampilkan ringkasan kelas yang sedang terbuka (`Open now: Solana Foundations`).
  - Saat ada >=1 kelas aktif: baris header `<h1>My Progress</h1>` + link `Browse courses`, diikuti daftar panel `split-8-4` per kelas (main panel status + aksi; side panel `Deposit summary`, `Key dates`, dan `<details>Technical details</details>`).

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
