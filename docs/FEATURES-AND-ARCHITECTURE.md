# Splitr — Product Features, Architecture & Security Specification

This document explains **why each feature in Splitr was created**, **what it is supposed to do**, and **how it works end-to-end** across the PWA frontend (`Splitr`) and Node/Express + MongoDB + WebSocket backend (`splitr-be`).

---

## Table of Contents

1. [System Overview & Key Trust Model](#1-system-overview--key-trust-model)
2. [Device Pairing & Trusted Vault (`AccountPairingCard`)](#2-device-pairing--trusted-vault-accountpairingcard)
3. [Passwordless Onboarding, Verification & Recovery](#3-passwordless-onboarding-verification--recovery)
4. [Cryptographic Auth, WebSockets, Privacy & Infrastructure (Wave A)](#4-cryptographic-auth-websockets-privacy--infrastructure-wave-a)
5. [Zero-Loss Offline Sync, PWA Updates & Integer Paise Math (Wave B)](#5-zero-loss-offline-sync-pwa-updates--integer-paise-math-wave-b)
6. [Multi-Payer Ledger, Disputes, Group Lifecycle, UPI & Exports (Wave C)](#6-multi-payer-ledger-disputes-group-lifecycle-upi--exports-wave-c)
7. [Engagement, Recurring Bills, Trip Kitty & GDPR Privacy (Wave D)](#7-engagement-recurring-bills-trip-kitty--gdpr-privacy-wave-d)
8. [Confirmations, Expiring Links & Group Evolution](#8-confirmations-expiring-links--group-evolution)
9. [Source Layout, Shared Contract & Operations](#9-source-layout-shared-contract--operations)

---

## 1. System Overview & Key Trust Model

### Why It Was Created
Shared-expense apps usually force heavy password signups before a group can split a single dinner bill, or else rely on fragile bearer tokens stored in `localStorage`. Splitr bridges both worlds: guests can join or preview a group via a shared link with near-zero friction, while signed-in members gain hardware-backed cryptographic identities (**non-extractable ECDSA P-256 keys** in IndexedDB) capable of multi-device pairing, offline mutations, real-time sync, and GDPR account controls.

### Access Tiers at a Glance

| Access Tier | How Acquired | Storage Location | Scope & Permissions |
| --- | --- | --- | --- |
| **Guest Preview** | Visiting a group invite link (`?group=...&secret=...`) before claiming/signing in | `sessionStorage` (`splitr:guest-secrets:v1`, tab-scoped only; never persisted in `localStorage`) | Read-only view of that single group |
| **Group-Scoped Device (`trustedForAccount: false`)** | Claiming an unauthenticated group claim link (`POST /groups/:groupId/claim`), joining a 2nd+ group from an untrusted device, or owner member recovery (`POST /groups/:groupId/members/:personId/recover`) | IndexedDB key slot for that `groupId`; `Balance.publicKeys[]` on server | Read/write expenses & settlements in **that group only**; blocked (`403`) from `/users/me/*`, `POST /groups`, passkeys, backup codes, export, and account deletion |
| **Trusted Account Device (`trustedForAccount: true`)** | Creating a new account, first group join with no prior keys, **Account Pairing QR/Link** (`AccountPairingCard`), **6-digit OTP approval**, **WebAuthn Passkey**, **Backup Recovery Code**, or **Recovery email** (a code sent to it) | IndexedDB `ACCOUNT_KEY_SLOT` (`"__account__"`); `Person.publicKeys[]` + all `Balance.publicKeys[]` on server | Full account-wide access: create groups, approve new devices, view cross-group `/users/me/groups`, push opt-in, nudges inbox, GDPR export/delete |

```mermaid
flowchart TD
    Guest["Guest with Invite Link"] -->|"Open link (groupSecret in sessionStorage)"| ReadOnly["Read-Only Group Preview"]
    Guest -->|"Claim Member Token"| GroupKey["Group-Scoped ECDSA Key (trustedForAccount: false)"]
    NewBrowser["New Browser / Lost Device"] -->|"6-Digit OTP Approval"| TrustedKey["Trusted Account ECDSA Key (trustedForAccount: true)"]
    NewBrowser -->|"AccountPairingCard 5-min QR/Link"| TrustedKey
    NewBrowser -->|"WebAuthn Discoverable Passkey"| TrustedKey
    NewBrowser -->|"One-Time Backup Recovery Code"| TrustedKey
    NewBrowser -->|"Emailed code, plus one more step if the account has one set up"| TrustedKey
    GroupKey -->|"Allowed"| GroupLedger["Group Expenses, Settlements, Templates, Nudges"]
    GroupKey -->|"Blocked 403"| AccountAPIs["Create Group, Account Devices, Passkeys, Backup Codes, GDPR Export/Delete"]
    TrustedKey -->|"Allowed"| GroupLedger
    TrustedKey -->|"Allowed"| AccountAPIs
```

---

## 2. Device Pairing & Trusted Vault (`AccountPairingCard`)

**Primary files:**
- Frontend: [`src/features/devices/AccountPairingCard.tsx`](../src/features/devices/AccountPairingCard.tsx), [`src/pages/devices/DevicesVaultView.tsx`](../src/pages/devices/DevicesVaultView.tsx), [`src/app/shell/RightInspector.tsx`](../src/app/shell/RightInspector.tsx), [`src/store/pairing.ts`](../src/store/pairing.ts), [`src/store/devicesSlice.ts`](../src/store/devicesSlice.ts)
- Backend: `splitr-be/src/services/deviceAuth/accountLinks.ts`, `splitr-be/src/services/deviceAuth/devices.ts`, `splitr-be/src/services/deviceAuth/shared.ts`

### Why It Was Created
Because browser WebCrypto ECDSA private keys are marked `extractable: false`, users cannot export a private key file when moving to a phone or second laptop. Before `AccountPairingCard` was introduced and extracted into its own dedicated component:
1. Switching tabs inside the app unnecessarily regenerated fresh pairing links on every navigation.
2. There was no clear 5-minute validity contract visible to the user, and mobile vs desktop layouts duplicated or cluttered pairing controls alongside the device list.
3. Device removal rows pushed Remove actions onto overflowing lines on narrow mobile viewports, and explanatory copy bloated the card height.

### What It Is Supposed To Do
`AccountPairingCard` gives an already-signed-in **trusted device** a frictionless way to authorize a second browser/phone via a scannable **QR code** or **one-time pairing URL** (`/?accountLink=<token>`) without transferring private keys:
- A pairing link stays valid for **5 minutes (`300s`)**, displays a live countdown, and **does not regenerate** merely because the user switches views within the app.
- Once the 5-minute window expires, it **automatically refreshes** to a fresh token; clicking the manual refresh icon forces an immediate rotation on demand.
- Scanning or opening the link on another device mints a fresh non-extractable ECDSA P-256 keypair *on that target device* and registers its public key via `POST /users/device-auth/account-link/complete`.

### How It Works & Guardrails

1. **Dual-Slot Responsive Placement (Trusted Devices Only)**
   - **Mobile:** Rendered inline at the top of [`DevicesVaultView.tsx`](../src/pages/devices/DevicesVaultView.tsx) (`md:hidden`).
   - **Desktop:** Rendered cleanly in the Obsidian side rail inside [`RightInspector.tsx`](../src/app/shell/RightInspector.tsx) when `activeNav === "devices"`.
   - **Strict Trust Gate:** Both surfaces and store actions require `hasTrustedAccountAccess` (`hasTrustedAccountToken`). Group-scoped (`trustedForAccount: false`) devices cannot mint account-wide pairing links.

2. **5-Minute Cache, Auto-Refresh & Stale-Response Protection**
   - `PAIRING_LINK_TTL_MS = 5 * 60 * 1000` (`300s`) is enforced on both backend (`DeviceAuthRequest` with `kind: "account_link"`, storing `sha256Hex(token)`) and frontend `accountPairingCache` (`{ userId, url, expiresAt }`).
   - `fetchAccountPairingLink(forceRefresh)` in the store (`store/devicesSlice.ts`, cache helpers in `store/pairing.ts`) returns the cached URL if the logged-in `userId` matches and more than `1000ms` remains before `expiresAt`, preventing spurious regenerations during navigation.
   - Concurrent requests for the same user are deduplicated via `pairing.inFlight`; `clearPairingInFlight()` increments `pairing.seq` on account switch, logout, or revocation so late responses cannot poison cache state.
   - Inside `AccountPairingCard`, a `1000ms` `setInterval` ticks `secondsLeft`. When `expiresAt <= Date.now()`, it stops the interval and silently triggers `loadAccountLink(true, false)`. A monotonic `requestIdRef` and `mountedRef` guard against StrictMode / unmount races.
   - External vault refreshes pass an incrementing `refreshTrigger` (`pairingRefreshKey`) so refreshing Devices & Security also rotates the pairing QR cleanly.

3. **Token Consumption & Atomic Authorization**
   - `completeAccountLink` parses and validates `publicKeyJwk` *before* atomically flipping the `DeviceAuthRequest` from `status: "pending"` to `"completed"` (`findOneAndUpdate` on `tokenHash`, preventing double-use races).
   - Inside `runInTransaction`, `authorizeKeyAcrossAllGroups` adds the new device key to `Person.publicKeys[]`, authorizes it (`trustedForAccount: true`) across every `Balance` in every group the user belongs to, returns the user's `groupSecret`s to hydrate the new device session, and cancels open pending OTP approval requests (`clearPendingApprovalsForPerson`).

4. **Trusted Device Vault & Revocation (`DevicesVaultView.tsx`)**
   - Enforces `MAX_DEVICES = 5` registered keys per person (`device.length/5` badge); on a full account the user picks the device to remove (`RemoveDeviceSheet`, least recently used preselected). When a trusted device approves a new one, the list shows only on the trusted device. On every other route (emailed code, passkey, backup code, account link, device link, recovery email) the new device shows it after its proof is accepted: `withDeviceChoice` (`devicesSlice.ts`) sends `canChooseDevice: true`, opens the picker on `409 DEVICE_LIMIT_REACHED` and repeats the request with `removeKid`. Cancelling sends nothing and uses up no code or link. The removed device gets a `revocation` notice and WebSocket `device:revoked`.
   - Each device row keeps label + metadata (`Current device`, added date) inline with a single-tap 2-step `ConfirmAction` revoke button (`DELETE /users/device-auth/devices/:kid`).
   - Revoking an account device in a transaction removes that `kid` from `Person.publicKeys[]`, strips it from *all* `Balance.publicKeys[]`, **prunes matching `pushSubscriptions` (`{ $pull: { pushSubscriptions: { kid } } }`)**, records a `device:revoked` notice, and disconnects live WebSockets for that device.

---

## 3. Passwordless Onboarding, Verification & Recovery

**Primary files:**
- Frontend: [`src/features/auth/OnboardingCarousel.tsx`](../src/features/auth/OnboardingCarousel.tsx), [`src/features/auth/WelcomeEntryView.tsx`](../src/features/auth/WelcomeEntryView.tsx), [`src/features/auth/DeviceVerifyView.tsx`](../src/features/auth/DeviceVerifyView.tsx), [`src/features/auth/PasskeyPrompt.tsx`](../src/features/auth/PasskeyPrompt.tsx), [`src/pages/devices/SecurityRecoverySections.tsx`](../src/pages/devices/SecurityRecoverySections.tsx), [`src/features/groups/RecoverMemberModal.tsx`](../src/features/groups/RecoverMemberModal.tsx), [`src/lib/accountRecovery.ts`](../src/lib/accountRecovery.ts)
- Backend: `splitr-be/src/services/deviceAuth/approvals.ts`, `splitr-be/src/services/passkey/{registration,authentication,config}.ts`, `splitr-be/src/services/recoveryCodes.ts`, `splitr-be/src/services/user.ts`

### 3.1 Onboarding Carousel & Welcome Entry
- **Why It Was Created:** New users opening the PWA lacked context on how passwordless cryptographic splitting, settlement simplification, and offline drafts work, and earlier layouts overflowed `100dvh` or shifted layout vertically when recovery controls opened.
- **What It Does:**
  - `OnboardingCarousel` presents 3 interactive slides (`ledger` with interactive `Equal`/`By shares` preview, `simplify` Obsidian debt simplification specimen, and `offline` vault highlights for Passkeys / Backup Codes / 5-min QR) fitting cleanly within viewport bounds (`clamp(...)`), auto-advancing every `4200ms`, supporting touch swipe (`±45px` / `±300` velocity) and keyboard arrows, and transitioning cleanly into `WelcomeEntryView` (`Get started` / `Skip`).
  - `WelcomeEntryView` offers **Create account** and **Sign in**. **Sign in** starts with "Sign in with passkey"; "Try another way" asks for the email and opens the steps below. Browsers without passkeys (some in-app browsers) start with the email. "Paste a sign-in link" is on the email form.
- **Signing in, one step per screen (`DeviceVerifyView`):** approve on another device ("I don't have my devices" goes on), emailed code, backup code, recovery email, contact support. The order is the same for everyone and the text never says what the account has; a step asks the server for something only when it is reached. After a right emailed code the server either signs the device in or answers `oneMoreStep`; then only what the account really has is offered. `ClaimInviteSheet` follows the same rule. The rule itself is in the backend's `docs/EMAIL_VERIFICATION.md` (1, 3.0, 3.10).
- **After signing in without a device or passkey**, `OldDeviceSheet` asks "Still have your old device?" and can remove it.
- **Contact support** shows `VITE_SUPPORT_EMAIL`; without it the step only says that we can't confirm the account.

### 3.2 OTP Device Verification & Anti-Enumeration
- **Why It Was Created:** If an existing user enters their email on a brand-new device, unauthenticated `POST /users` must *never* silently overwrite their keys or leak whether that email is registered or how many devices exist.
- **What It Does:**
  - `createPerson` (`POST /users`) only attaches a device key on an existing email if that `Person` record has zero prior keys, passkeys, recovery codes, balances, groups, or auth requests; otherwise it sets `keyRegistered: false` and keeps stored identity intact.
  - The frontend immediately triggers `POST /users/device-auth/request` and transitions to `DeviceVerifyView` (unauthenticated bypass options like `"Create New Group"` are intentionally excluded here).
  - **6-Digit OTP Approval:** Generates a 5-minute 6-digit confirmation code (`100000–999999`), capped at `MAX_PENDING_APPROVALS = 5`, `OTP_RESEND_COOLDOWN_MS = 30s`, and `MAX_OTP_REQUESTS_PER_EMAIL = 10` per `15 min` window. Existing trusted devices receive WS `device_auth:pending`; to **approve**, the user must type the 6-digit code shown on the new device (approving without it is rejected), or deny, atomically (`POST /users/device-auth/:requestId/respond`).
  - **Anti-Enumeration:** Unknown emails or zero-device accounts return indistinguishable synthetic approval payloads cached in a bounded TTL map (`MAX_SYNTHETIC_APPROVALS = 10_000`). Both REST polling (`GET /users/device-auth/:requestId/status`) and WS (`watch_request`) validate `x-poll-token` via constant-time `safeStringEqual(sha256Hex(token), pollTokenHash)`.

### 3.3 WebAuthn Passkeys
- **Why It Was Created:** Relying only on device-to-device QR/OTP fails if a user loses or resets *all* existing devices at once.
- **What It Does:**
  - Trusted devices can register up to `MAX_PASSKEYS = 10` WebAuthn passkeys (`POST /users/passkeys/register/options` & `/verify`), using `residentKey: 'required'` and `userVerification: 'required'`.
  - Passkey sign-in (`POST /users/passkeys/login/options` & `/verify`) always sets `allowCredentials: []` (preventing credential/account enumeration) and validates `publicKeyJwk` *before* atomically consuming the single-use 5-minute `WebAuthnChallenge`, minting a trusted `ACCOUNT_KEY_SLOT` key via `completeTrustedDeviceRecovery`.
  - `ensureIsolatedAccountKeySlot` (`accountRecovery.ts`) keeps `ACCOUNT_KEY_SLOT` stable if the same user re-authenticates, or calls `switchAccountCleanly()` when signing into a different account.

### 3.4 Backup Recovery Codes & Member-Only Recovery
- **Why It Was Created:** Passkey sync isn't always enabled across platforms (e.g., cross-OS migrations or strict privacy browsers).
- **What It Does:**
  - Trusted devices can generate a fresh set of `RECOVERY_CODE_COUNT = 8` single-use 12-character Crockford Base32 codes (`XXXX-XXXX-XXXX`, stored only as HMAC-SHA256 hashes keyed by the server-side `RECOVERY_CODE_PEPPER`, with `select: false`).
  - Plaintext codes are shown **once** in `SecurityRecoverySections` via an animated `BottomSheet` with Copy All and Download `.txt` (`splitr-recovery-codes.txt`).
  - Recovering via `POST /users/recovery-codes/recover` (`recoveryAttemptLimiter`: 10/15m IP + 8/15m email) verifies `publicKeyJwk` *before* burning one unused `codeHash` (with transactional rollback if recovery fails).
  - **Ways back (`useWaysBack`):** a synced passkey, unused backup codes and a recovery email count; a passkey that stays on one device does not. With none, `PasskeyPrompt` asks to add a passkey after signing up or joining, and then once a week ("Not now"). If the new passkey is not synced it suggests a recovery email. `RecoveryNudge` on the dashboard covers the rest, also with a one-week "Not now": browsers without passkeys, a passkey only on this device, and exactly one way back (add a second).
  - Another passkey, or replacing the backup codes, needs an existing passkey or an emailed code (`ConfirmNewWayInSheet`, opened when the server answers `ACCOUNT_CHANGE_NEEDS_CODE`). The first ones do not.
  - Separately, a group owner can issue a 5-minute **group-only recovery link** (`POST /groups/:groupId/members/:personId/recover`, blocked for deleted `@deleted.local` accounts), granting strictly `trustedForAccount: false` access for that single group. The owner can see the link, so opening it also needs a code sent to the member's own email (`409 LINK_REQUIRES_EMAIL_VERIFICATION` opens `ClaimInviteSheet`, purpose `group_recovery`); without the code the link does nothing and stays usable. Links a member makes for their own device need no code.

### 3.5 Recovery Email
- **Why It Was Created:** Many people have neither a passkey nor saved backup codes, but do have a second inbox.
- **What It Does:**
  - On the Devices page a trusted device can add, change or remove a second address (`SecurityRecoverySections`, `/users/me/recovery-email`), confirmed with a code sent to it. Changing or removing one first needs a code from the main email or the current recovery email (`AccountChangeCode`; a recovery email younger than 7 days cannot approve changes yet); adding the first does not. The API only ever returns it masked (`r•••i@gmail.com`).
  - Signing in with it is one of the steps in 3.1: the recovery address, then the code sent to it. The main email typed before only names the account, so a lost main inbox is fine. The text never says whether the address matched.
  - Both addresses get an email after a change or a sign-in, and the other devices get a push and a dismissible alert (`account:recovery_sign_in`, `SecurityAlertBanner`).
  - The same email, push and alert follow every other new way in (`account:security_alert`): a sign-in with an emailed code, passkey, backup code or link/QR, a passkey added, and new backup codes. After a device is removed, the Devices page asks the user to check their passkeys and backup codes.
  - Rules, limits and endpoints: `docs/EMAIL_VERIFICATION.md` 3.8 in the backend repo.

### 3.6 A Browser That Lost Its Key
- **Why It Was Created:** Browsers can clear IndexedDB while the rest of the app's storage survives. That used to look like "another device signed you out" and dropped unsynced changes.
- **What It Does:**
  - Only signing in creates an account key (`exportAccountPublicKeyJwk`); signing a request never does and fails with `MissingDeviceKeyError`.
  - `useAccountKeyGuard` checks the key and asks the browser to keep the storage (`navigator.storage.persist()`). When the key is gone the account, its groups and the unsynced changes stay, and `DeviceVerifyView` says "This browser needs to confirm it's you". The user is signed out only when the server says the key was removed (a 403 with a `reason`).
  - The old key id is remembered (`accountKids`), so signing back in replaces the dead device instead of adding one.

### 3.7 Sign-In Scenarios and Their Tests
The table with how each one gets in is in the backend's `docs/EMAIL_VERIFICATION.md` 3.10.

| # | Situation | Test |
| :--- | :--- | :--- |
| 1 | Same browser | `src/store/__tests__/lostKey.test.tsx` |
| 2 | New phone, synced passkey | `src/app/__tests__/signInSteps.test.tsx` |
| 3 | New laptop, still has the phone | `signInSteps.test.tsx`, `accountFlows.test.tsx` |
| 4 | The browser lost its key | `lostKey.test.tsx`, `signInSteps.test.tsx` |
| 5 | Lost the only phone, nothing set up | `signInSteps.test.tsx` |
| 6 | Lost the phone, backup codes | `signInSteps.test.tsx` |
| 7 | Lost the phone, recovery email | `signInSteps.test.tsx` |
| 8 | Lost the phone and the main inbox | `signInSteps.test.tsx` |
| 9, 10, 11 | No usable way in | `signInSteps.test.tsx`; what the server refuses: backend `tests/signInScenarios.test.ts` |
| 12 | Someone else reads the inbox, nothing set up | backend `tests/signInScenarios.test.ts` (the app shows the same screens as 5) |
| 13 | In-app browser without passkeys | `signInSteps.test.tsx`, `passkeyPrompt.test.tsx` |
| 14 | Invited, no account yet | `signInSteps.test.tsx` |

---

## 4. Cryptographic Auth, WebSockets, Privacy & Infrastructure (Wave A)

### Request Signing, Read Replay & Mutation Idempotency
- **Canonical Format:** Every signed HTTP request sends `x-person-id`, `x-nonce`, `x-timestamp` (±5 min window), and `x-signature` (IEEE P-1363 ECDSA P-256 SHA-256 signature over `${METHOD}:${apiPath}:${timestamp}:${nonce}:${sha256Hex(rawBody)}`).
- **Read Replay Defense:** `GET` and `HEAD` requests consume `http-read:${personId}:${nonce}` for 5 minutes via `CoordinationAdapter.consumeNonce` (Redis-backed when `REDIS_URL` is set; **fail-closed**: a Redis error rejects the request rather than skipping the check).
- **Shared Signing Code:** the canonical string, header names and `±5 min` window come from the shared `src/contract/signing.ts` (see section 9), so client and server cannot drift.
- **Mutation Idempotency:** `enforceIdempotency` locks `{ key: x-nonce, group, person }` in MongoDB (`7-day` TTL) with an atomic `statusCode: 0` lock (`STALE_IDEMPOTENCY_LOCK_MS = 30_000`), detects body/method/path mismatches (`409`), replays completed responses identically on retry, and releases locks on errors (`>= 400`). Responses containing secrets or tokens (`groupSecret`, claim tokens, recovery codes, ...) are **redacted** before being cached, so a replay of such a request returns a redacted marker rather than live credentials.

### WebSocket Security & Live Cache Invalidation
- **Auth & Limits:** WS connections at `/ws` check `isOriginAllowed`, cap payload at `64 KB` and connections at `50` per IP, require signed `auth_device` within `10s`, consume a 10-minute WS replay nonce (`WS:/ws:...`), run a `25s` heartbeat, cap watch timers at `10 min + 15s`, and rate-limit messages with a token bucket (`20` max, `5/sec` refill, closing `4029` after 3 violations).
- **Strict Room Isolation:** Account sockets join `userSockets`; group-only sockets join `${groupId}:${personId}` in `groupUserSockets` and **never** receive `trustedOnly` notifications, `device_auth:pending`, or cross-group invalidations. Supports Redis Pub/Sub via `WS_BROADCAST_CHANNEL = "splitr:ws:broadcast"`.

### Secret Hygiene, Logging & Infrastructure
- **`groupSecret` Protection:** `sanitizeTokensForPersist` (`store/helpers.ts`) strips `groupSecret` from `localStorage`, routes pre-claim guest secrets strictly into `sessionStorage`, deletes guest secrets upon claim/auth, and scrubs sensitive query params (`?accountLink`, `?secret`, `?claim`, `?link`) immediately via `window.history.replaceState`.
- **Privacy & Audit Logs:** `splitr-be/src/utils/logger.ts` recursively replaces keys matching secrets, tokens, codes, signatures, private JWK `d`, and `email` with `"[REDACTED]"` (and strips URL query strings). Client IPs (using the rightmost trusted `x-forwarded-for` entry) are logged via `hashIp(ip)`.
- **Security Headers & Docker:** [`vercel.json`](../vercel.json) enforces strict CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), HSTS, `nosniff`, and restrictive `Permissions-Policy`. `docker-compose.yml` configures MongoDB 7 with `--replSet rs0 --auth --keyFile` and a least-privilege `readWrite` app user on an isolated `splitr-internal` bridge network.

---

## 5. Zero-Loss Offline Sync, PWA Updates & Integer Paise Math (Wave B)

### Why It Was Created
Mobile expense trackers frequently lose unsaved modal entries when a PWA Service Worker reloads in the background, corrupt balances with IEEE-754 floating-point drift (`0.1 + 0.2 !== 0.3`), or overwrite a friend's concurrent edit silently when reconnecting after offline subway/flight usage.

### What It Does

1. **Prompt-Based Service Worker Updates (`vite.config.ts`, `swUpdate.ts`, `main.tsx`, `app/App.tsx`)**
   - Uses `VitePWA({ registerType: "prompt" })` instead of forced reloads.
   - `app/App.tsx` marks updates blocked whenever an overlay/modal is open or `pendingQueue.length > 0`. When blocked (or snoozed for `120_000ms` via `"Later"`), it waits; once clear (or when the user clicks `"Update now"`), `markSwApplying()` synchronously fires `SW_APPLYING_EVENT` so forms flush drafts before reload.

2. **Tab-Scoped Draft Persistence (`storageConstants.ts`, `useExpenseForm.ts`, `SettleModal.tsx`, `CreateGroupModal.tsx`)**
   - Expense (including `kind` and `source` for Trip Kitty), Settlement, and New Group forms debounce snapshots (`150ms`) to `sessionStorage` (`DRAFT_EXPENSE`, `DRAFT_SETTLE`, `DRAFT_GROUP`, `24h` TTL) and flush synchronously on `pagehide` and `SW_APPLYING_EVENT`.
   - After reload or PWA update, `app/App.tsx` automatically reopens the interrupted modal with its unsaved inputs and toasts `"App updated — unsaved draft restored"`.

3. **FIFO Offline Queue & Sync Conflict Resolution (`store/queueSlice.ts`, `ConflictDetailModal.tsx`, `useSyncLifecycle.ts`)**
   - Offline `ADD_EXPENSE`, `UPDATE_EXPENSE`, `DELETE_EXPENSE`, and `RECORD_SETTLEMENT` calls queue in FIFO order with optimistic overlays and temporary IDs (`offline_exp_...`, `offline_stl_...`).
   - On reconnect (triggered by `online` event, focus/visibility sync, or `4s` `/health` polling paused when `document.hidden`), `flushQueue()` replays mutations sequentially while resolving `tempIdMap`. During active sync, `useSyncLifecycle` suppresses redundant WS invalidations for `syncingGroupIds`.
   - If the server rejects a stale edit/delete (`409 ConflictError` with `reason: "version_mismatch" | "deleted"`) or validation/not-found error (`400`/`404`), `flushQueue` preserves cleared fields (including `notes: ""` and `kind`/`source`) in a `SyncConflict` card so the user can choose **Keep Mine / Force Delete** (sending `currentVersion`), **Re-create as New**, **Retry**, or **Discard** in `ConflictDetailModal`.

4. **Transactional Backend & Integer Paise Precision (`db.ts`, `money.ts`, `balances.ts`, `backfillPaise.ts`)**
   - Multi-document backend mutations use `runInTransaction` (up to `4` attempts with exponential `40 * attempt` ms backoff on transient transaction/write-conflict errors) and emit WS invalidations **only after commit**.
   - Both backend (`money.ts`) and frontend (`domain/ledger/balances.ts`) perform arithmetic strictly in integer paise (`Math.round(amount * 100)`), validating `totalSplitPaise === amountPaise`, dual-writing `amountPaise`/`sharePaise`, and providing idempotent cursor-batched migration in `backfillPaise.ts`. Frontend `computeGroupBalances`, `computeSimplifiedDebts`, `GroupLedgerView`, and `FriendsView` accumulate solely in paise.

---

## 6. Multi-Payer Ledger, Disputes, Group Lifecycle, UPI & Exports (Wave C)

### 6.1 Multi-Payer Provenance & Expense Disputes
- **Why It Was Created:** Roommates and travel groups often log expenses paid by someone else ("Alice added a cab paid by Bob"), need clear accountability over who can alter an entry, and need a non-destructive way to flag a questionable split.
- **What It Does:**
  - `paid_by` can be any active group member (`Paid by` dropdown in `ExpenseFormModal`), while `created_by` is locked server-side to the creator and never overwritten on edits (`last_edited_by` tracks edits; soft-deletes preserve `deletedAt` for `409` conflict detection).
  - Only `(created_by ?? paid_by) === verifiedPersonId` can edit or delete the expense (`403` otherwise); UI displays `"Paid by X · Added by Y"` provenance.
  - Non-creators (except when archived/offline/pending sync) can flag an expense via `POST /groups/:groupId/expenses/:expenseId/dispute` (`reason` up to `200` chars). Only the person who raised a flag can clear it (`"Clear my flag"`, `DELETE .../dispute`); if that person has left the group or deleted their account, whoever added the expense can (`"Clear flag"`). `ExpenseDetailModal` updates live.

### 6.2 Rich Categories, Noon-UTC Dates & Notes
- **What It Does:**
  - Supports 7 categories (`groceries`, `utilities`, `food`, `transport`, `stay`, `entertainment`, `other`) with automatic keyword inference tuned to Indian merchants/habits (`Blinkit`, `Zepto`, `Swiggy`, `Zomato`, `Bescom`, `Namma Yatri`, `IRCTC`, etc.) until manually overridden.
  - Stores `YYYY-MM-DD` `expenseDate` at `12:00:00.000Z` via `parseExpenseDate` (rejecting dates `> 2` days in the future) to eliminate timezone date shifts, and enforces `notes` up to `500` chars and `description` `1..200` chars.

### 6.3 Group Lifecycle & Direct 1-on-1 Verification
- **What It Does:**
  - **Settings (`GroupShareMembersModal`):** Owners of non-direct, non-archived groups can edit `name`/`category` (`PATCH /groups/:groupId`), toggle Archive (`PATCH /groups/:groupId/archive`), transfer ownership (`PATCH /groups/:groupId/owner`, requiring destination member to hold a registered device key), or remove settled members (`DELETE /groups/:groupId/members/:personId`).
  - **Archive Mode:** Archived groups move into a collapsible sidebar section and enforce read-only locks on backend and UI across expenses, settlements, disputes, templates, nudges, and member additions.
  - **Settled Leave (`POST /groups/:groupId/leave`):** Allows non-owners with zero balance (`Math.abs(paise) < 1`) to exit cleanly while rotating `groupSecret`, clearing `Balance` device keys, and clearing `kittyHolder` if self.
  - **Direct 1-on-1 Groups (`POST /groups/direct` & `FriendDetailModal`):** Deduplicated by sorted `directPairKey` with `friendEmail` or existing shared-group verification (preventing unshared friend-ID probing), opened from the friends list.
  - **Friends screen (`FriendsView`):** one row per friend (amount, direction, any pending payment); tapping a row opens the friend. The phone sheet (`FriendDetailModal`) and the desktop side panel (`RightInspector`) both render `FriendDetails` (awaiting confirmation, balance per group, expenses between you two) with `FriendActions` ("Split expense", "Add people") under the balance. Names over 16 characters show as the first name (`displayName`).

### 6.4 UPI Payments, Cursor Pagination & Safe Exports
- **UPI Assist:** Users can save or clear their UPI ID in `DevicesVaultView` (`PATCH /users/me/upi`, allowing valid `handle@provider` strings or empty/`null` to clear; propagated via `getMyGroups` and `formatSafeGroup`, and hydrated automatically on new devices via `useSplitrData`). When settling someone with a saved `upiId`, `SettleModal` offers one-tap `Copy UPI ID`, `Copy ₹Amount`, an on-demand `upi://` QR code (`<= ₹2,000` gallery-scan warning noted on mobile), and strict client/server `amount <= maxAmount` validation.
- **Cursor Pagination:** Expenses, settlements, and groups support `?paginated=1&limit=50&before=<objectId>` (`1..100`), powering `"Load older expenses"` / `"Load older settlements"` buttons and `ensureFullGroupLedgerLoaded` (fetching up to 50 pages before exporting).
- **CSV & Print PDF Export:** [`exportLedger.ts`](../src/domain/exportLedger.ts) exports UTF-8 BOM (`\uFEFF`) RFC-4180 CSV files with `escapeCsvCell` neutralizing stored spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) via a leading `'`, alongside clean `@media print` `window.print()` PDF layouts.

---

### 6.5 One Payment Plan
Every screen that says who should pay whom (group page, dashboard, friends list, friend page, desktop side panel, reminders, PDF statement) uses one calculation, `domain/ledger/plan.ts`: each person's overall balance in the group, then the largest debtor pays the largest creditor until everyone is at zero. A pending payment counts as sent, so nobody is asked to send it twice; balances move only when the receiver confirms. There is no "Simplify" switch: the older pair-by-pair view kept showing debts that third-party payments had already covered. What each person paid and owes per expense stays in the expense history.

**Explaining an amount.** On a group page, "See the breakdown" opens "Your balance": the amount and a button that pays it first, then how it adds up (lines that are zero are left out) and your expenses (three, then all). Your own suggested payment is listed first; a payment you are only waiting on sits below the list, one you must confirm sits above it. The friend page lists "Between you and {name}" for history only: no total and nothing to settle, so it cannot contradict the payment plan.

## 7. Engagement, Recurring Bills, Trip Kitty & GDPR Privacy (Wave D)

### 7.1 Gentle Payment Nudges
- **Why It Was Created:** Asking friends to settle up shouldn't feel awkward or allow spam, and debtors shouldn't be nudged for tiny rounding dust.
- **What It Does:**
  - `POST /groups/:groupId/nudges` checks simplified debts (`computeGroupSimplifiedDebts`) and allows nudging only when the recipient owes at least **`₹1.00` (`NUDGE_MIN_PAISE = 100`)**, blocking self-nudges and archived groups, and enforcing a strict **24-hour cooldown (`429`)** per `(group, from, to)`. Nudges auto-expire after `30` days (`Nudge` TTL index).
  - Unread nudges show an Activity badge in `Sidebar` and `AppShell`, appear as actionable reminder cards in `ActivityView` (`Settle` opens prefilled `SettleModal` + marks read via `PATCH /users/me/nudges/:id/read`), and disable `Remind` buttons (`Reminded (24h)`) in `RightInspector` during cooldown.
  - **Change notices:** the same inbox carries notices (`kind` set) when someone else adds, changes or deletes an expense that involves you, or undoes one of your payments. `ChangeNotices` lists them in `ActivityView` apart from reminders; they count toward the badge and settling up doesn't clear them.

### 7.2 Zero-Dependency Web Push & Privacy Guards
- **Why It Was Created:** Users wanted mobile/desktop OS reminders for nudges without relying on heavy third-party push SDKs or exposing financial figures on lock screens.
- **What It Does:**
  - `splitr-be/src/utils/webPush.ts` implements VAPID ES256 JWT signing and RFC 8291 (`aes128gcm` / P-256 ECDH / HKDF-SHA256) payload encryption using solely Node's built-in `crypto` and `fetch`, with automatic `404`/`410` endpoint pruning (`MAX_PUSH_SUBSCRIPTIONS = 5` per person).
  - **SSRF Defense:** `isValidPushEndpointUrl` + `resolvePinnedPushAddress` block HTTP, embedded credentials, non-443 ports, raw IPs, `.localhost`/`.local`/`.internal` hostnames, and DNS-resolved private/loopback/CGNAT/link-local IPs (`redirect: 'error'`, `5s` timeout).
  - **Zero-PII Notifications:** Server payload contains only a fixed sentence per kind (such as `"You have a new payment reminder"`; no names, titles or amounts) + `/?group=<groupId>`, and [`public/sw-push.js`](../public/sw-push.js) enforces a secondary currency-stripping check plus same-origin relative URL validation (`startsWith("/") && !startsWith("//")`).
  - **PWA UX:** `DevicesVaultView` detects unpinned iOS Safari (`detectIosUnpinned`) to guide users to **Add to Home Screen**, handles disabled server VAPID gracefully, and avoids Service Worker hangs via `getRegistration()` + timeout guards.

### 7.3 Recurring Flatmate Templates
- **Why It Was Created:** Monthly rent, Wi-Fi, cook/maid salaries, and weekly groceries shouldn't have to be re-typed every billing cycle, while users still want explicit review before posting rather than surprise auto-charges.
- **What It Does:**
  - Creating an expense in a non-direct group offers a **Repeat Monthly / Weekly** toggle (`dayOfMonth` clamped `1..28`, `splitMethod` in `equal | exact | percentage | shares`, due dates normalized at `T12:00:00.000Z` to avoid UTC-negative day shifts).
  - `GroupLedgerView` displays a **Due Recurring Review Queue** banner whenever active (`!paused`) templates reach `nextDueDate <= todayYmd`, allowing any group member to **Post** (resolves integer-paise INR shares via `resolveTemplateInrSplits`, posts the expense, and advances `nextDueDate`), **Edit & Post**, or **Skip** (`advance`), while template creators and group owners can **Pause**, **Resume**, or **Delete** templates.

### 7.4 Shared Trip Kitty Pool
- **Why It Was Created:** Group trips often collect an upfront shared cash/UPI pool held by one person before paying shared cabs, tickets, or meals from that pot.
- **What It Does:**
  - Group owners can enable **Trip Kitty Pool** and assign a `kittyHolder` in `GroupShareMembersModal` Settings (`PATCH /groups/:groupId`).
  - Expenses carry optional `kind` (`'standard' | 'kitty_topup' | 'kitty_refund'`) and `source` (`'personal' | 'kitty'`) metadata preserved across drafts and offline conflicts.
  - `GroupLedgerView` displays a **Trip Kitty Pool** card computing remaining integer-paise pool balance (`computeKittyRemainingPaise` in `domain/ledger/kitty.ts`: top-ups minus kitty-sourced expenses and refunds) with quick **Top up Kitty**, **Pay from Kitty**, and **Refund Kitty** actions.
  - **Server-enforced rules:** the backend rejects (`400`) top-ups not paid by the contributor or not split 100% to the holder, holder self-top-ups, and kitty spends/refunds not recorded and paid by the holder; refunds above the remaining pool return `409`. The UI mirrors these rules but the server is authoritative.

### 7.5 GDPR Data Export & Two-Step Account Deletion
- **Why It Was Created:** Users must be able to take a portable copy of their financial data and erase personal identity from the platform without falsifying friends' active group balances.
- **What It Does:**
  - **JSON Export (`GET /users/me/export`):** Trusted devices can download `splitr-export-YYYY-MM-DD.json` from `DevicesVaultView` containing their profile, devices, sanitized passkey summaries, group memberships/balances, involved expenses, and settlements — with **zero** co-member emails, device keys, or `groupSecret`s.
  - **Two-Step Account Deletion (`DELETE /users/me`, lazy [`DeleteAccountModal.tsx`](../src/features/auth/DeleteAccountModal.tsx)):**
    1. Requires exact case-insensitive email match (`confirmEmail`).
    2. If any group has an unsettled balance (`>= 1` paisa), returns `409 UNSETTLED_BALANCES` listing every unsettled group and amount, requiring explicit checkbox confirmation (`confirmUnsettled: true`).
    3. Returns `403 ACCOUNT_CHANGE_NEEDS_CODE` until the request carries the proof of a code sent to the main or recovery email; the sheet then shows `AccountChangeCode` and repeats the request with it. Accounts that never confirmed an email are exempt.
    4. Runs an atomic `runInTransaction` cascade: anonymizes `Person` (`name: 'Deleted user'`, `email: 'deleted_<id>@deleted.splitr.local'`, `upiId: null`), clears all keys, passkeys, recovery codes, the recovery email, push subscriptions, OTP requests, nudges, and `Balance` auth fields; removes the name from generated 1:1 group titles; removes the user from settled groups; and **transfers `group.owner` to the longest-standing remaining member, clears `kittyHolder`, and rotates `groupSecret` on both settled and unsettled groups** (retaining the anonymized ID only inside unsettled `group.members` so co-members' debt math stays exact).
    5. Closes the departing user's pending ledger items (pending settlements `cancelled`, pending expenses involving them `rejected`).
    6. Disconnects all active WebSockets for the user with close code `4001` (`"Account deleted"`), wiping IndexedDB keys, Zustand store, and Query cache cleanly across all open devices via `handleAccountDeleted()`.

---

## 8. Confirmations, Expiring Links & Group Evolution

**Primary files:** [`src/features/expenses/ExpenseConfirmation.tsx`](../src/features/expenses/ExpenseConfirmation.tsx), [`src/features/settlements/PendingSettlements.tsx`](../src/features/settlements/PendingSettlements.tsx), [`src/domain/inviteExpiry.ts`](../src/domain/inviteExpiry.ts), [`src/features/groups/GroupShareMembersModal.tsx`](../src/features/groups/GroupShareMembersModal.tsx). Backend: `src/services/ledger/{settlements,expenseConfirmation}.ts`, `src/utils/inviteExpiry.ts`.

- **Creditor-confirmed settlements:** a settlement recorded by the debtor is `pending` (balances untouched) until the creditor confirms or rejects it in `PendingSettlements`; the debtor can cancel. A settlement recorded by the creditor is confirmed immediately. Confirmed settlements can be voided (the button reads "Undo payment"), unless either side has left the group or deleted their account (`409`, shown as a toast). Statuses: `pending | confirmed | rejected | cancelled | voided`.
- **Payer-confirmed expenses:** an expense that names someone other than its creator as payer is `pending` until that payer confirms or rejects it (`ExpenseConfirmation`); only `active` expenses affect balances. Status labels come from `expenseConfirmationLabels.ts`.
- **Departure:** when a member leaves, is removed, or deletes their account, their pending settlements are cancelled and pending expenses involving them are rejected server-side.
- **Expiring links:** per-member claim links expire (backend `CLAIM_TOKEN_TTL_DAYS`, default 14) and the group invite secret expires (`GROUP_INVITE_TTL_DAYS`, default 30; fetching an expired invite auto-rotates it). The UI shows "Link expires in N days", an expired-link message (`EXPIRED_INVITE_MESSAGE`), and a **Send new invite link** action (`POST /groups/:groupId/members/:personId/invite`) shown for members whose server-provided `claimed` flag is not true. Account and device pairing links stay at 5 minutes; a recovery link the owner creates for a member lasts 15, because the member also has to enter an emailed code.
- **1:1 to group conversion:** adding someone to a direct ledger makes the server convert it into a normal group; the client (`membersSlice`) moves it out of the Friends/direct list accordingly.
- **Persisted state versioning:** the Zustand persisted store carries `STORE_PERSIST_VERSION` with migrations in `lib/persistMigrations.ts`.

---

## 9. Source Layout, Shared Contract & Operations

- **Barrels over modules:** `src/store/index.ts` re-exports `src/store/*` (one Zustand slice per concern: `session`, `ui`, `devices`, `queue`, `nudges`, `ledger`, `groups`, `members`, plus `pairing.ts`, `helpers.ts`, `types.ts`). `useSharedSplitrData()` hands modals the one `useSplitrData` result that `App` provides. The statement PDF writer is the workspace package `packages/pdf-writer` (`@splitr/pdf-writer`, private). `src/lib/api/index.ts` composes `src/lib/api/*` (`users`, `groups`, `members`, `expenses`, `settlements`, `devices`, `auth`, `nudges`, `templates`, `account`, `http`, `types`) into the `api` object. Import them from `@/store` and `@/lib/api`.
- **Folders under `src/`:** `app/` (routing, shell, app-wide lifecycle), `pages/` (one per screen), `features/` (account, auth, devices, expenses, groups, settlements), `components/` (design-system parts), `domain/` (ledger, types, statement, export), `lib/` (API client, device keys, query client, logging), `store/`, `contract/`. Imports only go `app` → `pages` → `features` → shared, and features and pages never import each other (`eslint.config.js` enforces this). Tests sit in a `__tests__/` folder beside what they test.
- **Shared contract:** `src/contract/*` is a generated copy of the backend's top-level `contract/` (signing canonical string, money rules, WS event names, error messages, `vectors.json`, `CONTRACT_HASH`). Do not edit it here: change `contract/` in the backend repo, then run `npm run contract:sync` there (`contract:check` verifies both sides; `src/contract/__tests__/contract.test.ts` checks the shared vectors).
- **Scripts and CI:** `npm run dev | build (tsc -b && vite build) | lint | test (vitest)`. CI (`.github/workflows/ci.yml`) runs `tsc -b`, ESLint, vitest, `vite build`, `npm audit --omit=dev --audit-level=high`, and a Docker image build. The image serves the PWA with nginx and proxies `/api` and `/api/ws` to the backend.
- **Deploy order:** deploy the backend before or with the frontend (the client relies on newer endpoints and on the contract version).
