# Use the normal font for amounts and labels

Status: ready
Canon public-2026.11.06-1, checksum 2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f. Detector: unslop 1.0.3. Written at commit bb17a63.

## Problem
KR-19 (hard), and the design system: "JetBrains Mono is only for strings a person copies or types". The design system governs.

`font-mono` on amounts or labels: `FriendsView.tsx:222` and `:229`, `WelcomeEntryView.tsx:361`, `DashboardView.tsx:753`, `ActivityView.tsx:636`.

## Target
Plus Jakarta Sans.

## Repo conventions
`ExpenseRow.tsx` shows the same dash without `font-mono`.

## Steps
1. Delete `font-mono` from those five class lists.

## Do not touch
Codes, links, UPI IDs and inputs for them stay mono.

## Verification
- `npx vitest run`, `npx tsc -b`, `npx eslint src`, `npm run build` all pass.
- Friends amounts match the dashboard.
