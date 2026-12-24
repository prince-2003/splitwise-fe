# Decide the capital-letter section labels

Status: REQUIRES-APPROVAL. TOUCHES-DS (design system file, or src/ui/SettingsList.tsx and the headings)
Canon public-2026.11.06-1, checksum 2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f. Detector: unslop 1.0.3. Written at commit bb17a63.

## Problem
ST-5 (soft). The design system says "Sentence case across all headings, button labels, and chips".

`uppercase tracking-wider` headings: `ActivityView.tsx:330,453`, `FriendDetailModal.tsx:190,270`, `GroupShareMembersModal.tsx:725`, `OnboardingCarousel.tsx:48`, `WelcomeEntryView.tsx:305`, `SidebarGroups.tsx:75,203`, `SidebarNav.tsx:52`, `SettingsList.tsx:30`.

**Decide first:**
- A (recommended): follow the design system and remove the capitals. The look changes slightly.
- B: keep them and add "small capital section labels" to the design system as a named style.

## Target
A: no `uppercase tracking-wider` on those lines. B: one sentence in the design system.

## Repo conventions
Design system, Capitalization.

## Steps
1. Get the owner's choice.
2. A: remove the two classes from each listed line. B: edit the design system only.

## Do not touch
`RecoveryCodeModal.tsx:119` (uppercase input for codes).

## Verification
- `npx vitest run`, `npx tsc -b`, `npx eslint src`, `npm run build` all pass.
- Headings read in sentence case (A).
