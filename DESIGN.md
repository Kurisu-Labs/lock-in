# Lock-In: DESIGN.md (v3, "Clear Ledger")

Direction file for **Lock-In Learn** (`apps/web`) and **Lock-In Protocol** (`apps/protocol`: the public site, the partner Console, and the internal Admin). Read it for direction, then apply the `antislop` skills in **during** mode while you build. It replaces v2 ("Maroon Ledger, Warm Hands"), archived at `design-system/archive/DESIGN-v2-maroon-ledger.md`.

**Protocol specifics:** the public pages (Home, Showcase, Docs) keep a top navigation, since visitors browse rather than work. The Console and Admin are workspaces, so they add the same icon sidebar as Learn: Results and Setup in the Console, and one item per admin role in Admin, each with an account card holding the sign-out action. What every Protocol page shows (content, order, flows, assets, and copy budget) is defined in `design-system/pages/protocol.md`.

```
Dial: ENERGY 2 / RHYTHM 2 / MOTION 1
Design read: study-commitment web app for adult self-learners who put Test USDC on the line,
in a warm editorial-technical language with friendly pastel cues and one accent for action.
```

Sources behind this file:

- The `ui-ux-pro-max` skill rule set (priority order: accessibility, interaction, performance, style, layout, type and color, motion, forms, navigation).
- Research on Codecademy: its course page, catalog, sign-up, onboarding, and dashboard, plus its open-source design system, Gamut.
- An inventory of every feature Learn ships today (section 12).

## 1. Identity and principles

**What Lock-In is:** you lock a refundable Test USDC deposit, finish a course before a deadline, pass review, and the escrow pays you back. Money and learning share one screen. The product must feel **trustworthy first, encouraging second**.

Five principles, in priority order:

1. **The next step is always obvious.** Every screen has one primary action. It names the action ("Lock 20 Test USDC"), not a vague verb.
2. **Show the terms before the commitment.** Deposit, refund, deduction, deadline, and appeal window are visible before any wallet prompt. They come from policy data, never from copy.
3. **Status is never a guess.** Every commitment state has a name, an icon, a sentence on what happens next, and the date it happens.
4. **Friendly color, one accent.** Warm neutrals and soft pastel cues carry the page. Maroon marks where to act. Nothing else competes with it.
5. **Nothing is lost.** The redesign moves features. It removes none (section 12).

## 2. What we took from Codecademy

Codecademy teaches a skill and asks for a commitment of time. Lock-In asks for a commitment of money too, so its patterns fit the shape of the product. Every pattern below is marked **Used**, **Adapted**, or **Not used**, with the reason.

| Codecademy pattern | Decision | Reason |
|---|---|---|
| Warm off-white page, dark ink, one strong color reserved for action | **Used** | It keeps reading calm and makes the next action easy to find. Maroon takes the action role (section 3). |
| Course page as a contract before starting: title, summary, one Start button, "This course includes" panel, fact row, numbered syllabus, CTA repeated at the end | **Adapted** | This is the most important pattern. Lock-In swaps "includes" for "What's on the line" (deposit, refund, deduction, deadline, appeal). |
| Course card: type band in a mono font, title, summary, meta footer | **Adapted** | The band shows access type ("Open course", "Invited class"), and the footer shows deposit, duration, and lessons. |
| Numbered stepper that turns into checkmarks, with Back on every step | **Adapted** | It drives the Join flow (terms, lock, locked) and the commitment timeline on My learning. |
| Loading copy that says what is happening ("Building your personalized dashboard…") | **Adapted** | Each wait names its subject: "Reading your commitment from Devnet…". |
| Crisp 1px borders, small radius, no blurred shadows | **Adapted** | It suits a ledger. Radii are kept slightly softer than Codecademy's. |
| Hard offset shadow when hovering a card | **Adapted** | Smaller (4px), and only on cards that are links, so it signals "this opens". |
| Sign-up form with email, password, and social sign-in | **Not used** | Lock-In signs in with a Phantom wallet signature only. Identity is the wallet. There are no accounts or passwords. |
| Three-question personalization onboarding | **Not used** | Lock-In has no feature or storage for it. Only the stepper shape is reused. |
| Sidebar navigation with icons | **Used** | Primary navigation lives in a left sidebar on every page at 1024px and up, with an icon per destination and a small card for the active course. The header keeps only the wordmark, theme, and wallet. |
| Countdown promo banner | **Not used** | False urgency next to a real deposit erodes trust. Real deadlines already carry time pressure. |
| Dot-grid background | **Not used** | Decoration with no job (antislop R-07). |
| Ratings, enrolled counts, testimonials, "Our learners work at" | **Not used** | There is no real data for them (antislop R-17, R-18, R-36). |
| Hyper purple, Apercu, navy, Codecademy illustrations | **Not used** | Those are Codecademy's identity (antislop R-30). |

## 3. Color

Warm neutrals are the base. **Maroon is the accent and appears only where the user acts or where they are.** Brass marks the single "locked" or "passed" moment. Status colors carry meaning, always with an icon and a word. Components never use raw hex.

### 3.1 Light (default)

| Token | Hex | Role | Measured contrast |
|---|---|---|---|
| `--paper` | `#FBF4EA` | page background (warm apricot-cream) | |
| `--surface` | `#FFFFFF` | cards, forms, tables | |
| `--surface-sunk` | `#F1EDE6` | card type bands, table headers, quiet blocks | |
| `--ink` | `#1B1917` | headings and body | 17.5 on surface, 16.1 on paper |
| `--ink-2` | `#4A4540` | secondary text | 9.5 on surface |
| `--ink-3` | `#6B645C` | meta, captions, UTC labels | 5.8 on surface, 5.0 on sunk |
| `--line` | `#E4DED5` | decorative dividers | |
| `--line-strong` | `#8A8178` | input and card borders, unselected controls | 3.8 on surface (UI 3:1) |
| `--accent` | `#7A1E2E` | primary buttons, links, focus ring, active nav, progress fill, current step | 10.2 on surface |
| `--accent-hover` | `#5F1623` | primary hover and pressed | |
| `--on-accent` | `#FFF8F6` | text on accent | 9.8 |
| `--accent-soft` | `#F6E9EB` | selected nav item and current step background only | accent text on it 8.7 |
| `--brass` | `#E0A93B` | the locked seal and the pass moment, fill only | ink on brass 8.3 |

### 3.2 Dark ("late-night study")

| Token | Hex | Measured contrast |
|---|---|---|
| `--paper` / `--surface` / `--surface-sunk` | `#121110` / `#1C1A18` / `#252220` | |
| `--ink` / `--ink-2` / `--ink-3` | `#F3EFEA` / `#C8C0B6` / `#A0978C` | 15.2 / 9.6 / 6.0 on surface |
| `--line` / `--line-strong` | `#2F2B27` / `#736A60` | strong 3.3 on surface |
| `--accent` / `--on-accent` | `#E8899A` / `#1A0A0D` | accent 7.0 on surface, on-accent 7.8 |
| `--accent-soft` | `#2E1C20` | accent on it 6.5 |
| `--brass` | `#E8B04A` | ink `#1B1917` on brass 9.0 |

Set the theme before first paint from `localStorage` (`lockin_theme`) or `prefers-color-scheme`. Both themes ship and both must pass.

### 3.3 Status (always icon + word, never color alone)

| Role | Used for | Light fg / bg | Dark fg |
|---|---|---|---|
| success | passed, refunded, quiz correct, credential issued | `#16794A` / `#E8F5EE` | `#5BC28E` |
| info | in progress, locked deposit, retake available | `#1E5FAD` / `#EAF1FB` | `#7FB0F0` |
| warning | not passed yet, appeal open, under appeal, deadline within 48 hours | `#A15C07` / `#FDF3E1` | `#E8B04A` |
| danger | deducted, failed request, leave early | `#BA3B12` / `#FDEDE7` | `#F07A5A` |
| neutral | cancelled, signed out, no class invite | `--ink-2` / `--surface-sunk` | `--ink-2` |

All status text passes 4.5:1 on `--surface`, on `--paper`, and on its own background. **Do not put warning text on `--surface-sunk`** (4.4:1).

### 3.4 Cue tints (color that says "which kind", never "do this")

Soft, warm pastels make the product feel friendly without competing with the accent. They never fill a button and never carry status on their own.

| Token | Light | Dark | Used for | Ink on it (light / dark) |
|---|---|---|---|---|
| `--tint-butter` | `#FFE9A8` | `#3B3110` | home hero block, deposit rows, time facts | 14.6 / 11.2 |
| `--tint-mint` | `#D3F0DC` | `#173324` | open courses, "if you pass", practice quiz | 14.4 / 11.9 |
| `--tint-sky` | `#D6E7FB` | `#172A42` | invited classes, deadlines and dates, lessons | 13.9 / 12.7 |
| `--tint-lilac` | `#E7DEFA` | `#2A2244` | lab courses, review, paths, passing guide | 13.5 / 13.0 |
| `--tint-apricot` | `#FFDCC2` | `#3D2617` | appeal, submit work, challenges | 13.6 / 12.3 |
| `--tint-rose` | `#F9D9DF` | `#3B1C24` | paid courses, "if you do not pass" | 13.4 / 13.3 |
| `--strip-bg` / `--strip-ink` | `#FFD84D` / ink | `#3B3110` / `#FFE9A8` | the Devnet strip | 12.7 / 10.7 |

Where they appear:

- **Course type color.** Each course type keeps one tint everywhere: open course mint, invited class sky, paid course rose, lab lilac. It colors the card band and the course page hero block.
- **Icon chips.** Icons in terms rows, fact rows, stage lists, the section rail, and side cards sit in a small tinted square, one tint per concept, as listed above.
- **Hero blocks.** The home hero and the course hero sit on a tinted block with a 1px border. The content cards inside stay white.
- The accent on any tint still passes (lowest: 5.2:1 on dark butter).

### 3.5 Dose

- Neutrals carry the page. Tints cover hero blocks, card bands, and icon chips. Accent stays at about 5%.
- Accent may fill **one** button per screen (the primary). Elsewhere it appears as link text, a 2px focus ring, a 3px active-nav underline, or a progress fill.
- Brass appears at most once per screen, and only as a fill.
- Danger is never a filled button, except the final confirm inside the "Leave early" dialog.

## 4. Typography

| Role | Family | Settings | Reason |
|---|---|---|---|
| UI and reading | **Archivo** (variable, `wdth` axis) | `font-stretch: 100%`, weights 400 / 600 / 700 | Already loaded and shared with Protocol. A plain grotesque reads well at small sizes. |
| Display (home H1, result word) | Archivo | `font-stretch: 112%`, weight 700 | The width axis gives headings presence without a second family. |
| Data: money, addresses, dates, codes, card type bands | **JetBrains Mono** 500 | `font-variant-numeric: tabular-nums` | Mono marks "this is exact data", the same role mono plays on Codecademy. |

| Token | Size / line-height | Use |
|---|---|---|
| `display` | `clamp(36px, 5vw, 56px)` / 1.1 | home hero and settlement result only |
| `h1` | 34 / 1.2, 700 | page titles |
| `h2` | 26 / 1.25, 700 | sections |
| `h3` | 20 / 1.3, 700 | card and panel titles |
| `body-lg` | 18 / 1.5 | lead paragraphs, max 60ch |
| `body` | 16 / 1.5 | everything else, max 68ch |
| `small` | 14 / 1.45 | meta, table cells, helper text |
| `data` | 14–16 mono | money, dates, IDs. Never wraps (`white-space: nowrap`). |

No uppercase eyebrows with wide tracking. Labels are sentence case. Text never goes below 14px, except legal footnotes at 13px.

## 5. Space, shape, elevation, layout

- **Spacing scale:** 4, 8, 12, 16, 24, 32, 40, 48, 64, 96. Inside cards use 16–24; between sections use 48–64; between cards in a grid use 16–24.
- **Radius:** 6 for inputs and buttons, 8 for cards, 12 for the hero card and dialogs, 999 for status chips only.
- **Borders before shadows:** cards have a 1px `--line-strong` border and no shadow at rest.
- **Elevation, two levels only:**
  - Clickable card hover or focus: `translate(-2px, -2px)` plus `4px 4px 0 var(--ink)`, 150ms. Under reduced motion the shadow appears without the movement.
  - Dialogs: a soft shadow plus a scrim (`rgba(27, 25, 23, 0.55)`).
- **Grid:** container max 1200px, gutter 24px (16px under 768). On wide pages the main column is 8 of 12 columns and the side column is 4. Reading text is capped at 68ch.
- **Breakpoints:** 480, 768, 1024, 1200. Design at 375 first.
- **z-index:** content 0, sticky rail 10, header 20, dev drawer 30, dialog 40, toast 50.

## 6. Icons and visual cues

- **Set:** the custom set in `app/_components/icons.tsx`, extended as needed. 20px grid, 1.75px stroke, **square caps and miter joins**. The square ends match the ledger's crisp borders and keep the set from looking like a default rounded icon library.
- **Sizes:** 16 inside chips, 20 in buttons and list rows, 24 for fact rows and empty states.
- **Accessibility:** an icon next to visible text is `aria-hidden`. An icon-only button gets an `aria-label`.
- **Each concept has one icon, used everywhere:**

| Concept | Icon | Where |
|---|---|---|
| Deposit locked | padlock closed | locked seal, deposit row, status "Locked" |
| Deposit refunded | padlock open | refund rows, pass result |
| Deadline | clock | deadline chips, key dates |
| Dates and windows | calendar | key dates list |
| Lesson | open book | syllabus rows, course section rail |
| Practice quiz | checklist | course section rail |
| Passing guide | clipboard | course section rail |
| Submit work | upload tray | course section rail, submit form |
| Review | scale | timeline "Review" step |
| Appeal | flag | appeal step and dialog |
| Money amount | coin stack | ledger rows |
| Credential | certificate seal | credential card, verify page |
| Learning path | route (two dots joined by a path) | paths nav, path steps |
| Challenge | mountain flag | challenges |
| Wallet | wallet | sign-in, account |
| Result states | check / cross / alert / info | status chips and callouts |

- No emoji as icons. No sparkle, star, rocket, or lightning glyphs. No spot illustrations: Lock-In has no original illustration set, and stock art fails antislop R-22.

## 7. Components

- **Buttons.** All have 44px minimum height and weight 600.
  - Primary: `--accent` fill.
  - Secondary: 1.5px `--line-strong` border on surface.
  - Tertiary: accent text, underline on hover.
  - The label names the action and amount when money moves ("Lock 20 Test USDC", "Claim 20 Test USDC refund").
  - While a request runs, the button shows the phase text, a spinner, and `aria-busy`. It is disabled only while the request is in flight.
- **Course card** (catalog, paths, recommendations):
  - Mono type band on `--surface-sunk` ("Open course", "Invited class", "Path step 2").
  - `h3` title and a two-line summary.
  - Meta footer: deposit, duration, lesson count.
  - Status chip when the learner has a relationship to the course ("In progress", "Passed", "Needs Course 1").
  - The whole card is one link to the course page, with a stretched link on the title. Cards hold no other buttons.
- **"What's on the line" panel:** a bordered card with an icon and data row per term: deposit, refund if you pass, refund and deduction if you do not, deadline (local time and UTC), and appeal window. It is the Lock-In version of Codecademy's "This course includes".
- **Fact row:** 3–4 items on one bordered strip, each with a 24px icon, a small label, and a value. Examples: lessons, practice quiz, time to finish, prerequisite.
- **Stepper:**
  - Horizontal at 768px and up, vertical below.
  - Each step shows a number or a check, a title, and one line of state.
  - The current step uses `--accent-soft` with `aria-current="step"`.
  - Completed steps show a check. Steps not yet available stay neutral with the reason in their line ("After the deadline").
- **Commitment timeline:** a stepper with lifecycle steps (section 9.4). The appeal step appears only when it applies.
- **Status chip:** 999 radius, icon plus word, 14px, soft background. Same shape for every role.
- **Locked seal:** circular brass seal with a closed padlock and "20 Test USDC locked". It appears once, after locking and on the active course header.
- **Progress bar:** 8px track in `--surface-sunk`, accent fill, with a visible "2 of 4 lessons" label beside it. It never relies on the bar alone.
- **Info tip:** a 28px "i" button beside a label. Its text appears on hover, focus, or tap, and closes on Escape or an outside tap. Use it for supporting explanations (why a number is what it is, what a window means). Never hide the number, deadline, or action itself in a tip.
- **Deposit snapshot:** three rows on the home hero (you lock, back on a pass, back on a miss), each with an icon chip, a label with an info tip, and a large mono amount. The full terms stay on the course page and in Join.
- **Callout:** icon + title + body + optional action, on a status background. Errors stay until resolved and always offer a recovery action ("Try again", "Refresh status").
- **Dialog:** used only for confirmations and sign-in, never for primary navigation. Focus moves in, is trapped, Esc closes it, and focus returns to the trigger.
- **Wallet chip** (header):
  - Signed out: "Sign in".
  - Signed in: wallet icon and short address in mono.
  - Wrong network: danger outline and "Switch to Devnet".
  - Copying the address is done from the account dialog, so the header stays one row.
- **Dev fixture drawer** (mock mode only): a collapsed "Dev: fixture" trigger at the bottom left. It never covers learner content.

## 8. Information architecture and navigation

A slim header plus a left sidebar, the same on every page:

```
Header:   LOCK-IN                                              [theme] [Sign in | wallet chip]
Sidebar:  Home · My learning · Courses · Paths · Challenges    (icon + label each)
          [Your course card: title, status chip, Open My learning]   (only with a commitment)
```

- **"My progress" is renamed "My learning"**, matching what the page holds. The route stays `/dashboard`.
- **Challenges moves from the footer into the main navigation.** It is a real destination today, and the footer is not a place anyone looks for it.
- The wordmark sits left: that is where people look for "home", and it frees the center.
- Active item: `--accent-soft` background, accent text, and `aria-current="page"`.
- Under 1024px the sidebar is hidden. The header holds the wordmark, wallet chip, and a Menu button in one row, and the menu sheet lists the same five items with their icons, the theme toggle, and Account.
- Every course page and sub-page shows a breadcrumb ("Courses / Solana Foundations / Join").
- Every key screen keeps its own URL. Join steps use `?step=terms|lock|done`, and course sections use `?section=lessons|quiz|guide|submit`. Refresh and Back restore the same place.

## 9. Core flows

### 9.1 Sign in (Phantom only)

```
Any "Sign in" or a gated action
  → dialog "Sign in to Lock-In": one sentence on why, primary "Continue with Phantom", Cancel
  → Phantom signs the message (button shows "Waiting for Phantom…")
  → success: dialog closes, the gated action continues where the learner was
  → errors inline in the dialog: Phantom not installed (link to install), request cancelled, network issue (Try again)
```

There is no account creation step. For invited classes, a wallet without a permit sees "This wallet is not on the class list" with the address and a "Use a different wallet" action.

### 9.2 Discover and join

```
Home → Courses → Course page (contract) → Join: 1 Read the terms → 2 Lock deposit → 3 Locked → Course workspace
```

- The course page answers "what is on the line" before any wallet prompt.
- Every join step keeps a "Preview lessons" link back to the workspace.
- **Join step 1, Read the terms:** deposit and refund outcomes, schedule and fairness windows, payment and cashback (hybrid courses), leaving early, AI tools and privacy, and technical details collapsed. Primary action: "Continue to deposit".
- **Join step 2, Lock deposit:** a summary of the amount, wallet, and deadline, plus any gate (sign in, not on class list, enrollment paused). Primary action: "Lock 20 Test USDC". A failed request keeps the step open with the reason and "Try again".
- **Join step 3, Locked:** locked seal, deadline, and primary "Start lesson 1".
- Back is always available until the deposit is locked. After that, the steps show as completed.

### 9.3 Learn and submit

```
Course workspace: section rail (Lessons → Practice quiz → Passing guide → Submit work) + content
```

- The workspace is open before joining as a preview. Only Submit work needs a locked deposit.
- The rail is sticky on the left at 1024px and up, and becomes a segmented tab row below that. Each section shows its state ("3 of 4 read", "Not started", "Submitted").
- The header shows the course, the locked seal, a deadline chip (local time, with UTC on hover and focus), and lesson progress.
- Submit work keeps every current state: sign-in gate, join gate, connection issue, accepted, replayed, conflict, closed, retake available, and technical details collapsed.

### 9.4 Review, appeal, settle (My learning)

Commitment timeline steps:

```
Locked → Learning → In review → [Appeal] → Final → Settled
```

| Chain state | Learner label | What happens next (one sentence) | Primary action | Secondary actions |
|---|---|---|---|---|
| ACTIVE, before deadline | In progress | Finish and submit before the deadline. | Continue course | Extend deadline (self-paced, once), Refresh status. "Leave early" sits apart in a quiet danger area. |
| ACTIVE, left early | Waiting for review | Your work will be reviewed. | Refresh status | Claim timeout refund when the review is late |
| ACTIVE, review late | Review overdue | You can take a full refund. | Claim timeout refund | Refresh status |
| PROVISIONAL_FAIL | Not passed yet | You can appeal until the stated date. | Request appeal | View feedback in the course |
| APPEALED | Under appeal | A second reviewer decides by the stated date. | Refresh status | View course |
| FINAL | Result final | Claim what you are owed. | Claim refund (and bonus) | View credential (pass) |
| SETTLED | Settled | Nothing left to do, unless a bonus is claimable. | View credential (pass) or Browse courses | Claim bonus or complete settlement when it applies, bonus pool states |

### 9.5 Prove it

```
My learning (passed) → View credential → /verify/[id] (public) → Explorer links
```

## 10. Page blueprints

**Home (`/`)**

- Hero on `--paper`:
  - Left: display H1 "Finish what you lock.", one lead sentence, primary "Browse courses", and a tertiary link to My learning.
  - Right: the deposit snapshot (three amounts with info tips), using real policy numbers.
- "How a commitment runs": five small stage cards (Lock, Learn, Submit, Review, Settle), each with a tinted icon, its real window, and an info tip for the detail.
- Open courses as course cards.
- Signed in with an active commitment: a "Continue" card above the hero with the course name, the status chip, and "Continue course".

**Courses (`/courses`)**

- H1 and one sentence.
- Course cards in a 3-column grid at 1024px, 2 columns at 768px, and 1 column below. Locked path courses show "Needs Course 1".
- A path callout linking to `/paths`.

**Course page (`/courses/[slug]`)**

One route with two layers: the contract header on top, the course workspace below. Before joining, the header is the full contract and the workspace is a free preview. After joining, the header shrinks to the active course header (9.3).

- Breadcrumb.
- Header card: type band, H1, summary, primary CTA (state-aware: "Join this course", "Continue course", "Sign in to join"), and a tertiary "Read the full terms".
- Right column: the "What's on the line" panel.
- Fact row, then "What you'll learn" (numbered, expandable syllabus), then "How you pass" (a passing guide summary).
- The workspace follows: Lessons, Practice quiz, and Passing guide are readable before joining, as they are today. Submit work shows the "Join this course first" gate.
- The primary CTA repeats at the end.

**Join (`/courses/[slug]/rules`):** the stepper flow in 9.2. The route stays, and `/rules` keeps redirecting.

**Course workspace (lower layer of `/courses/[slug]`):** layout in 9.3. The Transaction Lab course uses the same shell, with its prerequisite check as the first state.

**My learning (`/dashboard`)**

- H1 "My learning".
- Main column: one commitment card per course, holding the title, status chip, timeline, the "what happens next" sentence, one primary action, and secondary actions. "Leave early" sits apart at the bottom.
- Side column: Key dates (local time and UTC), the deposit ledger (deposit, refund, deduction, bonus, hybrid payment rows), and the credential card when passed.
- Below: "Up next" with the next path step and the challenge eligibility summary.
- Empty state: "No course in progress" and one open course card.

**Paths (`/paths`):** a catalog like Courses. One card per path from `PUBLISHED_PATHS`: a tinted band ("Path · 2 courses") with a progress chip ("0 of 2 passed", "Completed", "Sign in to track"), the title, a short summary, the numbered course list with checks for passed steps, and a meta footer (step count, durations). The whole card links to the path.

**Path detail (`/paths/[slug]`):** breadcrumb "Paths / <path>", H1, path progress, then the ordered steps. Each step shows its state (Passed, Available, Needs Course 1) and one action.

**Challenges (`/challenges`, `/challenges/[slug]`):** eligibility as a progress line ("1 of 2 verified completions") with the counted completions listed, then the challenge workspace with its tasks.

**Verify (`/verify/[id]`):** a public page. It shows the result word (display, with brass on pass), course, wallet, date, the on-chain links list, and the credential panel. Not-passed, unavailable, and not-found states each get their own message and next action.

## 11. States (every data view)

| State | Rule |
|---|---|
| Loading | Names what is loading. Reserves the final layout's space, so nothing jumps. |
| Empty | One sentence on why, plus one action. `commitment: null` is empty, not an error. |
| Error (503, network) | Says nothing changed and offers "Try again". Stays until resolved. |
| Signed out | Explains what signing in unlocks, with "Sign in" as the primary action. |
| Not allowed (no permit, prerequisite unmet) | Names the reason and the way forward. |
| Submitting | The button shows the phase and spinner; the rest of the page stays usable. |
| Success | Brief confirmation, in place where the action happened. |
| Disabled | Native `disabled`, 0.5 opacity, `not-allowed` cursor, and the reason next to it. |
| Focus / hover / selected | Distinct in both themes. The focus ring is a 2px accent with a 2px offset. |

## 12. Feature preservation map

Every feature Learn has today, and where it lives after the redesign. Implementation is checked against this table.

| Feature today | Where it lives now |
|---|---|
| Devnet / Test USDC strip on every route | Unchanged, above the header |
| Sign in with Phantom, sign-in message preview (mock) | Sign-in dialog (9.1) |
| Account: address, copy, sign out | Wallet chip opens the account dialog |
| Wrong network warning | Wallet chip danger state |
| Light / dark theme | Header toggle and mobile menu |
| Home pitch and deposit outcome table | Home hero and "What's on the line" panel |
| Catalog with Course 1 and Course 2 (path-locked) | Courses grid and course cards |
| Lessons with reading progress, readable before joining ("Preview lessons") | Workspace: Lessons section, open as a preview before joining |
| Practice quiz | Workspace: Practice quiz section |
| Passing guide (rubric) | Workspace: Passing guide section, summary on the pre-join course page |
| Submit work, all response states, retake | Workspace: Submit work section |
| Class rules: outcomes, schedule windows, payment and cashback, leaving early, AI and privacy, technical details | Join step 1 |
| Lock deposit with gates (sign in, permit, enrollment paused, sync retry, errors) | Join step 2 |
| Transaction Lab prerequisite gate and exercises | Course workspace for Course 2 |
| Dashboard states: signed out, error, empty, active, left early, provisional fail, appealed, final, settled | My learning commitment card (9.4) |
| Deadline reminder, extend deadline (self-paced) | My learning: card and Key dates |
| Claim timeout refund | My learning: primary or secondary by state |
| Leave early (withdraw) dialog | My learning: separated danger area, then dialog |
| Appeal dialog with first-review feedback | My learning: "Request appeal", then dialog |
| Claim refund, fixed bonus, bonus pool claim states | My learning: actions and ledger |
| Deposit ledger, hybrid payment rows, key dates | My learning side column |
| Learning path steps and unlock | Paths catalog card, path detail steps, "Up next" on My learning |
| Challenge eligibility and workspace | Challenges, now in the main navigation |
| Public credential proof, on-chain links, credential issuance | Verify page |
| `/rules` legacy redirect | Unchanged |
| Footer links | Footer, same five destinations |
| Dev fixture simulator (mock mode) | Bottom-left drawer, unchanged behavior |

## 13. Motion (dial 1)

| What | Duration | Easing |
|---|---|---|
| hover, press, color, border | 150ms | ease-out |
| clickable card lift | 150ms | ease-out |
| dialog in / out | 200ms / 150ms | ease-out / ease-in |
| progress fill, step completes | 300ms | ease-out |
| the locked seal settles after locking (scale 0.96 → 1) | 300ms | ease-out |

Animate `transform` and `opacity` only. There are no scroll reveals, parallax, or looping motion. Under `prefers-reduced-motion: reduce`, every change is instant. Clear simulated-transition timers on unmount.

## 14. Voice

- Keep visible text to labels, numbers, and one short sentence per block. Move explanations into info tips.

- Plain English, second person, short sentences. Encouraging on progress ("Lesson 3 done. 1 to go."), exact on money ("If you do not pass after appeal, 10 Test USDC comes back and 10 is deducted.").
- Action labels name the action: "Join this course", "Lock 20 Test USDC", "Continue lesson 2", "Request appeal", "Claim refund". Never "Get started", "Learn more", or "Explore".
- Every number comes from policy data and format helpers (`formatUsdcAmount`, `formatDurationFriendly`). Never hard-code 20, 10, 48h, or 72h in copy.
- No em dashes, buzzwords, fake stats, or exclamation marks on money states.

## 15. Invariants (unchanged from v1 and v2)

- Persistent Test USDC and Devnet strip.
- BigInt money formatting.
- Local time plus exact UTC on every deadline.
- `commitment: null` is empty, while 503 is an error.
- Full disclosure before locking.
- Skip link, `h1 → h2 → h3`, 44px targets, a visible focus ring, and WCAG AA (4.5:1 text, 3:1 UI).
- Both themes.
- The mock dev drawer stays out of the learner's way.

## 16. Ship checklist

- [ ] Every feature in section 12 is reachable, and every state still renders.
- [ ] One primary action per screen. Accent fills only that button. Brass at most once.
- [ ] Contrast checked in light and dark (section 3 values).
- [ ] 375px and 768px: one-row header, no wrapped money, no horizontal overflow, stepper vertical under 768.
- [ ] Keyboard: tab order follows visual order, dialogs trap and return focus, and the section rail and stepper are operable.
- [ ] Deep links: join steps and course sections restore after a refresh.
- [ ] Reduced motion respected, and timers cleaned up.
- [ ] No hard-coded policy numbers in UI copy.
- [ ] antislop Delivery Gate report attached to the PR.
