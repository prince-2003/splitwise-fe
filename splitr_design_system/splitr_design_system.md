---
name: "Splitr — Tactile Precision Fintech"
description: "An offline-first, zero-password expense-splitting PWA design system blending editorial calm with cryptographic precision for friends and flatmates in India."
---

> **Decisions log (do not revert):**
> - 2026-12-22: Amounts use Plus Jakarta Sans with ordinary numerals; JetBrains Mono is only for codes people copy or type.
> - 2026-12-22: Press feedback is exactly `scale(0.96)`.
> - 2026-12-22: Touch sizes use the `tap` / `tap-lg` / `control` / `control-sm` tokens; 44px is the touch minimum.
> - 2026-12-22: Empty and finished states use the `EmptyArt` illustration set (see Illustrations).
> - 2026-12-22: Interface copy avoids em-dash cadence. Use a full stop, a colon or a middle dot (`·`) instead.

## Overview

Splitr is an offline-first, zero-password expense-splitting PWA built for friends and flatmates in India (default currency: INR ₹). Its visual language — **Tactile Precision Fintech** — pairs the editorial calm of Wise and Monzo with the crisp, hardware-inspired craft of Nothing and Linear.

The interface rejects generic SaaS dashboards, heavy gray tables, and cluttered cards in favor of warm alabaster paper surfaces, razor-sharp hairline borders, and clear, calm figures that make every rupee balance effortless to scan. Deep obsidian charcoal surfaces are reserved exclusively for primary actions and cryptographic trust moments — such as the Device Vault, Incoming 6-Digit Approval banners, and QR pairing cards — so security feels intentional, tactile, and calm rather than intimidating.

## Colors

The palette is anchored by a warm alabaster canvas (`#F6F5F0`) that reduces glare on mobile screens, paired with pure crisp white (`#FFFFFF`) elevated cards and hairline warm-stone borders (`#E6E4DC`). Deep obsidian charcoal (`#121316`) grounds primary CTAs and high-contrast security surfaces.

Semantic colors follow strict functional discipline and are never used decoratively:

- **Emerald (`#0D9458` on `#EAF7F0` soft mint tint):** Strictly for `+₹` balances owed to you and settled states. Text on mint tint uses deep forest green (`#00522E`) to guarantee WCAG AA contrast.
- **Coral Vermilion (`#D94336` on `#FFEDEA` soft blush tint):** Strictly for `-₹` balances you owe and destructive actions such as revoking a device or kicking a member. Text on blush tint uses deep crimson (`#910A09`).
- **Warm Amber (`#D97706` on `#FFF4E5` soft cream tint):** Strictly for offline status indicators, "Pending sync" badges, and `409 Conflict` resolution alerts. Text on cream tint uses deep ochre (`#6E3900`).

```yaml
colors:
  alabaster: "#F6F5F0"
  obsidian: "#121316"
  on-obsidian: "#FFFFFF"
  warm-stone: "#E6E4DC"
  emerald: "#0D9458"
  emerald-tint: "#EAF7F0"
  on-emerald-tint: "#00522E"
  coral: "#D94336"
  coral-tint: "#FFEDEA"
  on-coral-tint: "#910A09"
  amber: "#D97706"
  amber-tint: "#FFF4E5"
  on-amber-tint: "#6E3900"
  light:
    primary: "#121316"
    on-primary: "#FFFFFF"
    secondary: "#464744"
    on-secondary: "#FFFFFF"
    surface: "#F6F5F0"
    surface-card: "#FFFFFF"
    surface-subtle: "#EFECE4"
    on-surface: "#121316"
    on-surface-muted: "#5E5F5B"
    outline: "#E6E4DC"
    outline-strong: "#C7C7C2"
    success: "#006D3F"
    on-success: "#FFFFFF"
    error: "#B4281F"
    on-error: "#FFFFFF"
    warning: "#904D00"
    on-warning: "#FFFFFF"
```

## Typography

Splitr uses a two-family typographic system designed for rapid financial scanning on mobile:

- **Plus Jakarta Sans** handles all headings, navigation labels, and body copy. Its geometric clarity and generous x-height keep dense group lists and split breakdowns airy and legible.
- **Plus Jakarta Sans also sets every `₹` amount, balance, percentage and split ratio**, with the font's ordinary (proportional) numerals. No `tabular-nums`, no slashed zero, no monospace for numbers.
- **JetBrains Mono is only for strings a person copies or types character by character:** 6-digit approval and verification codes, recovery codes, pairing codes and links, UPI IDs, and developer-facing text such as stack traces. Never for amounts, labels or headings.
- The `mono-*` size tokens below keep their names for code compatibility (`text-mono-xl` and so on), but they are **sizes only**. The font family comes from the element: Sans for amounts, Mono for codes.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.25px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.3px
  mono-xl:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  mono-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.25px
  mono-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Splitr is engineered as a **mobile-first PWA** (390px baseline viewport) using a fluid single-column layout with `16px` horizontal page margins and a strict `4px`/`8px` spacing scale. On tablet and desktop viewports (`>= 768px`), content centers inside a `480px` max-width mobile column on the `#F6F5F0` alabaster canvas to preserve thumb-zone ergonomics.

- **Touch Targets:** Use the named size tokens, never raw pixel values like `min-h-[44px]`: `tap` (44px) is the minimum for every interactive control on touch screens; `tap-lg` (48px) is for primary buttons, list rows and bottom-dock items; `control` (40px) and `control-sm` (36px) are allowed **only behind `md:`** (desktop, pointer input). Defined in `src/index.css` as `--spacing-tap`, `--spacing-tap-lg`, `--spacing-control`, `--spacing-control-sm`.
- **Bottom Navigation Dock:** Anchored to the bottom of the viewport with safe-area bottom padding (`pb-[env(safe-area-inset-bottom,16px)]`), separated from scrolling content by a `1px` warm-stone hairline border.
- **Draggable Bottom Sheets:** All secondary flows (Add Expense, Settle Up, Device Pairing QR, Conflict Resolution) open as draggable bottom sheets with a centered `36px x 4px` grab handle and a dimmed backdrop (`rgba(18, 19, 22, 0.45)`), never centered desktop modals.

```yaml
spacing:
  unit-xs: 4px
  unit-sm: 8px
  unit-md: 12px
  unit-lg: 16px
  unit-xl: 20px
  unit-2xl: 24px
  section-gap: 32px
  page-margin: 16px
  tap: 44px          # touch minimum
  tap-lg: 48px       # primary buttons, rows, dock
  control: 40px      # desktop (md:) only
  control-sm: 36px   # desktop (md:) only
```

## Elevation & Depth

Hierarchy relies on **tonal layering and crisp `1px` hairline borders** rather than heavy drop shadows:

- **Canvas vs. Card:** The `#F6F5F0` alabaster ground steps up to `#FFFFFF` pure white cards, bounded by a `1px solid #E6E4DC` warm-stone hairline.
- **Security Surfaces:** Obsidian `#121316` cards (Device Vault, 6-Digit Approval banner, QR cards) sit flush with zero border or a subtle `1px solid rgba(255, 255, 255, 0.12)` inner highlight, creating unmistakable visual authority.
- **Floating Chrome:** Only the bottom navigation dock and active bottom sheets use a soft, diffused ambient shadow (`0 -8px 24px rgba(18, 19, 22, 0.08)`) to separate floating controls from scrolling ledger items.

## Shapes

Corners are generous, approachable, and tactile:

- **Cards & Security Banners:** `16px` (`lg`) to `20px` (`xl`) radii.
- **Inputs & List Containers:** `14px` (`md`) to `16px` (`lg`).
- **Tactile Pill Chips, Badges & Primary CTAs:** Full pill (`9999px`) for quick-filter chips, status badges (`Pending sync`, `Settled`), and primary action buttons.
- **Bottom Sheets:** `24px` (`2xl`) top-left and top-right radius, flat bottom edge.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 14px
  lg: 16px
  xl: 20px
  2xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion feels **crisp, tactile, and mechanical** — like a precision click-detent rather than a bouncy toy.

- **Tactile Feedback:** Buttons and pill chips respond within `100ms` with a `scale(0.96)` press state, exactly 0.96 everywhere (buttons, chips, cards, the new-expense button). The shared presets are `MICRO_PRESS` and `CARD_TAP_SCALE` in `src/components/motion.ts`; use them instead of inline values.
- **Bottom Sheets:** Slide up over `260ms` with a decisive deceleration curve (`cubic-bezier(0.2, 0, 0, 1)`) and dismiss faster (`180ms`) with acceleration.
- **Selection glide:** The mark on the selected phone tab and sidebar item slides to the next one over `160ms`, with no bounce.
- **Skeleton handoff:** A skeleton cross-fades into its content over `200ms`.
- **Menus:** A dropdown grows from the control that opened it (`scale(0.96)` to 1, `140ms`).
- **Toggles:** A switch thumb stretches slightly while pressed.
- **Sync & Conflict States:** Status badges cross-fade smoothly (`200ms`) without shifting surrounding layout. Respect `prefers-reduced-motion` by reducing transitions to instant opacity changes.

```yaml
motion:
  press:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  sheet-enter:
    duration: 260ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  sheet-exit:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
  state-fade:
    duration: 200ms
    delay: 0ms
    timingFunction: ease-in-out
```

## Voice & Content Strategy

- **Tone:** Calm, direct, and reassuring — never cute or robotic. Financial clarity comes first; cryptographic security is explained in plain human terms ("Verify 6-digit code on your other device", never "ECDH key exchange pending").
- **Capitalization:** Sentence case across all headings, button labels, and chips ("Add expense", "Pending sync", "Device vault").
- **Currency & Numbers:** Always prefix Indian Rupees with `₹` and format using Indian numbering (`en-IN`, e.g., `₹1,24,500` or `₹450.00`). Omit `.00` on whole-rupee summary totals when space is tight, but keep exact paise in itemized splits.
- **Offline & Conflict Copy:** State what happened and the exact next step ("Saved offline · Will sync when online", "Edited on 2 devices · Choose version to keep").

## Illustrations

Empty and finished states carry one small line illustration, drawn in the Hairline style: isometric, single-weight hairlines, monochrome, with exactly one highlighted stroke.

- **Component:** `<EmptyArt kind="..." />` in `src/components/EmptyArt.tsx`. It is 160px wide, decorative (`aria-hidden`) and lazy-loaded, with its space reserved. The text beside it must already explain the state on its own.
- **Engine:** `src/components/hairline/kernel.js` is vendored from `@lucasmarkes/hairline` (MIT). Do not edit it. Figures live in `src/components/hairline/figures/` and are made with the `hairline-create` skill.
- **Set:**

| Kind | Figure | Where |
|---|---|---|
| `no-groups` | coin tray, empty wells | Dashboard, no-group state |
| `no-expenses` | empty plate on a laid mat | Group ledger |
| `no-results` | magnifying glass over a blank receipt | Filtered lists, activity tabs |
| `no-activity` | service bell | Activity, all tab |
| `settled` | three level coin stacks (emerald) | "All settled up" panel |
| `not-found` | signpost with blank arrows | 404, group not found |
| `offline` | plug short of an Indian socket (amber) | Reserved for a whole-screen offline state; banners stay text-only |

- **Rules for new figures:**
  - Use a physical, everyday object, with the Indian version where one exists.
  - Keep it calm, never cute: no faces.
  - Motion is mechanical, with near-critically-damped springs and detents.
  - With a pointer the figure answers hover. On touch screens (`hover: none`) it loops its `tour` by itself, stops under a finger, and stays still for reduced motion.
  - The rest pose must carry the meaning at 160px.
  - The highlight colour has a job: emerald only for settled, amber only for offline, otherwise the on-surface ink. Never coral.
  - Use pictures only for whole-screen or whole-panel states, never on banners, toasts or inline badges.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Drawer** → `@components/drawer.html` — `drawer-left`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
