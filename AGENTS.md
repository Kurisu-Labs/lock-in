# Lock-In agent notes

## Design direction
For any UI, web page, or user-facing copy work, read `DESIGN.md` (repo root) first for direction. It replaces the v1 "Swiss Technical Ledger" palette in `design-system/MASTER.md`; where they conflict, `DESIGN.md` wins.

## Git
Do not add AI tools as author, co-author, or in commit trailers.

<!-- antislop:start -->
## Anti-Slop (Project Skills)
Installed skills in `.agents/skills/` (antislop v4.0.2):
- `antislop` (core rules R-01 to R-40, Liveliness Toolkit, mandatory Delivery Gate)
- `antislop-ui` (layout, color, components, motion, performance)
- `antislop-copywriting` (copy, CTAs, tone, anti-AI writing, markdown hygiene)
- `antislop-human` (WCAG contrast, keyboard, focus, states, interaction affordances)
- `antislop-layoutmobile` (responsive breakpoints, grids, overflow, tap targets, mobile nav)
- `antislop-code` (code comment hygiene)
- `antislop-pixel` (1:1 reference reproduction & measured design spec)

**Mode:** `during` (apply rules while planning and building UI, web pages, user-facing copy, or code comments; close every UI deliverable with the mandatory Delivery Gate PASS/FAIL report). Read `DESIGN.md` first for visual direction, then apply the relevant `antislop` skills from `.agents/skills/` as the filter. Do not apply to backend, Solana program, data, infrastructure, or test-only work (except comment cleanup when requested).
<!-- antislop:end -->
