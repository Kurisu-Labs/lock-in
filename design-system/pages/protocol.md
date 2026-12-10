# Protocol site guide

Page override for **all of `apps/protocol`**:

- the public site: `/`, `/showcase`, `/docs`;
- the partner Console: sign-in, sign-up, pending approval, results, result detail, setup;
- the internal Admin: sign-in, Learn reviews, Protocol operations.

It sits on top of `DESIGN.md` v3. Tokens, type, icons, and accessibility come from there. This file decides **what each page shows, in what order, and why**.

```
Public site:   ENERGY 2 / RHYTHM 3 / MOTION 2   (sells the protocol: visuals first, few words)
Console/Admin: ENERGY 1 / RHYTHM 2 / MOTION 1   (gets work done: calm, dense, predictable)
```

## 1. What went wrong in #57

#57 changed the colors but kept the v2 content and structure. Every section became a white bordered panel holding the same paragraphs, tables, and lists. The result reads as "old page in a white card":

- **Everything is a panel.** A panel is a frame for one object. When every section is framed, nothing stands out and the page looks boxed in.
- **Text explains what visuals should show.** The front page describes a deposit, a lock, and a refund, but never shows one.
- **Content is out of date.** Docs still says the attestation endpoint returns 503, and that there is no live integration. Since #49, #53, #55, and #56 there is a live verifier, email accounts, approval, per-issuer API keys, and a setup flow.
- **Flows have no shape.** Setup is three stacked panels labelled "Step 1 · Required" with no stepper, no progress, and no "done" moment. Pending approval is a wall of text. The admin queues are plain lists.
- **Styling errors** listed in section 8.

## 2. Principles for every Protocol page

1. **One job per page.** Each page states its job in its H1. Anything that does not serve that job moves to another page.
2. **Sections sit on the page, cards hold objects.** Use a card only for a discrete thing: a policy, a run, a step, an issuer, a result. Section headings and short text sit directly on `--paper`. The only full-width tinted blocks are page heroes and one closing band.
3. **Show, then say.** Prefer a product visual, a number, a diagram, or a real screenshot over a sentence. Explanations go in info tips or in Docs.
4. **Every flow has a shape.** Multi-step work uses the stepper. Waiting states show a timeline of what happens next. Every destructive or irreversible admin action goes through a confirm dialog that names the target.
5. **Real data only.** Numbers come from `lib/site.ts` (`EVIDENCE`) or the API, and they link to their source. No invented partners, logos, users, or volume.

## 3. Navigation and layout (site-wide)

**Public header.**

```
[logo] Protocol     Showcase   Docs                    [theme]  Sign in   [Get partner access]
```

- "Sign in" (tertiary) goes to `/console/sign-in`, and "Get partner access" (primary, small) goes to `/console/sign-up`. This is the same Log in / Sign up pair Codecademy uses.
- The "Console" nav item is removed from the public header: signed-in partners reach the Console through Sign in, and the sidebar takes over from there.
- The active page has an ink underline.

**Console and Admin** keep the public header (logo, theme, an account menu in place of Sign in) plus the left icon sidebar from #57.

**Container.** The header, page content, and footer share one container: max width 1232px with 16px gutters. Their left edges line up at every width (fixes E1 and E2).

**Footer.** One row: copyright and Devnet note on the left. On the right: Docs, Lock-In Learn, GitHub, and Console sign-in. No 4-column template.

## 4. What Codecademy does, and what we take

**Sources and their limits.** Codecademy.com blocks automated access with a Cloudflare check, so this section uses:
- the ten homepage, sign-up, onboarding, and dashboard screenshots shared in this project;
- the course and catalog pages read live in an earlier session;
- Codecademy's open-source design system, Gamut.

Homepage sections below the hero were not readable.

| Codecademy pattern | Decision | Where it applies |
|---|---|---|
| Display headline with one mono "typed" word (`/skills|`) | **Adapted** | Home hero (asset A2) |
| Hero shows the product's world (a photo) | **Adapted** | Home hero shows the product instead: animated commitment card (A1). No stock photos. |
| Sign-up card overlapping the hero's bottom edge | **Adapted** | Home audience card: For platforms / For learners |
| Log in / Sign up pair in the header | **Used** | Public header |
| Minimal centered sign-up: few fields, label above each, error under the field | **Used** | Console sign-up, Console sign-in, Admin sign-in |
| Numbered onboarding steps that turn into checks, with Back | **Used** | Console setup stepper, pending-approval timeline |
| Dashboard sidebar with icons | **Used** | Console and Admin (already in #57) |
| Course card: type band, title, one line, meta footer | **Used** | Policy cards (Home), run cards (Showcase) |
| "Our learners work at" logo strip | **Not used** | No partners yet. Replaced by a proof strip of real Devnet results. |
| Countdown promo banner | **Not used** | False urgency |

## 5. Page blueprints

Word budgets count visible words only, not text inside info tips.

### 5.1 Home `/` (at most about 250 visible words)

| # | Section | Answers | Visible words | Asset |
|---|---|---|---|---|
| S1 | Hero on a butter block | What is it? | at most 35 | A1, A2 |
| S2 | Audience card overlapping the hero | Who is it for, and what next? | at most 30 | icon chips |
| S3 | Proof strip, on paper with no frame | Why trust it? | at most 25 | A3 |
| S4 | How it works, on paper | How does it work? | at most 30 | A4 |
| S5 | Policies you can run (cards) | What can I build? | at most 60 | A5 |
| S6 | See it working | Is it real? | at most 20 | A6 |
| S7 | Integrate in three steps | How do I start? | at most 40 | A7 |
| S8 | Closing band (mint) | Do it now | at most 12 | none |

**S1 Hero.**
- Left: the headline `Make your [cohorts] finish.`, with the typed word cycling `cohorts`, `bootcamps`, `self-paced courses` and ending on `cohorts`.
- Then one sentence: "Learners lock a refundable deposit on Solana. Pass, and it comes back."
- Then the primary CTA "Get partner access" and the tertiary CTA "See how it works".
- Right: A1.

**S2 Audience card.** A white card that overlaps the hero by 48px, split in two:
- **For platforms:** "Add refundable stakes to your courses", with the primary button "Get partner access".
- **For learners:** "Lock a deposit, finish, get it back", with the secondary button "Try Lock-In Learn".

**S3 Proof strip.** Four stat tiles on paper:
- `4` scenarios run on Devnet;
- `3 of 3` Devnet vaults closed at 0;
- `48` Test USDC reconciled in one run;
- `1` open-source program.

Each tile links to its runbook or to Explorer. The detail goes in an info tip.

**S4 How it works.** Diagram A4 with three nodes, each with a UI fragment under it:
- **Policy** (lock icon), with a policy chip: "20 Test USDC · 14 days · 50% if missed";
- **Result** (scale icon), with a signed-result badge;
- **Settle** (coins icon), with a refund receipt.

On-chain rules go in info tips.

**S5 Policies you can run.** One card per policy type that has a Devnet run. Each card has a tint, an icon, a title, one line, and a "Proven on Devnet" link:

| Policy | Tint | One line |
|---|---|---|
| Fixed cohort | sky | everyone shares one deadline |
| Self-paced | lilac | each learner gets their own clock |
| Paid course + cashback | rose | |
| Completion credential | butter | |
| Open course + bonus | mint | only once its run is added to `EVIDENCE` |

**S6 See it working.** Real screenshots A6 of Learn's course page and the Console results table, each in a browser frame with a one-line caption.

**S7 Integrate in three steps.**
- Left: the steps "Request access", "Register your signing key", and "Send signed results". They mirror the Console setup exactly.
- Right: code card A7.

**S8 Closing band.** "Ready to make learners finish?" with "Get partner access".

### 5.2 Showcase `/showcase`

Job: prove it works, using the apps and runs that exist.

1. **Hero** on a lilac block: H1 "Built on Lock-In", one line, no CTA.
2. **Lock-In Learn feature.** Two columns with no outer frame:
   - left: a real screenshot of Learn's course page (A6);
   - right: the app name, one line, four facts with icons (Course, Network, Deposit token, Sign-in), and "Try Lock-In Learn".
3. **Devnet runs gallery.** One card per run in `EVIDENCE`:
   - title and date;
   - a mini money ledger drawn as bars, for example "in 60, out 48 + 10 + 2";
   - one line on what it proved;
   - links: "Explorer", "Runbook".
4. **Partner apps.** A single dashed empty card: "Your app here", with "Get partner access". No fake entries.

### 5.3 Docs `/docs`

Job: get a developer from zero to a confirmed result. The page stays text-first, because that is its job, but it gets structure and current content.

**Layout.**
- A sticky table of contents on the left at 1024px and up, with an icon per section.
- The article on the right, at most 72ch.
- The hero is a plain header with no tinted block: H1 "Integration guide", one line, and a search-free "On this page" (fixes E5).

**Sections, rewritten to match the live system.**
1. **Quick start.** Three cards that mirror the Console setup:
   - "Create a partner account" (link to sign-up), with a "Pending approval" note in an info tip;
   - "Add keys and a policy" (link to Console setup);
   - "Send a signed result" (link to the SDK section).
2. **How a commitment moves.** A state diagram (ACTIVE → PROVISIONAL_FAIL → APPEALED → FINAL → SETTLED, with the PASS and timeout branches) instead of the state table. The table stays below it for reference.
3. **Authenticate.** Per-issuer API key plus Ed25519 signature: where each comes from in the Console, and how rotation works. This replaces the internal-key description.
4. **Send a result.** The SDK snippet as it appears on the Console setup page (the same source string), plus a curl tab.
5. **Signed fields.** A table, with one-line rules. The canonical bytes go in a collapsible code block.
6. **Responses and retries.** A table with a status tag per row (ink text on a tint). A "Retry?" column holds a yes or no.
7. **Track results.** Explains Console results and the status endpoint.
8. **Local demo.** `npm run demo:b2b`, with the example output collapsed.

**Remove** the "Not live yet" bullet and the 503 callout, which are out of date (E11).

### 5.4 Console sign-in, sign-up, and Admin sign-in

Job: get in with the fewest fields.

- **A centered auth card**, max 440px, on paper: the logo symbol, H1, one line, the fields, the primary button, and a secondary link (fixes E7).
- **Sign-in:** Email and Password with a show toggle, "Sign in", then "New organization? Request partner access".
- **Sign-up:** fields in two groups.
  - "Account": Organization name, Work email, Password with its rule shown as helper text under the field.
  - "About your platform (optional)": Website, How you will use Lock-In.
  - Button "Request partner access".
  - On success, go straight to the pending-approval page. Do not show a toast.
- **Admin sign-in:** Team email and Password. The title uses the site template (fixes E8). It has no link to sign-up.

### 5.5 Console pending approval and rejected

- **Pending:** H1 "We're reviewing {organization}". Under it, a three-step timeline:
  1. Applied, done, with the date;
  2. Lock-In review, current, with "usually within 1 business day" only if that is true, otherwise no estimate;
  3. Set up keys and policy, upcoming.

  The primary action is "Check status". A secondary link goes to Docs. Organization and email show as a small key-value list. No paragraph.
- **Rejected:** H1 "Request not approved", the reason in a callout, and one line on how to contact the team.

### 5.6 Console Results `/console`

Job: see what happened to every result you sent.

1. **Header row:** H1 "Results" on the left, and the "Status endpoint" docs link on the right.
2. **Four stat cards in place of filter pills:** All, Pending, Confirmed, Failed. Each shows a large number and a label. Clicking one filters the table, and the selected card gets an ink border and `aria-pressed`. The counts come from the API.
3. **Results table**, unchanged in data, and stacked on mobile.
4. **Empty states, by situation:**
   - setup incomplete: "Finish setup to send your first result", with a "Continue setup" button and a "1 of 3 done" stepper preview;
   - setup complete, no results: "No results yet", with the SDK snippet link and the curl one-liner;
   - filtered to nothing: "No failed results", with "Show all".

### 5.7 Console result detail

It is already close to the guide. Keep:
- the four-step progress;
- the money breakdown;
- the reason;
- the Explorer links.

Change:
- Use a two-column layout: progress and money on the left, a record key-value card on the right.
- Make "Back to results" a breadcrumb that keeps the filters.

### 5.8 Console setup `/console/setup`

Job: finish three steps, once.

- A **vertical stepper** on the left at 1024px and up: Keys, Policy, Connect. Each step shows done, current, or upcoming. Only the current step's form is open, and done steps collapse into a one-line summary with "Edit".
- **Step 1, Keys:**
  - Signing public key: input plus "Save".
  - Organization API key: "Generate". The key appears once in a dialog with Copy and a required "I saved this key" checkbox before closing. Rotation asks for confirmation.
- **Step 2, Policy:** Cohort address, Course ID, and Policy version, plus "Bind policy". The bound policies show as chips under the form.
- **Step 3, Connect:** the SDK snippet with the issuer ID, key prefix, and policy pre-filled, plus "Copy". "Send a test result" links to Docs.
- **Completion moment:** when all three are done, a mint band appears: "Setup complete", with "Go to results". The "To do" note in the sidebar disappears.
- Fixes E13 (the undefined `section-title` class).

### 5.9 Admin Learn reviews `/admin/learn`

Job: decide each submission before its review deadline.

- **Header:** H1 "Learn reviews", the queue count, and a Refresh icon button.
- **Queue as a table** sorted by review due, soonest first. Columns: Learner (short wallet, copy), Quiz, Cutoff, Review due (with an urgency tag: "Due in 6 h" on warning tint when under 24 hours), State, and Action.
- **Action opens a right-side drawer**, not an inline form. The drawer holds:
  - the learner and submission summary;
  - the artifact link;
  - a decision radio group (Record pass, Record provisional fail, Unlock retake: only the allowed ones);
  - a required reason;
  - the confirm button, named after the decision.

  After saving, the row shows "Queued" until it is confirmed.
- **Empty:** "No submissions waiting".

### 5.10 Admin Protocol operations `/admin/protocol`

Job: approve partners and watch their results.

- **Tabs:** Pending approval (with a count, shown first when it is not zero), Active, Rejected, Revoked.
- **Each issuer is a row:** label and issuer ID, a status tag, courses and policies, results as three small counts (pending, confirmed, failed), and the actions allowed for that status.
- **Approve, Reject, and Revoke** each open a confirm dialog that names the organization. Reject requires a reason. Revoke states its effect: "Blocks Console access and new attestations."
- The "registry migration not applied" notice becomes one callout at the top, only when it applies.

### 5.11 Not found

H1 "Page not found", one line, and "Go home" plus "Read the docs".

## 6. Assets

Every asset is built from real product data or the real UI. No stock photos, generated people, fake logos, fake numbers, or 3D coins.

| ID | Asset | Built with | Used on |
|---|---|---|---|
| A1 | Animated commitment card: Locked, then Learning, then Passed, then Refunded | React and CSS | Home hero |
| A2 | Typed use-case word | CSS steps in a mono tag | Home hero |
| A3 | Stat tiles from `EVIDENCE` | React | Home |
| A4 | Policy, Result, Settle flow diagram | Inline SVG plus HTML node cards | Home, Docs |
| A5 | Policy cards | Card plus icon chips | Home |
| A6 | Product screenshots of Learn and the Console (mock mode, light theme, 2x) | PNG in `apps/protocol/public/screens/` | Home, Showcase |
| A7 | SDK code card, the same source string as Console setup | `CodeBlock` | Home, Docs, Setup |
| A8 | Run money ledger: bars for in and out per run | SVG from `EVIDENCE` amounts | Showcase |
| A9 | Commitment state diagram | Inline SVG | Docs |

**A1 rules.**
- It plays once on load, about 1.6s per frame, and rests on "Refunded".
- A Replay icon button replays it, and a four-step stepper under it lets anyone jump to a frame.
- Under reduced motion, it shows the last frame statically, with the four steps listed as text.

**A2 rules.**
- It types its three words once, with no loop.
- It carries an `aria-label` with the full sentence.

**A6 rules.**
- The alt text describes what the screen shows.
- Re-capture the screenshots when the UI changes, and note the capture date in a comment beside the import.

## 7. Copy rules

- Public pages: headlines of seven words or fewer, at most one sentence per section, and sentences of 20 words or fewer. Lead with outcomes, not mechanisms.
- Console and Admin: labels and numbers first. One line of help at most per form group. Errors name the cause and the fix.
- CTAs name the action: "Get partner access", "Try Lock-In Learn", "Continue setup", "Bind policy", "Record pass".
- Never claim users, partners, or volume we do not have. Devnet numbers say "Devnet".

## 8. Styling errors to fix

| # | Where | Problem | Fix |
|---|---|---|---|
| E1 | Header | At 1440px the logo starts at x=24 and the content at x=112, so the left edges do not line up. | Shared 1232px container. |
| E2 | Footer | The footer starts 16px left of the content, and its border runs wider. | Shared container, with the border on an inner element. |
| E3 | Home evidence table | An empty bordered gap after the last row, and links wrapping in a narrow column. | Replaced by S3 and the Showcase run cards. |
| E4 | Home Learn band | The button floats mid-band. | S8 band with the button aligned end. |
| E5 | Docs hero | The text is indented to the article column, so it reads as off-center. | Plain header aligned to the container. |
| E6 | Showcase | A bordered card inside a bordered panel. | One frame or none (section 5.2). |
| E7 | Console and Admin sign-in | A narrow form in a wide panel. | Centered auth card, max 440px. |
| E8 | Admin sign-in | The tab title has no site suffix. | Shared title template. |
| E9 | Home hero | The headline leaves one word on its last line. | `text-wrap: balance` and a max inline size. |
| E10 | Home stage icons | Lock and unlock look identical at 18px. | Lock, scale, and coins (A4). |
| E11 | Docs | "503" and "Not live yet" copy has been false since #49. | Rewrite (section 5.3). |
| E12 | Mobile home | The evidence table becomes about three screens of prose. | Stat tiles in a 2×2 grid. |
| E13 | Console setup | `section-title` is used, but no CSS defines it. | Use the shared `h2` style. |
| E14 | Everywhere | Every section is a white bordered panel. | Principle 2: sections on paper, cards for objects. |

## 9. Acceptance checks

- [ ] Five-second test on `/`: a new viewer answers what it is, who it is for, why to trust it, and what to do next.
- [ ] `/` shows about 250 or fewer visible words. Other public pages follow their section budgets.
- [ ] Every number links to its source.
- [ ] No page wraps every section in a panel. Cards only hold objects.
- [ ] Setup has a stepper with a completion moment, and the API key is shown once with a confirm.
- [ ] Every admin action that changes state goes through a named confirm dialog.
- [ ] Docs matches the live integration: email account, approval, API key plus signature, a live endpoint.
- [ ] The header, content, and footer left edges line up at 1440, 1024, 768, and 375px.
- [ ] E1 to E14 are fixed. Both themes pass contrast, and there is no overflow at 375px.
- [ ] No feature or route is lost. Every current Console and Admin action is still reachable.
- [ ] The antislop Delivery Gate is attached to the PR.
