# Tidy headings, the sheet header and one button name

Status: ready. TOUCHES-DS (src/ui/BottomSheet.tsx)
Canon public-2026.11.06-1, checksum 2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f. Detector: unslop 1.0.3. Written at commit bb17a63.

## Problem
axe `landmark-no-duplicate-banner`, `landmark-unique`, `heading-order` (moderate), label-in-name (WCAG 2.5.3).

- `src/ui/BottomSheet.tsx:148` uses `<header>`, which reads as a second page banner.
- A group page goes from `h1` to the expense titles' `h3` (`ExpenseRow.tsx:153`).
- `SecurityRecoverySections.tsx:467` `aria-label="Add recovery email"` on a button showing "Add email".

## Target
One banner, no skipped heading level, and a name that starts with the visible words.

## Repo conventions
`sr-only` headings are already used in `DashboardView.tsx`.

## Steps
1. BottomSheet: `<header>` to `<div>` (and the closing tag).
2. `ExpensesSection.tsx`: add `<h2 className="sr-only">Expenses</h2>` as the first child of the section.
3. Change the label to "Add email for account recovery"; update tests that use the old name.

## Do not touch
Anything visual.

## Verification
- `npx vitest run`, `npx tsc -b`, `npx eslint src`, `npm run build` all pass.
- Nothing looks different.
