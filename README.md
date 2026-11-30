# Splitr Frontend (`splitwise-fe`)

Offline-first expense splitting and group ledger web app built with **React 19**, **TypeScript**, **Vite 7**, **Tailwind CSS v4**, **Zustand 5**, and **vite-plugin-pwa**.

---

## Key Features

- **3-Column Monochrome Ledger UI:** Minimalist high-contrast layout (`#FAFAFA` / `#FFFFFF` / `#09090B` with `#10B981` and `#F43F5E` balance accents) featuring:
  - **Left Sidebar:** Workspace navigation (`Dashboard`, `Activity`, `Friends`), Groups list with net badges, sync status indicator, inline display-name rename, and account switcher.
  - **Center Main Feed:** Groups Overview Hub on Dashboard, chronological Activity feed, cross-group Friends balances with 1-on-1 **`Split Expense`**, and Group Expense Ledger with search, category, and group-scoped payer filters.
  - **Right Context Panel:** Live Net Position summary and actionable **Simplified Settlements** (`Settle Up` with optional notes).
- **Flexible Split Modes:**
  - **Equal**, **Exact Amounts**, **Percentages**, and **Shares** (`2x`, `1x`, etc.) with selective participant checkboxes, live allocation validation, and exact paisa rounding.
- **1-on-1 Direct Friend Splits:** Adding a friend or clicking **`Split Expense`** on the Friends tab automatically creates/reuses a 2-person direct group and copies their personal `?claim=` invite link.
- **Offline-First PWA & Conflict Resolution:**
  - App shell cached via `vite-plugin-pwa` (`sw.js`) for offline reloads.
  - Offline mutations queue locally in a FIFO `pendingQueue` and auto-flush on reconnect with `Idempotency-Key` headers.
  - `409` version/deletion conflicts surface a **Sync Conflict** banner with **`Re-create as New`** or **`Discard`**.
  - Cross-tab `storage` listener keeps open browser tabs in sync.
- **Passwordless ECDSA P-256 Device Security:**
  - Per-group non-extractable ECDSA P-256 keypairs stored in **IndexedDB** (`splitr-device-auth`).
  - Google Drive-style **Share Group** modal: copy invite link, reset leaked link (`Reset Link`), link a 2nd device (`Link My Device`), view/revoke linked devices (`up to 5`), and issue owner recovery links (`Owner Recovery`).
  - Sensitive query params (`?secret=`, `?claim=`, `?link=`) are stripped from the URL bar immediately after processing.

---

## Project Structure

```text
src/
├── api/
│   └── client.ts              # Fetch client + ECDSA request signing headers
├── components/
│   ├── BrandLogo.tsx          # Custom geometric Splitr SVG mark
│   ├── CategoryIcon.tsx       # Category badges & icons
│   ├── ExpenseFormModal.tsx   # Add/Edit expense modal (Equal/Exact/Percent/Shares)
│   ├── MainFeed.tsx           # Dashboard, Friends, Activity & Group Ledger views
│   ├── QuickModals.tsx        # Sign-In, Create Group, Add Friend/Member, Join, Share & Settle modals
│   ├── RightPanel.tsx         # Net Position & Simplified Settlements panel
│   └── Sidebar.tsx            # Navigation, group list, sync status & inline rename
├── utils/
│   ├── deviceAuth.ts          # IndexedDB ECDSA P-256 key management & request signing
│   ├── ledger.ts              # Client-side balance & debt-simplification math
│   └── store.ts               # Zustand persisted store, offline queue & sync engine
├── App.tsx                    # Boot invite/link handling, shortcuts (N / Esc), responsive shell
├── index.css                  # Tailwind CSS v4 styles
├── main.tsx                   # App entry point
└── types.ts                   # Shared TypeScript interfaces
```

---

## Local Development Setup

### Prerequisites

- **Node.js** v18+ (v20+ recommended)
- Running instance of the [Splitr Backend](https://github.com/prince-2003/SplitWise-be)

### Setup

1. **Clone & install:**
   ```bash
   git clone https://github.com/prince-2003/splitwise-fe.git
   cd DevDynamics-fe
   npm install
   ```

2. **Configure `.env`:**
   ```env
   VITE_API_URL=http://localhost:3000
   ```

3. **Run:**
   ```bash
   # Development server (http://localhost:5173)
   npm run dev

   # Production build & local PWA preview
   npm run build
   npm run preview
   ```

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server with HMR |
| `npm run build` | Type-check (`tsc -b`) and build production bundle + PWA service worker |
| `npm run preview` | Serve production `dist/` locally (for testing `sw.js` offline reload) |
| `npm run lint` | Run ESLint across the project |
