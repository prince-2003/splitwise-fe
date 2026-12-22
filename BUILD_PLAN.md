# Splitr-fe — Greenfield Frontend Architecture & Build Plan

> **Status: implemented (this repo is `Splitr`).** All phases in section 5 are done, and the app has since gained features beyond this plan: confirmations, expiring links, kitty rules, recovery/passkeys UI, drafts and persisted-state versioning (see `docs/FEATURES-AND-ARCHITECTURE.md` for the current architecture). The directory tree and porting tables below are the original blueprint; where they differ from the code, section 2a below and the feature doc win.
>
> **Original scope:** Read-only audit of `DevDynamics-fe`, live `DevDynamics` backend contracts, and `splitr_design_system/` (`splitr_design_system.md` + 19 Stitch HTML screens) is complete. This document is the blueprint for building the brand-new `Splitr-fe` repository from scratch with **100% wire and storage compatibility** and **zero backend changes**.

---

## Executive Contract Clarifications (Verified Against Live Backend)

Before scaffolding, these critical differences between older documentation and the **actual live code** in `DevDynamics` + `DevDynamics-fe` were verified directly and are locked into this plan:

1. **Canonical Signature Includes `timestamp` (`x-timestamp`):**
   - `DevDynamics/src/middleware/auth/deviceSignature.ts` and the old `DevDynamics-fe/src/utils/deviceAuth.ts` actually sign (the canonical string and header names now live in the shared contract, `src/contract/signing.ts`, synced from `DevDynamics/contract` with `npm run contract:sync`):
     - **HTTP:** `` `${METHOD}:${apiPath}:${timestamp}:${nonce}:${sha256Hex(rawBody)}` `` (with `x-timestamp` header, ±5 min window).
     - **WebSocket:** `` `WS:/ws:${timestamp}:${nonce}:${sha256Hex("")}` ``.
   - `apiPath` strips trailing slashes (`rawPath.replace(/\/+$/, "") || "/"`) while **preserving query strings** (e.g., `?paginated=1&limit=50` or `?expectedVersion=3`).
   - `Splitr-fe` MUST use this exact `timestamp`-inclusive format to stay 100% wire-compatible.

2. **TanStack Query Cache Uses IndexedDB (`splitr-rq-cache`) With Legacy Cleanup:**
   - `DevDynamics-fe/src/queries/queryClient.ts` persists snapshots to IndexedDB (`DB: "splitr-rq-cache"`, store `"snapshots"`, key `"cache-v1"`) with a `250ms` debounce and `7-day` (`604_800_000 ms`) `MAX_CACHE_AGE_MS`, and removes `localStorage.getItem("splitr-rq-cache-v1")` as `LEGACY_LOCALSTORAGE_KEY`.
   - `Splitr-fe` will preserve `"splitr-rq-cache"` + legacy `"splitr-rq-cache-v1"` cleanup verbatim.

3. **Idempotency Header:**
   - `DevDynamics` `enforceIdempotency` reads `res.locals.signatureMeta?.nonce ?? res.locals.idempotencyKey ?? req.headers["x-nonce"]`. All signed mutations in `DevDynamics-fe` send `x-nonce` (reusing each queued item's `item.nonce` across retries) and omit a separate `Idempotency-Key` header (though `DevDynamics` CORS allows both). We will preserve `x-nonce` reuse byte-for-byte.

---

## 1. Clean-Room Tech Stack & Modern Scaffold Spec

### 1.1 Exact Package Manifest

| Layer | Package | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Runtime** | `react`, `react-dom` | `^19.1.0` | React 19 UI runtime |
| **Language** | `typescript` | `~5.8.3` | Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) |
| **Bundler** | `vite`, `@vitejs/plugin-react` | `^7.0.4`, `^4.6.0` | Fast ESM dev server & production bundler |
| **Styling** | `tailwindcss`, `@tailwindcss/vite` | `^4.1.11` | Tailwind CSS v4 CSS-first `@theme` engine |
| **Server State** | `@tanstack/react-query` | `^5.108.4` | Persisted query cache, `combine` selectors, WS invalidation |
| **Client/Offline State** | `zustand` | `^5.0.6` | Persisted `splitr-backend-v1` tokens, FIFO queue, conflicts |
| **QR Generation** | `qrcode.react` | `^4.2.0` | Scannable `QRCodeSVG` for group invites & device linking |
| **PWA** | `vite-plugin-pwa` | `^2.0.0` | Workbox service worker (`registerType: "prompt"`, offline shell, font cache) |
| **Linting / Types** | `eslint`, `typescript-eslint`, `@types/react`, `@types/react-dom`, `@types/node` | `^9.30.1`, `^8.35.1`, `^19.1.8`, `^19.1.6`, `^24.0.14` | Static analysis & Vite Node path types |

> **Design Note on Icons & Routing:**
> - **Icons:** All 19 Stitch screens use **Material Symbols Outlined** (`wght,FILL@100..700,0..1`), with inline SVG exclusively for the Splitr brand mark and `QRCodeSVG` for QR codes. Using Material Symbols Outlined directly eliminates icon drift from `lucide-react`.
> - **Navigation:** `DevDynamics-fe` routes via Zustand `activeNav` + `activeGroupId` synchronized with `window.history` (`splitrNav`, `splitrModal`, `?group=...`) rather than `<Routes>` in `react-router-dom`. Dropping unused `react-router-dom` avoids dual-router history conflicts on mobile PWA Back gestures.

### 1.2 Font Import Ordering & Tailwind CSS v4 `@theme` Mapping

In `src/index.css`, the Google Fonts `@import url(...)` **MUST appear before** `@import "tailwindcss";` (CSS spec requires `@import` rules to precede all other statements except `@charset`):

```css
@import url("https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block");
@import "tailwindcss";

@theme {
  /* Core Palette — splitr_design_system.md */
  --color-alabaster: #F6F5F0;
  --color-obsidian: #121316;
  --color-on-obsidian: #FFFFFF;
  --color-warm-stone: #E6E4DC;

  /* Semantic Status Colors */
  --color-emerald: #0D9458;
  --color-emerald-tint: #EAF7F0;
  --color-on-emerald-tint: #00522E;
  --color-coral: #D94336;
  --color-coral-tint: #FFEDEA;
  --color-on-coral-tint: #910A09;
  --color-amber: #D97706;
  --color-amber-tint: #FFF4E5;
  --color-on-amber-tint: #6E3900;

  /* Semantic Light Surface Tokens */
  --color-light-primary: #121316;
  --color-light-on-primary: #FFFFFF;
  --color-light-secondary: #464744;
  --color-light-on-secondary: #FFFFFF;
  --color-light-surface: #F6F5F0;
  --color-light-surface-card: #FFFFFF;
  --color-light-surface-subtle: #EFECE4;
  --color-light-on-surface: #121316;
  --color-light-on-surface-muted: #5E5F5B;
  --color-light-outline: #E6E4DC;
  --color-light-outline-strong: #C7C7C2;
  --color-light-success: #006D3F;
  --color-light-error: #B4281F;
  --color-light-warning: #904D00;

  /* Typography Families */
  --font-sans: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;

  /* Type Scale */
  --text-display-lg: 2.25rem;
  --text-display-lg--line-height: 2.625rem;
  --text-display-lg--letter-spacing: -0.75px;

  --text-display-lg-mobile: 1.875rem;
  --text-display-lg-mobile--line-height: 2.25rem;
  --text-display-lg-mobile--letter-spacing: -0.5px;

  --text-headline-lg: 1.5rem;
  --text-headline-lg--line-height: 1.875rem;
  --text-headline-lg--letter-spacing: -0.4px;

  --text-headline-md: 1.25rem;
  --text-headline-md--line-height: 1.625rem;
  --text-headline-md--letter-spacing: -0.25px;

  --text-title-md: 1rem;
  --text-title-md--line-height: 1.375rem;
  --text-title-md--letter-spacing: -0.1px;

  --text-body-md: 0.9375rem;
  --text-body-md--line-height: 1.375rem;

  --text-body-sm: 0.8125rem;
  --text-body-sm--line-height: 1.125rem;

  --text-label-lg: 0.875rem;
  --text-label-lg--line-height: 1.125rem;
  --text-label-lg--letter-spacing: 0.1px;

  --text-label-sm: 0.75rem;
  --text-label-sm--line-height: 1rem;
  --text-label-sm--letter-spacing: 0.3px;

  --text-mono-xl: 2rem;
  --text-mono-xl--line-height: 2.375rem;
  --text-mono-xl--letter-spacing: -0.5px;

  --text-mono-lg: 1.375rem;
  --text-mono-lg--line-height: 1.75rem;
  --text-mono-lg--letter-spacing: -0.25px;

  --text-mono-md: 0.9375rem;
  --text-mono-md--line-height: 1.25rem;

  --text-mono-sm: 0.75rem;
  --text-mono-sm--line-height: 1rem;
  --text-mono-sm--letter-spacing: 0.2px;

  /* Spacing & Radii */
  --spacing-unit-xs: 4px;
  --spacing-unit-sm: 8px;
  --spacing-unit-md: 12px;
  --spacing-unit-lg: 16px;
  --spacing-unit-xl: 20px;
  --spacing-unit-2xl: 24px;
  --spacing-section-gap: 32px;
  --spacing-page-margin: 16px;
  --spacing-touch-min: 48px;

  --radius-sm: 8px;
  --radius-DEFAULT: 12px;
  --radius-md: 14px;
  --radius-lg: 16px;
  --radius-xl: 20px;
  --radius-2xl: 24px;

  /* Motion Timing */
  --ease-sheet-enter: cubic-bezier(0.2, 0, 0, 1);
  --ease-sheet-exit: cubic-bezier(0.3, 0, 1, 1);
}
```

Additional utility rules in `src/index.css`:
- ~~`.tabular-mono`~~: removed 2026-12-22. Amounts use Plus Jakarta Sans with ordinary numerals; see `splitr_design_system/splitr_design_system.md`.
- `.material-symbols-outlined`: `display: inline-block; width: 1em; height: 1em; line-height: 1 !important; overflow: hidden;`
- `@media (prefers-reduced-motion: reduce)` override collapsing sheet/button transitions to instant opacity fades.
- Workbox `runtimeCaching` caches `https://fonts.googleapis.com/*` and `https://fonts.gstatic.com/*` with `CacheFirst` (1-year TTL) so fonts and Material Symbols work 100% offline.

---

## 2. Proposed Clean Directory Architecture

Separating protocol/cryptography/state (`src/core/`), headless React orchestration (`src/hooks/`), Stitch design primitives (`src/ui/`), and feature views (`src/features/`):

```text
Splitr-fe/
├── index.html
├── package.json
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
├── vite.config.ts
├── public/
│   ├── splitr.svg
│   ├── pwa-192x192.png
│   └── pwa-512x512.png
└── src/
    ├── main.tsx                        # React 19 root + QueryClientProvider + registerSW OTA loop
    ├── index.css                       # Google Fonts + @import "tailwindcss" + @theme tokens
    ├── App.tsx                         # Top-level coordinator (layout shell, banners, modals, shortcuts)
    │
    ├── core/                           # Zero UI / pure protocol, crypto, math, and state
    │   ├── types.ts                    # Domain models, QueuedMutation, SyncConflict, GroupTokens
    │   ├── storageConstants.ts         # Exact IDB & localStorage keys ("splitr-device-auth", "splitr-backend-v1", etc.)
    │   ├── deviceAuth.ts               # WebCrypto ECDSA P-256 non-extractable keys, IDB keypairs, canonical signing
    │   ├── apiClient.ts                # All 36 REST endpoints, ApiError, sanitizeApiMessage, PaginatedResponse
    │   ├── deviceAuthWs.ts             # /ws protocol, WS canonical signing, 3s reconnect, acks, wake listeners
    │   ├── queryKeys.ts                # Exact backend-emitted TanStack Query v5 tuple keys
    │   ├── queryClient.ts              # QueryClient defaults + 250ms IDB persistence ("splitr-rq-cache")
    │   ├── ledger.ts                   # Integer-cent split math, buildEvenExactMap/PctMap, balances, debts, formatINR
    │   ├── categories.ts               # ExpenseCategory metadata mapped to Material Symbols names
    │   └── store.ts                    # Zustand persisted store + queue/conflict/auth/revocation actions
    │
    ├── hooks/                          # Clean headless hooks (decoupled from DOM markup)
    │   ├── useSplitrData.ts            # TanStack Query v5 queries, combine selectors, FIFO overlay, auto-unlock, prune
    │   ├── useExpenseForm.ts           # Session-safe expense editor state (initSessionRef, split mode math)
    │   ├── useModalFocusTrap.ts        # [isOpen]-only focus trap, onCloseRef, Esc handler, focus restore
    │   ├── usePwaBackStack.ts          # window.history splitrNav / splitrModal mobile back-button stack
    │   └── useSyncLifecycle.ts         # WS lifecycle, 15s approval fallback, 4s health poll, cross-tab storage sync
    │
    ├── ui/                             # Pure Stitch design primitives (DESIGN.md tokens)
    │   ├── BrandLogo.tsx               # Tactile Splitr SVG mark
    │   ├── Icon.tsx                    # Typed Material Symbols Outlined wrapper (aria-hidden support)
    │   ├── Button.tsx                  # Primary obsidian, secondary stone, coral destructive, tap-size tokens (44px min)
    │   ├── Badge.tsx                   # Emerald/Coral/Amber/Obsidian status pills (Pending sync, Settled, Owner)
    │   ├── Card.tsx                    # Alabaster-elevated white hairline cards + Obsidian security cards
    │   ├── CurrencyText.tsx            # INR renderer in Plus Jakarta Sans, ordinary numerals
    │   ├── ConfirmAction.tsx           # Reusable 2-step inline destructive confirmation control
    │   ├── BottomSheet.tsx             # Responsive modal: <640px draggable bottom sheet, >=640px centered dialog
    │   ├── Skeleton.tsx                # Alabaster/Warm-stone loading skeleton primitives
    │   └── ToastStack.tsx              # Obsidian floating toast stack (bottom-24 mobile, bottom-6 right-6 desktop)
    │
    └── features/                       # Domain screens & flows sharing one responsive tree
        ├── shell/
        │   ├── AppShell.tsx            # <640px top bar + 5-tab dock; 640-1279px drawer+main; >=1280px 3-col grid
        │   ├── Sidebar.tsx             # 240px desktop nav / mobile slide-over drawer + profile & status card
        │   └── RightInspector.tsx      # 320px sticky inspector (Net Position, Simplified Settlements, Sync Queue, QR)
        ├── onboarding/
        │   ├── WelcomeEntryView.tsx    # Passwordless Name+Email entry + desktop ledger preview
        │   ├── DeviceVerifyView.tsx    # Obsidian 6-digit approval card + paste-link recovery + switch account
        │   └── InviteLandingView.tsx   # Shared group invite landing (Join Group / Preview View-Only / Recovery link)
        ├── dashboard/
        │   └── DashboardView.tsx       # Overall Net Position (mobile hero), Simplify toggle, Groups Grid, Recent Expenses
        ├── group/
        │   ├── GroupLedgerView.tsx     # Group header, View-Only/Join banners, search/filter pills, expandable ledger, settlements
        │   └── ExpenseRow.tsx          # Expandable ledger row with split chips + 2-step Edit/Delete (paidBy gated)
        ├── activity/
        │   └── ActivityView.tsx        # Grouped Today/Yesterday feed, All/Expenses/Settlements filter, Pending sync pills
        ├── friends/
        │   └── FriendsView.tsx         # Friend cards, cross-group net, Split Expense -> ensureDirectGroup
        ├── devices/
        │   └── DevicesVaultView.tsx    # Gated by hasTrustedAccountAccess: QR pair card, Linked Devices (n/5) + 2-step revoke
        ├── banners/
        │   ├── ApprovalBanners.tsx     # Outgoing 6-digit banner + Incoming Obsidian Approve/Deny banners
        │   └── ConflictBanner.tsx      # Offline 409 Conflict banner (Keep Mine / Force Delete / Re-create / Discard)
        └── modals/
            ├── ExpenseFormModal.tsx    # Responsive BottomSheet for New/Edit Expense (locked paid_by, 4 split modes)
            ├── SettleModal.tsx         # Responsive BottomSheet for Record Settlement (payment chips, max amount helper)
            ├── GroupShareMembersModal.tsx # Combined Share QR/Reset Link + Members (Recover/Make Owner/Kick)
            ├── CreateGroupModal.tsx    # New Group form (name, category)
            ├── AddFriendModal.tsx      # Add Friend / Add Member to Group form
            ├── RecoverMemberModal.tsx  # Owner-generated 5-min recovery link + QR display
            ├── ConflictDetailModal.tsx # Optional detailed payload diff view for 409 conflicts
            └── IdentityModals.tsx      # IdentityModal + JoinGroupModal
```

### 2a. Current Layout Differences (as built)

- `src/core/store.ts` and `src/core/apiClient.ts` are now **barrels**: the store is split into slices under `src/core/store/` (`session`, `ui`, `devices`, `queue`, `nudges`, `ledger`, `groups`, `members`, plus `pairing.ts`, `helpers.ts`, `types.ts`) and the REST client into per-domain modules under `src/core/api/` (`users`, `groups`, `members`, `expenses`, `settlements`, `devices`, `auth`, `nudges`, `templates`, `account`, `http`, `types`).
- `src/contract/` holds the generated shared wire contract (signing, money, WS events, errors, test vectors); it is synced from `../DevDynamics/contract`, never edited here.
- Additional core files: `persistMigrations.ts`, `inviteExpiry.ts`, `directLedger.ts`, `exportLedger.ts`, `securityAlerts.ts`, `swUpdate.ts`, `closeGuard.ts`, `clipboard.ts`, `logger.ts`, `env.ts`; `hooks/useAccountRecoveryQueries.ts`; extra features: `onboarding/{OnboardingCarousel,RecoveryCodeModal}`, `group/ExpenseConfirmation`, `settlements/PendingSettlements`, `banners/SecurityAlertBanner`, `modals/{DeleteAccountModal,ExpenseDetailModal,FriendDetailModal}`, `devices/{AccountPairingCard,SecurityRecoverySections}`.
- Tests live beside the code (`__tests__/`, vitest); CI runs `tsc -b`, ESLint, vitest, `vite build`, audit and a Docker build.

---

## 3. Pattern Porting Manifest (`DevDynamics-fe` → `Splitr-fe`)

### 3.1 Exact Contract Ports (Byte-for-Byte Wire & Storage Equivalence)

| Old File (`DevDynamics-fe`) | New File (`Splitr-fe`) | Invariants That Cannot Drift |
| :--- | :--- | :--- |
| `src/utils/deviceAuth.ts` | `src/core/deviceAuth.ts` | IDB `"splitr-device-auth"` v1 store `"keypairs"`; slots `"__account__"` & `<groupId>`; `ECDSA P-256` with `extractable: false`; `SHA-256` IEEE P1363 Base64 sig; canonical `${METHOD}:${apiPath}:${timestamp}:${nonce}:${sha256Hex(body)}`; `kid` = first 16 hex chars of `SHA-256("${x}:${y}")`; `prepareGroupKeyForRegistration`, `bindAccountKeyToGroup`, `syncGroupKeyToAccount`, `clearAllDeviceKeys`. |
| `src/api/client.ts` | `src/core/apiClient.ts` | `VITE_API_URL \|\| "http://localhost:3000"`; all 36 endpoint paths/methods/bodies; `DELETE` sends `""` body + `?expectedVersion=` query param; headers `x-person-id`, `x-nonce`, `x-timestamp`, `x-signature`, `x-group-secret`, `x-poll-token`; `ApiError` preserving `.status` & `.data` + `sanitizeApiMessage` regex; `unwrapPaginated`. |
| `src/utils/deviceAuthWs.ts` | `src/core/deviceAuthWs.ts` | `WS:/ws:${timestamp}:${nonce}:${sha256Hex("")}`; `auth_device` (account key or `proof.groupId`), `watch_request`; incoming `auth_ok`, `auth_error` (`device_auth_failed` vs `poll_token_invalid`), `query:invalidate`, `device_auth:pending` (+ `device_auth:ack`), `device_auth:resolved` (+ `device_auth:resolved_ack`), `device:revoked` (+ `device:revoked_ack` + 50ms deferred revoke), `group:kicked`; fixed `3000ms` reconnect, stop permanently on WS code `4001`. |
| `src/queries/queryKeys.ts` | `src/core/queryKeys.ts` | Exact tuples: `["user", uid, "groups"]`, `["group", gid, "detail" \| "expenses" \| "balances" \| "settlements" \| "settlementsHistory" \| "invite" \| "devices"]`, `["account", "devices" \| "approvals"]`. |
| `src/queries/queryClient.ts` | `src/core/queryClient.ts` | IDB `"splitr-rq-cache"` v1 (`"snapshots"` / `"cache-v1"`), legacy `"splitr-rq-cache-v1"` localStorage cleanup, `250ms` debounce, `MAX_CACHE_AGE_MS = 7 days`, `staleTime = 30s`, skip retry on `400/401/403/404/409`, `onlineManager` integration, `exact: true` invalidation helpers. |
| `src/utils/store.ts` | `src/core/store.ts` | Zustand `persist` name `"splitr-backend-v1"`, `partialize` (`currentUser`, `accountKeyTrusted`, `tokens`, `pendingQueue`, `conflicts`, `simplifyDebts`), `isTokenForUser`, `hasTrustedAccountToken`, `getActiveVerifiedToken`, `flushQueue` + `tempIdMap` ID chaining, `resolveConflict` (`overwrite`/`recreate`/`discard`), `pruneRemovedGroupTokens`, `handleDeviceRevoked` full local wipe. |
| `src/utils/ledger.ts` & `ExpenseFormModal.tsx` math | `src/core/ledger.ts` | `computeGroupBalances`, `computeSimplifiedDebts`, `computeDirectDebts`, `getUserImpactOnExpense`, `formatINR` (`en-IN`), `formatShortDate`, `buildEvenExactMap` (integer cents), `buildEvenPctMap` (integer basis points `10000`), last-positive remainder assignment for `percentage` & `shares`. |
| `src/types.ts` & `src/utils/categories.ts` | `src/core/types.ts` & `src/core/categories.ts` | Exact TypeScript interfaces (`Person`, `Group`, `Expense`, `Settlement`, `GroupTokens`, `QueuedMutation`, `SyncConflict`) and `inferCategory` regexes mapped to Material Symbols names. |

### 3.2 Cleanly Re-Architected Hooks

| Old Monolith | New Hook | Re-architecture Goal |
| :--- | :--- | :--- |
| `src/queries/useSplitrQueries.ts` | `src/hooks/useSplitrData.ts` | Preserve `combine` selectors, `useAccountKeyReady`, `POST /users/device-auth/unlock-invited` auto-unlock, `pruneRemovedGroupTokens`, non-destructive FIFO `pendingQueue` overlay, and `loadOlderExpenses` cursor pagination cleanly typed without UI coupling. |
| `src/components/ModalShell.tsx` | `src/hooks/useModalFocusTrap.ts` | Extract `[isOpen]`-only `useEffect` + `onCloseRef` focus trap (`Escape`, `Tab`/`Shift+Tab` over visible focusables, previous-focus restore) so both mobile `BottomSheet` and desktop dialogs share the exact safety guarantee. |
| `src/components/ExpenseFormModal.tsx` | `src/hooks/useExpenseForm.ts` | Isolate `initSessionRef`, `exactCustomizedRef`/`pctCustomizedRef`/`shareCustomizedRef`, `"Split evenly"` reset, locked `paidBy` invariant, and live balance impact calculation into a pure testable hook. |
| `src/App.tsx` (history block) | `src/hooks/usePwaBackStack.ts` | Isolate `splitrNav`/`splitrModal` `popstate` state machine (`historyReadyRef`, `isPoppingRef`, `skipNextPopRef`, `anyOverlayOpenRef`) cleanly away from view rendering. |
| `src/App.tsx` (sync/WS/boot effects) | `src/hooks/useSyncLifecycle.ts` | Isolate `?accountLink`/`?group`/`?secret`/`?claim`/`?link` boot parsing, WS connection + `syncingGroupIds` echo suppression, 15s approval fallback poll, 4s offline/pending `pingHealth` poll, cross-tab `storage` rehydration, and `N`/`Esc` shortcuts. |

### 3.3 Built Fresh From Stitch

All files in `src/ui/` and `src/features/` are written fresh from `splitr_design_system.md` and the 19 Stitch HTML screens, unified into **one shared responsive component tree**:
- **Mobile PWA (`< 640px`):** Single-column `max-w-[480px]`, sticky alabaster header (`Offline • N pending` pill + avatar), 5-slot bottom dock (`Dashboard` | `Activity` | raised obsidian `+` FAB | `Friends` | `Devices` or `Unlock` when untrusted), and draggable `rounded-t-2xl` `BottomSheet` overlays with `36px × 4px` grab handle.
- **Tablet Bridge (`640px – 1279px`):** `240px` collapsible drawer/sidebar + fluid main column + inline Net Position toggle tab (`Feed` | `Balances & Settle`) and centered dialogs.
- **Desktop Workspace (`≥ 1280px`):** Full 3-column grid (`240px` fixed sidebar | `1fr` center feed | `320px` sticky right inspector) matching `desktop_*` Stitch screens, plus centered dialogs (`460px` / `780px`).

---

## 4. Stitch Design vs. Backend Parity & Gap Matrix

### 4.1 Screen & Modal Mapping Matrix

| Feature / State | Old Repo (`DevDynamics-fe`) | Stitch Asset (`splitr_design_system/`) | Gap / Resolution in `Splitr-fe` |
| :--- | :--- | :--- | :--- |
| **Passwordless Entry** | `MainFeed` unauth card + `IdentityModal` | `welcome_passwordless_entry` + `desktop_*` | **Aligned.** Desktop uses 12-col hero + right card; mobile uses stacked entry card. Wire `Continue` to `loginUser(name, email)` and `Link existing device` / `Pair this browser` to recovery/device-link sheet. |
| **Device Verification (Half-Login)** | `App.tsx` outgoing banner + unverified Dashboard card | `device_verification` + `desktop_*` | **Aligned + Enhanced.** Render Obsidian 6-digit code card (`482 915` formatted), live WS/poll indicator, `Resend`, `Switch account`, and inline recovery link paste form (`unlockWithLinkUrl`). Add explicit **`expired`**, **`denied`**, **`offline`**, and **`no_device`** states using `amber-tint`/`coral-tint` tokens. |
| **Shared Group Invite Landing** | `JoinGroupModal` + View-Only Group Ledger | `shared_group_invite_landing` + `desktop_*` | **Aligned.** Pre-fill `currentUser` if signed in; wire `Join Group` -> `joinGroupViaInvite`, `Preview View-Only` -> dismiss into restricted Group Ledger with sticky `"Join Group"` banner. |
| **Dashboard / Groups Hub** | `MainFeed` (`activeNav === "dashboard"`) | `dashboard_groups_hub` + `desktop_*` | **Aligned.** Mobile renders Net Position hero at top; desktop renders it in Right Inspector. Add empty state (`"No groups on your account yet"`) and unverified-device paste-link card when `groups.length > 0 && !verifiedGroupId`. |
| **Activity Feed** | `MainFeed` (`activeNav === "activity"`) | `activity_feed` + `desktop_*` | **Aligned.** Group by date (`Today`, `Yesterday`, formatted dates), support `All` / `Expenses` / `Settlements` filter pills, render `"Pending sync"` amber pills for `offline_*` IDs, and show Desktop Right Inspector `Offline Sync Queue` card when offline/queued. |
| **Friends** | `MainFeed` (`activeNav === "friends"`) | `friends` + `desktop_*` | **Aligned + Gap Fill.** Keep friend cards + `Split` (`ensureDirectGroup` -> open `ExpenseFormModal`). Add empty state and interactive selection in Desktop Right Inspector showing 1-on-1 cross-group breakdown for the selected friend. |
| **Group Ledger (Desktop & Mobile)** | `MainFeed` (`activeNav === "group"`) | `desktop_group_ledger_pune_flatmates` (**Mobile missing!**) | **Gap Fill (Mobile).** Build responsive Mobile Group Ledger using Stitch `desktop_group_ledger` patterns: compact header (`Back`, title, `Share`/`Members`/`+ Member` icon chips), search & category/payer filter pills, expandable expense cards (`Edit`/`Delete` only if `paidBy === currentUserId` + write access), `"Load older expenses"` pagination button, and `"Recorded Settlements"` list with 2-step `Void`. Include `"Balances & Settle"` segment below `1280px`. |
| **Add / Edit Expense** | `ExpenseFormModal.tsx` | **Missing from Stitch** | **Gap Fill (from `DESIGN.md`).** Responsive `BottomSheet` (`max-w-[520px]` desktop): `mono-xl` `₹` amount input, description, Group `<select>` (disabled on edit / view-only groups disabled), read-only `Paid by: You` lock pill, 4 split tabs (`Equal`, `Exact`, `Percent`, `Shares`) + `"Split evenly"` pill, live validation pill (`emerald-tint` / `coral-tint`), and net impact footer. |
| **Record Settlement** | `SettleConfirmModal` | `record_settlement` + `desktop_*` | **Fix & Align.** Convert `<a>` CTA to `<button type="submit">` inside `<form>`, validate `amount > 0` (warn/clamp if > max net), bind dynamic `From → To` + group pill + quick payment note chips (`Settled via GPay`, `UPI`, `Cash`). |
| **Share & Group Members** | `ShareGroupModal` + `GroupMembersModal` | `group_share_members` + `desktop_*` | **Fix & Align.** Mobile switches cleanly between `Share Link` and `Members` tabs (`role="tab"`/`aria-selected` actually hides inactive tab); Desktop uses `max-w-[780px]` 5/7 split. Gate `Reset Link`, `Recover`, `Make Owner`, `Kick` by permissions + 2-step confirms; disable `Kick` when `Math.abs(net) >= 0.01`. |
| **Linked Devices Vault** | `AccountDeviceLinkModal` + `App.tsx` banners | `linked_devices_vault` + `desktop_*` | **Gated & Aligned.** Accessible ONLY when `hasTrustedAccountToken(...)` is true. Real `QRCodeSVG` + live `5:00` (`m:ss`) countdown + expired `"Generate new"` state + `(n/5)` device list + 2-step `Revoke` (`Confirm`/`Cancel`). |
| **Create Group / Add Friend / Add Member** | `GroupFormModal`, `FriendFormModal` | **Missing from Stitch** | **Gap Fill (from `DESIGN.md`).** Lightweight `BottomSheet` forms with warm-stone inputs, category selector chips (`Trip`, `Home`, `Food`, `Other`), inline validation messages, and 48px primary obsidian buttons. |
| **Recover Member Link Modal** | `generateMemberRecoveryUrl` (auto-copy toast) | **Missing from Stitch** | **Gap Fill (from `DESIGN.md`).** Show generated 5-min `recover` URL + `QRCodeSVG` + `Copy` button inside a clean Obsidian/White `BottomSheet` (in addition to clipboard copy). |
| **Global Approval & 409 Conflict Banners** | `App.tsx` top banners | Only rendered inside `linked_devices_vault` in Stitch | **Gap Fill.** Elevate Incoming 6-digit Approval banners (`Obsidian`) and `409` Conflict banners (`Amber`) to a persistent global banner slot above `<main>` across ALL workspace views, plus an optional **Conflict Detail Sheet** comparing local vs. server payloads. |
| **Inline Name Edit, Toasts, Skeletons** | `Sidebar` pencil edit, `ToastStack`, 4-row skeleton | Partial (toast only on desktop ledger; edit icon only on ledger sidebar) | **Gap Fill.** Unify Sidebar profile card across all desktop views (`Rename` pencil + `Switch account` + `Link Another Device`), render `ToastStack` globally (`success`/`info`/`error`), and add `animate-pulse` warm-stone skeletons & empty states on every view. |

### 4.2 Stitch Design Violations & Backend Constraint Adjustments

1. **Email Input vs. "Zero Passwords" Copy:**
   - *Observation:* Stitch includes required `email` fields on `welcome_passwordless_entry` and `shared_group_invite_landing` while claiming zero passwords.
   - *Backend Reality:* `POST /users`, `POST /groups/:id/join`, and `POST /users/device-auth/request` genuinely require `name` + `email` as the passwordless account lookup key (zero password, zero email OTP).
   - *Adjustment:* Keep `name` + `email` inputs, clarify helper copy as `"No password needed — your email links your groups, and this device holds your private key."`
2. **Contradictory & Impossible Balance Figures in Stitch Mockups:**
   - *Observation:* `desktop_group_ledger_pune_flatmates` displays `You → Rohan ₹850.00` while `group_share_members` shows Rohan at `-₹850` (a debtor, so Rohan owes the group, not vice versa) and Aarav at `Settled` (`₹0`) despite a `Aarav → You ₹1,700` transfer card.
   - *Adjustment:* All balances, net bars, and settlement edges in `Splitr-fe` will be computed strictly from `computeGroupBalances`, `computeSimplifiedDebts`, and `computeDirectDebts` in `src/core/ledger.ts`, guaranteeing mathematical consistency across Dashboard, Group Ledger, Members, and Settle modal.
3. **Devices Tab & Untrusted Browser Isolation:**
   - *Observation:* Mobile Stitch routes the 5th bottom-dock tab (`Devices`) to `device_verification`, and `linked_devices_vault` assumes `Vault active` unconditionally.
   - *Adjustment:*
     - When `hasTrustedAccountAccess === true`: 5th dock tab / sidebar button opens **Linked Devices Vault** (`DevicesVaultView` on mobile, vault view or modal on desktop).
     - When `hasTrustedAccountAccess === false` (untrusted group-only browser / half-login): **hide** `"Linked Devices"`, `"Link Another Device"`, and incoming approval queries/banners completely (so **zero `403` polls** occur). On mobile dock, replace `Devices` with `Verify` / `Unlock` (leading to `DeviceVerifyView`) or omit vault management entirely.
4. **`paid_by` & Owner Action Gating:**
   - *Observation:* Stitch `group_share_members` renders `Reset Link`, `Recover`, and `Kick` without ownership checks.
   - *Adjustment:* Render `paid_by` as a locked `"You"` badge on Expense Create/Edit; show `Edit`/`Delete` only when `expense.paidBy === currentUserId && hasWriteAccess`; show `Reset Link` only with write access; show `Recover` / `Make Owner` / `Kick` only when `isOwner && !target.isOwner && !target.isSelf`, keeping `Kick` disabled (`opacity-50`, tooltip `"Settle balance before removing"`) whenever `Math.abs(member.net) >= 0.01`.
5. **Global vs. Per-Group `Simplify Debts` Toggle:**
   - *Observation:* Stitch labels Dashboard `"Simplify"` and Group Ledger `"Simplify: On"`.
   - *Adjustment:* Both bind to the single persisted `simplifyDebts` boolean in Zustand (`toggleSimplifyDebts`) so toggling in either place stays synchronized.
6. **Desktop Sidebar Consistency:**
   - *Observation:* Stitch omits `+ New Expense`, `Groups`, or `Switch account` on `desktop_friends` / `desktop_linked_devices_vault`.
   - *Adjustment:* Use one persistent `Sidebar` component across all authenticated desktop workspace screens (`+ New Expense [N]`, `Dashboard`/`Activity`/`Friends`, full `Groups` list with live net pills, and Profile/Sync footer).

---

## 5. Phased Greenfield Implementation Roadmap

> **Note:** Every phase below builds strictly inside the new `Splitr-fe/` directory; `DevDynamics-fe/` remains untouched.

### [x] Phase 0: Repository Scaffold & `@theme` Design Tokens
- **Create:** `package.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, `index.html`, `src/index.css`, `public/{splitr.svg,pwa-192x192.png,pwa-512x512.png}` (copy icons from `DevDynamics-fe/public/`), `.env.example` (`VITE_API_URL=http://localhost:3000`).
- **Consult:** `splitr_design_system/splitr_design_system.md`, `DevDynamics-fe/{package.json,vite.config.ts,index.html}`.
- **Verify:** `npm install` + `npm run build` succeeds with zero TypeScript errors; CSS `@theme` tokens (`bg-alabaster`, `bg-obsidian`, `font-mono`, `tabular-mono`) compile cleanly via `@tailwindcss/vite`.

### [x] Phase 1: Core Protocol, Cryptography, State & Query Cache
- **Create:** `src/core/{types.ts,storageConstants.ts,deviceAuth.ts,apiClient.ts,deviceAuthWs.ts,queryKeys.ts,queryClient.ts,ledger.ts,categories.ts,store.ts}`.
- **Consult:** `DevDynamics-fe/src/{types.ts,api/client.ts,utils/deviceAuth.ts,utils/deviceAuthWs.ts,utils/ledger.ts,utils/categories.ts,utils/store.ts,queries/queryKeys.ts,queries/queryClient.ts}`.
- **Verify:**
  - `tsc -b` passes with zero errors under `strict: true`.
  - Unit verification script / tests for `ledger.ts` (`buildEvenExactMap`, `buildEvenPctMap`, `computeGroupBalances`, `computeSimplifiedDebts`, `computeDirectDebts`) and `deviceAuth.ts` canonical string + `sha256Hex` + `kid` calculation.

### [x] Phase 2: Headless Hooks & Lifecycle Orchestration
- **Create:** `src/hooks/{useSplitrData.ts,useExpenseForm.ts,useModalFocusTrap.ts,usePwaBackStack.ts,useSyncLifecycle.ts}`.
- **Consult:** `DevDynamics-fe/src/queries/useSplitrQueries.ts`, `DevDynamics-fe/src/components/{ModalShell.tsx,ExpenseFormModal.tsx}`, `DevDynamics-fe/src/App.tsx`.
- **Verify:**
  - `tsc -b` passes.
  - Verify `useSplitrData` applies FIFO offline overlay non-destructively, chains `tempIdMap` on flush, suppresses WS echoes for `syncingGroupIds`, auto-unlocks invited groups, and hides account queries when `trustedForAccount === false`.

### [x] Phase 3: Stitch UI Primitives & Responsive App Shell
- **Create:** `src/ui/{BrandLogo.tsx,Icon.tsx,Button.tsx,Badge.tsx,Card.tsx,CurrencyText.tsx,ConfirmAction.tsx,BottomSheet.tsx,Skeleton.tsx,ToastStack.tsx}` and `src/features/shell/{AppShell.tsx,Sidebar.tsx,RightInspector.tsx}`.
- **Consult:** `splitr_design_system/splitr_design_system.md` + `desktop_dashboard_groups_hub/code.html` + `dashboard_groups_hub/code.html` + `record_settlement/code.html`.
- **Verify:**
  - Responsive layout renders 5-slot mobile dock + `BottomSheet` at `390px`, drawer bridge at `768px`, and 3-column (`240px_1fr_320px`) workspace + centered dialogs at `1280px`.
  - `BottomSheet` focus trap preserves focus during simulated re-renders (`[isOpen]`-only effect).

### [x] Phase 4: Core Feature Views
- **Create:**
  - `src/features/onboarding/{WelcomeEntryView.tsx,DeviceVerifyView.tsx,InviteLandingView.tsx}`
  - `src/features/dashboard/DashboardView.tsx`
  - `src/features/group/{GroupLedgerView.tsx,ExpenseRow.tsx}`
  - `src/features/activity/ActivityView.tsx`
  - `src/features/friends/FriendsView.tsx`
  - `src/features/devices/DevicesVaultView.tsx`
- **Consult:** All 19 HTML screens in `splitr_design_system/` + `DevDynamics-fe/src/components/{MainFeed.tsx,RightPanel.tsx,Sidebar.tsx}`.
- **Verify:**
  - All empty, loading skeleton, view-only, unverified-device, and pending-sync states render cleanly with `DESIGN.md` tokens.
  - Permission gates verified: `paid_by` locked, Edit/Delete gated to payer, `Linked Devices` hidden when untrusted.

### [x] Phase 5: Modals, Bottom Sheets & Real-Time Banners
- **Create:**
  - `src/features/banners/{ApprovalBanners.tsx,ConflictBanner.tsx}`
  - `src/features/modals/{ExpenseFormModal.tsx,SettleModal.tsx,GroupShareMembersModal.tsx,CreateGroupModal.tsx,AddFriendModal.tsx,RecoverMemberModal.tsx,ConflictDetailModal.tsx,IdentityModals.tsx}`
  - `src/App.tsx`, `src/main.tsx`
- **Consult:** `DevDynamics-fe/src/{App.tsx,main.tsx,components/ExpenseFormModal.tsx,components/QuickModals.tsx}` + `splitr_design_system/{group_share_members,record_settlement,linked_devices_vault,desktop_*}/code.html`.
- **Verify:**
  - 2-step confirmations work for Delete Expense, Void Settlement, Reset Link, Kick Member (blocked when net ≠ 0), Make Owner, and Revoke Device.
  - Conflict actions (`Keep Mine` / `Force Delete` / `Retry` / `Re-create as New` / `Discard`) route to `resolveConflict`.

### [x] Phase 6: PWA OTA Updates, Live Backend Parity & Full QA
- **Configure & Verify (done; shipped with `registerType: "prompt"` so updates never interrupt unsaved forms):** `VitePWA` (`navigateFallbackDenylist: [/^\/api/]`, Google Fonts `CacheFirst`), `registerSW({ immediate: true })` + 30-min/visibility update check, production `npm run build` + `npm run lint` + `vite preview` tested live against `DevDynamics`.

---

## 6. Zero-Breakage Cutover & Verification Checklist

### 6.1 Same-Origin Storage Continuity & CORS Setup
- **Seamless Same-Origin Identity Preservation:** Because `Splitr-fe` preserves the exact storage identifiers:
  - IndexedDB `"splitr-device-auth"` (v1, `"keypairs"`, slots `"__account__"` and `<groupId>`)
  - IndexedDB `"splitr-rq-cache"` (v1, `"snapshots"`, key `"cache-v1"`) + `"splitr-rq-cache-v1"` legacy cleanup
  - `localStorage` `"splitr-backend-v1"` (Zustand persisted `currentUser`, `accountKeyTrusted`, `tokens`, `pendingQueue`, `conflicts`, `simplifyDebts`)
  deploying `Splitr-fe` onto the same domain preserves every user's non-extractable ECDSA P-256 keypair, queued offline mutations, and cached groups with **zero re-login required**.
- **Backend `CORS_ORIGINS` Reminder:** `DevDynamics` reads `CORS_ORIGINS` (`src/utils/env.ts`, shared by HTTP and the `/ws` origin check). When running `Splitr-fe` from a new port (e.g., `http://localhost:5174`, `vite preview` on `4173`, or a new production domain), add that origin to `CORS_ORIGINS` in `DevDynamics/.env` (comma-separated, no trailing slash; in production `CORS_ORIGINS`, `WEBAUTHN_RP_ID` and `WEBAUTHN_ORIGINS` are mandatory) so both REST and `/ws` `verifyClient` accept requests. Also set `VITE_API_URL` in `Splitr-fe/.env`.

### 6.2 End-to-End Verification Matrix

| # | Scenario | Steps & Expected Result | Pass Criteria |
| :--- | :--- | :--- | :--- |
| **1** | **Passwordless Signup & Key Continuity** | Open fresh browser -> enter Name + Email (`WelcomeEntryView`) -> verify `POST /users` sends ECDSA P-256 `publicKeyJwk` -> create group (`CreateGroupModal`) -> reload page. | Non-extractable keypair stored in `"splitr-device-auth"` (`__account__` + `<groupId>`); zero password UI; identity survives reload. |
| **2** | **6-Digit Cross-Device Approval** | Sign in with existing email on Browser B -> Browser B shows 6-digit code (`DeviceVerifyView`) & opens `/ws` `watch_request` -> Browser A shows Obsidian incoming approval banner -> click `Approve`. | Browser A sends `POST /users/device-auth/:id/respond`; Browser B receives `device_auth:resolved` via WS (+ sends `device_auth:resolved_ack`), stores group secrets, binds account key to each group, and unlocks Dashboard automatically. |
| **3** | **Offline Queue + `tempIdMap` Chaining** | Go offline -> create Expense A (`offline_exp_...`) -> edit Expense A -> record Settlement -> verify `"Pending sync"` badges & non-destructive overlay -> go online (or wait for 4s `pingHealth`). | `flushQueue()` runs FIFO: `ADD_EXPENSE` returns server `_id` mapped in `tempIdMap`, `UPDATE_EXPENSE` targets real `_id`, `RECORD_SETTLEMENT` succeeds; `syncingGroupIds` suppresses duplicate WS echoes; `"Pending sync"` clears cleanly. |
| **4** | **`409` Conflict Resolution** | Edit Expense X offline while Device A edits (or deletes) Expense X on server -> reconnect Device B -> trigger `409` (`version_mismatch` or `deleted`). | Item moves to `conflicts[]` & Amber banner renders: `Keep Mine` (`overwrite` with `currentVersion`), `Re-create as New` (`recreate`), and `Discard` all resolve cleanly and refresh group queries. |
| **5** | **Untrusted Group-Only Device Isolation** | Open recovery link (`?group=...&link=...`) or join a single group without account-wide approval (`trustedForAccount === false`). | Account-wide `Linked Devices` UI and incoming approval banners stay completely hidden; Network tab shows **zero** `GET /users/device-auth/pending` or `/devices` `403` requests; group expenses work normally; `useSplitrData` populates from `localVerifiedGroupIds`. |
| **6** | **Live WS Revocation Wipe** | From trusted Device A -> open `Linked Devices Vault` -> 2-step `Revoke` Device B. | Device B receives `device:revoked` over `/ws` (or `403` on poll), replies `device:revoked_ack`, clears `splitr-device-auth`, `splitr-rq-cache`, and `splitr-backend-v1`, shows revocation toast, and returns to `WelcomeEntryView`. |
| **7** | **Mobile PWA Back-Button & Focus Safety** | On `390px` viewport: navigate `Dashboard -> Group -> Open Add Expense BottomSheet` -> press browser/Android Back button twice; also trigger WS invalidation while typing in `ExpenseFormModal`. | First Back closes `BottomSheet` (`splitrModal`), second Back returns to `Dashboard` (`splitrNav`), without exiting PWA; typing input never loses focus or resets mid-session; `Kick` stays disabled on unsettled members; 2-step confirms required for Delete/Void/Reset/Kick/Revoke. |
