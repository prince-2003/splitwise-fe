# Say the chosen value and name the QR codes

Status: ready. TOUCHES-DS (src/ui/SelectDropdown.tsx)
Canon public-2026.11.06-1, checksum 2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f. Detector: unslop 1.0.3. Written at commit bb17a63.

## Problem
Accessibility: axe `label-content-name-mismatch` (serious, WCAG 2.5.3) and `svg-img-alt` (serious, WCAG 1.1.1).

- `src/ui/SelectDropdown.tsx:181` `aria-label={ariaLabel}` replaces the button's text, so a screen reader says "Group" or "Paid by" and never the chosen value.
- `QRCodeSVG` renders `role="img"` with no name: `src/features/devices/AccountPairingCard.tsx:249`, `src/features/modals/GroupShareMembersModal.tsx:653`, `src/features/modals/RecoverMemberModal.tsx:87`, and both codes in `src/features/modals/SettleModal.tsx`.

## Target
- Trigger button only: `aria-label={selected ? `${ariaLabel}: ${selected.label}` : ariaLabel}`. The listbox keeps `aria-label={ariaLabel}`.
- `title` prop on each code: "QR code to link a device", "QR code to join the group", "QR code to recover this member", "UPI payment QR code".

## Repo conventions
`qrcode.react` already supports `title`.

## Steps
1. Add a test that the Group trigger's accessible name is "Group: <group name>".
2. Make the label change.
3. Update tests that look the trigger up by the exact name "Group" or "Paid by" (use `/^Group:/`).
4. Add the five `title` props.

## Do not touch
The dropdown keyboard handling and styling.

## Verification
- `npx vitest run`, `npx tsc -b`, `npx eslint src`, `npm run build` all pass.
- A screen reader reads the chosen group and payer.
