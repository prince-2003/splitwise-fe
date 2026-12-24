# UI and accessibility audit, 2026-12-24

Canon public-2026.11.06-1, checksum 2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f. Detector: unslop 1.0.3. Written at commit bb17a63.

Canon routed: copy, interface, process. No detector bindings exist, so canon rules were checked by hand.

| Order | Plan | Status |
|---|---|---|
| 1 | 001 dropdown value and QR names | done |
| 2 | 004 screen reader structure | done |
| 3 | 002 split inputs touch area | done |
| 4 | 003 small targets | done |
| 5 | 005 no mono for amounts | done |
| 6 | 006 section label case | done (option A) |

## Checked and clean
Colour contrast in both themes, reduced motion, iOS input zoom, emoji, tabular figures, press scale, horizontal overflow at 390px.

## Dismissed
- Lines, cards and shadows: defined by the design system.
- Detector: 96 arbitrary values (mostly deliberate fluid sizes), clickable backdrop (Esc and a close button exist), print colours, sheet exit ease-in (design system), placeholder dash.
- Small text links inside sentences (exempt); account button name "… account menu" over initials.

## Not covered
Screen reader by ear, keyboard-only walkthrough, real phones, desktop width, invite and device-approval screens.
