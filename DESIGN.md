# Lock-In — DESIGN.md (v2, "Maroon Ledger, Warm Hands")

Direction file for Lock-In. Agents: read this for **direction**, then apply the `antislop` skills in **during** mode as the filter while writing code (not as an audit afterwards). Page overrides in `design-system/pages/<route>.md` still win for their route, but must stay inside these tokens.

```
Dial: ENERGY 2 / RHYTHM 2 / MOTION 2
Scale: professional ── standard ──●── fun   (between standard and fun)
```

## 1. Identity

- **What it is:** a study commitment app. You put 20 Test USDC on the line, finish a Solana course in 14 days, and the escrow pays you back. Money and learning, so it must feel **trustworthy first, encouraging second**.
- **Personality:** a good coach with a clipboard. Warm, direct, a little playful when you win, never hype.
- **Why not "fun" all the way:** settlement, slash, and deadlines are serious. Fun lives in the frame, the wordmark, progress moments and copy tone. It never lives inside money numbers, rules, or error states.
- **Borrowed from the OVRA reference (adapted, not copied):**
  1. **Framed panels on a bezel:** each major section sits in one large rounded panel floating on a tinted page background, like OVRA's 36px panels on `bezel`.
  2. **Monochrome tonal palette:** OVRA builds everything from one hue (orchid). We do the same with maroon: tints for backgrounds, deep maroon-black for ink, saturated maroon for action.
  3. **Stencil cut type:** OVRA cuts a thin gap through each display letter. For Lock-In the cut reads as a **lock shackle / latch line**. This is our identity motif (section 4).
  4. **Notch tab:** the soft trapezoid tab cut into the top of the hero panel holds the wordmark. Use it only on the landing hero and the course hero.
  5. **Variable width type:** one family with a width axis, wide for display, normal for reading.
- **Not taken from OVRA:** fashion photo collages, giant scrolling marquee on app screens, image-sheet cropping. Lock-In has no lifestyle photography; visuals are type, data, and simple geometric illustration.

## 2. Color

One hue family (maroon) + one deliberate accent (brass) + semantic status colors. Raw hex never appears in components; use the CSS variables.

### 2.1 Light (default)

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--bezel` | `#F5EFED` | page background behind panels | |
| `--surface` | `#FFFFFF` | panels, cards, tables | |
| `--surface-tint` | `#F3E3E5` | selected rows, soft callouts, hero gradient mid | |
| `--hero-grad` | `#EED7DA → #F3E3E5 45% → #FBF7F6` | landing/course hero panel only | |
| `--ink` | `#2A1215` | headings, body | 17.6:1 on white |
| `--ink-2` | `#5E474B` | secondary text | 8.5:1 on white |
| `--ink-3` | `#7B6266` | captions, meta, UTC labels | 5.5:1 on white, 4.9:1 on bezel |
| `--line` | `#E6D8D9` | hairlines between rows (decorative) | |
| `--line-strong` | `#94797D` | input borders, focusable outlines | 4.0:1 on white |
| `--maroon` | `#7A1E2E` | **primary action**, active nav, links | 10.2:1 on white |
| `--maroon-hover` | `#5F1623` | primary hover/pressed | |
| `--on-maroon` | `#FFF8F6` | text on maroon | 9.8:1 |
| `--maroon-ink` | `#3D0E17` | stencil wordmark, big display numbers | |
| `--brass` | `#E0A93B` | **the one accent**: "locked" seal, progress complete, pass celebration | ink on brass 8.3:1 |
| `--brass-ink` | `#8A5A0F` | brass as text (rare) | 5.9:1 on white |
| `--ring` | `#7A1E2E` | 2px focus ring, 2px offset | |

### 2.2 Dark ("Late-night study")

| Token | Hex | Note |
|---|---|---|
| `--bezel` | `#140C0E` | |
| `--surface` | `#1F1417` | |
| `--surface-tint` | `#2E1C20` | |
| `--ink` / `--ink-2` / `--ink-3` | `#F6EDEE` / `#C9B5B8` / `#A08A8E` | 16.8 / 9.2 / 5.6:1 |
| `--line` / `--line-strong` | `#33232A` / `#7A5E63` | strong is 3.1:1 |
| `--maroon` | `#E8899A` | maroon is too dark on dark; use rose-maroon. 7.2:1 on surface |
| `--on-maroon` | `#1A0A0D` | 7.8:1 |
| `--brass` | `#E8B04A` | |

Set the theme **before first paint** (inline script in `<head>` reading `localStorage` / `prefers-color-scheme`) so dark mode never flashes light.

### 2.3 Status (always icon + text label, never color alone)

Danger must not look like the brand. Maroon = "do this", danger = "something went wrong". So danger is pushed toward **orange-red** and is never a filled button except the final destructive confirm.

| Role | States | Light fg / bg | Dark fg |
|---|---|---|---|
| success | PASS, SETTLED refund, quiz correct | `#16794A` / `#E8F5EE` | `#5BC28E` |
| info | ACTIVE, LOCKED, retake available | `#1E5FAD` / `#EAF1FB` | `#7FB0F0` |
| warning | PROVISIONAL_FAIL, APPEALED, Devnet strip | `#A15C07` / `#FDF3E1` | `#E8B04A` |
| danger | FAIL slashed, 503, 409, withdraw | `#BA3B12` / `#FDEDE7` | `#F07A5A` |
| neutral | CANCELLED, disconnected, no permit | `--ink-2` / `--surface-tint` | |

### 2.4 Ratio

60% bezel/surface, 30% ink and tints, 10% maroon. Brass appears at most **once per screen**. Brass is a fill, not a text color: text on brass is `--ink` (8.3:1); brass as text only via `--brass-ink` on light surfaces (5.9:1); never brass on maroon.

## 3. Typography

| Role | Family | Settings |
|---|---|---|
| Display (wordmark, hero H1, big stats) | **Archivo** variable | `font-stretch: 112–125%`, weight 700–800, tracking `-0.01em` |
| UI + reading | **Archivo** variable | `font-stretch: 100%`, weight 400/500/600 |
| Money, addresses, timestamps, bps, code | **JetBrains Mono** | weight 500, `font-variant-numeric: tabular-nums` |

Load with `next/font/google` (Archivo with `axes: ["wdth"]`), `display: swap`. Two families total.

| Token | Size / line-height | Use |
|---|---|---|
| `display-xl` | `clamp(40px, 7vw, 88px)` / 0.95 | landing hero only |
| `display` | `clamp(32px, 4.5vw, 48px)` / 1.05 | course hero, settlement result |
| `h1` | 30 / 1.15, 700 | page titles in the app |
| `h2` | 22 / 1.25, 700 | sections |
| `h3` | 17 / 1.35, 600 | panel titles |
| `body` | 16 / 1.6 | prose, max 68ch |
| `small` | 14 / 1.45 | table cells, meta |
| `label` | 12 / 1.3, 600, uppercase, `0.06em` | chips, eyebrows. Never smaller than 12px |

Money is **never wrapped**: `white-space: nowrap` on every amount, address, bps value. Remove any global `overflow-wrap: anywhere`; use it only on long free text like URLs.

## 4. Identity motif: the latch cut

A thin horizontal gap cut through display letters, like the line where a lock shackle meets the body.

- Implement as a CSS mask on each letter span (OVRA technique): `mask-image: linear-gradient(180deg, #000 calc(P - 0.034em), transparent calc(P - 0.034em), transparent calc(P + 0.034em), #000 calc(P + 0.034em))`, where `P` is ~52% for most letters, 21% for T, 62% for A. The gap is 0.068em.
- Use on: the **LOCK-IN wordmark**, the landing hero headline's key word, the big settlement result word (`PASSED`, `REFUNDED`). Nothing else.
- Must stay readable: the cut is decorative, so give the element an `aria-label` with the plain word, and drop the mask when `forced-colors: active`.
- Echoes allowed elsewhere: a 2px horizontal "latch line" divider in maroon under the hero, and the progress bar's locked/unlocked end caps.

## 5. Layout

- **Bezel frame:** `body` background `--bezel`. Major sections are panels: margin `0 16px`, radius **28px desktop / 20px mobile**, `--surface` or `--hero-grad`. Panels are separated by 16px of bezel. This framing is the "fun" layer; keep it on landing, rules, course, and the dashboard shell.
- **Inside panels** use calm structure: 12-column grid, container 1180px, gutter 24px (16px mobile). Dashboard: 8 main + 4 side at ≥1024px, single column below.
- **Notch tab:** hero panels only (landing, course). SVG trapezoid with rounded shoulders, filled `--bezel`, holding the wordmark. On mobile the notch shrinks to 200px wide.
- **Radius scale:** 6 inputs/buttons, 10 cards, 999 pills/chips, 28/20 panels. Nested cards inside a panel do not get their own shadow.
- **Elevation:** borders, not shadows. One shadow only, for modals.
- **Spacing:** 4, 8, 12, 16, 24, 32, 48, 64, 96. Section padding inside panels 48px desktop, 24px mobile.
- **Rhythm (dial 2):** consistent grid with a few deliberate breaks. Allowed breaks: the hero, the "how it works" 3-step strip, the settlement outcome table. Don't give every section the same title + 3 cards layout.
- **Mobile header:** one row. Wordmark left, wallet chip + menu button right; nav moves to a sheet. Never three rows.
- **Wide tables on mobile:** turn into stacked label/value rows, or scroll horizontally inside the panel with a visible edge fade. Never break numbers.

## 6. Components

- **Buttons.** Primary: filled `--maroon`, `--on-maroon` text, 44px min height, 6px radius, weight 600. Secondary: 1.5px `--line-strong` border, ink text. Tertiary: text link with underline on hover. **One primary per screen.** On the disconnected dashboard, "Connect wallet" lives in the main panel; the header shows only a quiet wallet chip.
- **Pills/chips:** 999 radius, `label` type. Dark pill (`--ink` bg, `--bezel` text) for the Devnet tag and step numbers, a nod to OVRA's dark pills.
- **Wallet chip:** avatar dot + `0x1234…abcd` (mono) + copy button. States: disconnected, connecting (spinner), connected, wrong network (danger outline + "Switch to Devnet").
- **Status badge:** icon + label + soft bg. Same shape for all roles.
- **Progress:** thick 10px track in `--surface-tint`, fill `--maroon`, end cap turns `--brass` with a small lock-open icon when complete.
- **Locked seal:** circular brass badge with a lock glyph and "20.00 Test USDC locked". This is the screen's brass moment after locking.
- **Modal:** focus moves in on open, focus is trapped, Esc and backdrop click close it, focus returns to the trigger. Destructive confirm button is the only filled danger button in the product.
- **Scenario simulator (dev tool):** collapse it into a small "Dev: fixture" dropdown or drawer pinned to the bottom-left. It should never sit above the learner's content. Use a radio group, not tabs.
- **Icons:** one line icon set, 1.75px stroke, 20px. No emoji as icons.

## 7. Motion (dial 2)

| What | Duration | Easing |
|---|---|---|
| hover/press, color/border | 150ms | `ease-out` |
| panel/section reveal on scroll (landing only) | 500ms, stagger 80ms | `cubic-bezier(.2,.7,.2,1)` |
| modal in / out | 200ms / 150ms | ease-out / ease-in |
| progress fill | 600ms | ease-out |
| **signature moment:** lock confirmed, the latch cut in the seal closes (gap animates to 0) and the brass seal scales 0.92→1 | 450ms | spring-like ease-out |
| pass result: the word's latch cut opens, brass confetti-free shimmer on the seal | 600ms | ease-out |

Animate only `transform` and `opacity` (and mask position for the latch). No parallax, no pinning, no marquee inside the app. Under `prefers-reduced-motion: reduce`, everything becomes an instant state change. Clear every `setTimeout` used for simulated transitions on unmount or re-click.

## 8. Voice (copy)

- English-first, plain, second person. Short sentences. Encouraging on progress ("Module 3 done. 4 to go."), exact on money ("If you fail after appeals, you get 10.00 back and 10.00 is slashed.").
- Never: "Unlock the power of", "revolutionary", "seamless", rocket or fire emoji, fake stats, fake testimonials.
- Every money statement pulls numbers from policy constants (`SETTLEMENT_POLICY`, `formatUsdcAmount`); never hard-code 20/10/48h/72h in copy.

## 9. Invariants kept from v1

Persistent `Test USDC · Devnet` strip on every route; BigInt money formatting; local time + exact UTC on every deadline; `commitment: null` is an empty state while 503 is an error state; full pre-lock disclosures; skip link, `h1→h2→h3`, 44px targets, visible focus ring, WCAG AA (4.5:1 text, 3:1 UI); 9-state coverage (loading, empty, error, disabled, focus, hover, selected, submitting, success).

## 10. Anti-slop guardrails specific to Lock-In

- No purple-on-black crypto look, no neon glow, no radial orbs, no rainbow gradients. The only gradient is the hero panel's maroon tint.
- No "glass" cards over gradients in the app.
- No stock 3D coins or lock illustrations. If an illustration is needed, use flat geometric shapes in maroon tints.
- Brass at most once per screen; stencil cut at most once per screen.
- No section exists just because landing pages usually have one.

## 11. Ship checklist

- [ ] Dials held: energy 2, rhythm 2, motion 2 on every route.
- [ ] One primary action and at most one brass moment per screen.
- [ ] Contrast checked in light and dark, including text on `--hero-grad`.
- [ ] 390px: one-row header, no wrapped numbers, no clipped labels, no horizontal page overflow.
- [ ] Dark mode has no light flash on load.
- [ ] Modal focus trap and return, Esc, backdrop click.
- [ ] Reduced motion respected; timers cleaned up.
- [ ] No hard-coded policy numbers or versions in UI.
- [ ] antislop Delivery Gate report attached to the PR.
