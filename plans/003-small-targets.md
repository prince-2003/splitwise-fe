# Raise the last two small controls to 44px

Status: ready
Canon public-2026.11.06-1, checksum 2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f. Detector: unslop 1.0.3. Written at commit bb17a63.

## Problem
KR-3 (hard).

- `src/features/activity/ActivityView.tsx:498` the settlement row button is 39px tall.
- The "All" filter chip on Activity is 43px wide.

## Target
Both at least 44x44.

## Repo conventions
`min-h-tap` / `min-w-tap` tokens.

## Steps
1. Add `min-h-tap` to the settlement row button.
2. Add `min-w-tap` to the Activity filter chips.

## Do not touch
Colours and spacing.

## Verification
- `npx vitest run`, `npx tsc -b`, `npx eslint src`, `npm run build` all pass.
- Both measure 44px or more.
