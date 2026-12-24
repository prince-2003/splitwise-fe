# Make the split and amount boxes easy to tap

Status: ready
Canon public-2026.11.06-1, checksum 2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f. Detector: unslop 1.0.3. Written at commit bb17a63.

## Problem
KR-3 (hard): at least 44x44 on touch screens. Measured at 390px wide.

- `src/features/modals/ExpenseFormModal.tsx`: Percent inputs are 44x16, Shares 40x16, Exact similar. Their bordered wrapper is a `div`, so tapping the padding does nothing.
- The big amount inputs (30px tall) in `ExpenseFormModal.tsx` and `SettleModal.tsx` sit in the same kind of `div`.

## Target
The whole bordered box focuses its input and is at least 44px tall on phones.

## Repo conventions
Size tokens `min-h-tap md:min-h-control-sm` (design system, Layout & Spacing).

## Steps
1. Exact and Percent: change the wrapper `div` to `label` and add `min-h-tap md:min-h-control-sm`.
2. Shares: the wrapper holds buttons, so keep the `div`; add `min-h-tap md:min-h-[32px]` to the input.
3. Amount fields: change the wrapper `div` to `label`. The existing `<label htmlFor>` above stays.

## Do not touch
Split maths, `useExpenseForm`, input values and names.

## Verification
- `npx vitest run`, `npx tsc -b`, `npx eslint src`, `npm run build` all pass.
- On a phone, tapping anywhere in each box puts the cursor in it.
