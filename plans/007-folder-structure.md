# Folder structure migration

Status: phases 0 to 5 done on `refactor/folder-structure`. Phase 6 (splitting large files) is still to do.
Written at commit 7a13139.
File-by-file destinations: [007-moves.json](007-moves.json) (`null` means delete).

## What is wrong today

276 tracked files under `src`, about 54,000 lines.

- **Features are grouped by widget, not by subject.** `features/modals` (11 files, 4,800 lines) and `features/banners` hold expenses, settlements, groups and account code together. Changing "expenses" touches `modals`, `group`, `banners`, `attention` and `hooks`.
- **Tests are piled in one place.** `features/__tests__` has 21 files and 6,100 lines, far from what they test.
- **Three catch-all folders:** `core` (24 loose files), `hooks` (8 files, two over 1,000 lines) and `utils` (1 file).
- **No direction of dependency.** `ui`, `utils` and `core` import upwards, features import each other 19 times, and nothing stops it.
- **Very large files:** `useExpenseForm` 1,092, `useSplitrData` 1,047, `GroupShareMembersModal` 920, `ExpenseFormModal` 882, `RightInspector` 854, `statementPdf` 851, `sessionSlice` 839, `groupsSlice` 814, `DashboardView` 774, `ledger` 763, `WelcomeEntryView` 742.

Already good, so keep it: no import cycles, the API is split by subject, the store is sliced, and 387 tests pass.

## Guidance used

- [bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md): feature folders, one-way imports (shared, then features, then app), no cross-feature imports, lint rules to enforce it, import files directly instead of through barrels. **This plan follows it.**
- [Feature-Sliced Design](https://feature-sliced.design/docs/get-started/overview): stricter, with seven layers and its own vocabulary. Too much for an app this size. One idea is borrowed: a separate `pages` layer.
- [React's file structure FAQ](https://legacy.reactjs.org/docs/faq-structure.html) (old docs): no prescribed structure, keep nesting to three or four levels, keep files that change together close.

## Target

```
src/
  main.tsx  index.css
  app/          App, routing, shell and sidebar, app-wide lifecycle hooks
  pages/        one folder per screen: dashboard group activity friends account devices legal
  features/     reusable business pieces: auth account devices expenses groups settlements
  components/   today's ui/ (design-system parts, hairline)
  domain/       pure rules and types: ledger, types, categories, statement, export
  lib/          api/, device keys, query client, env, logging, sync data hooks
  store/        the Zustand store and slices
  contract/     unchanged
```

**The rule:** `app` → `pages` → `features` → shared (`components`, `domain`, `lib`, `store`, `contract`). Imports only go rightwards. A feature never imports another feature, and a page never imports another page.

`pages` is the one addition to bulletproof-react. Your screens combine several features (a group page shows expenses and settlements). Without that layer, each would need either a cross-feature import or extra wiring through `app`.

The store stays whole. Its slices call each other, so splitting it across features would be a rewrite, not a move.

## Checked by simulation

Every file was given a destination and the current imports replayed against the rule. Three imports break it, from two causes, with these fixes:

| Break | Fix |
|---|---|
| Dashboard and group pages import the balance panel from `RightInspector` | Move `NetPositionAndSettlementsPanel` to `features/settlements/BalancePanel.tsx` |
| `IdentityModals` imports a type from `useSyncLifecycle` | Move `ExternalInvitePromptPayload` to `domain/types.ts` |

Feature-to-feature and page-to-page breaks: zero. Not simulated: whether shared folders import each other sensibly (allowed for now).

## Phases

Work on a branch, one commit per phase, with no feature work in between. After each: `npx vitest run`, `npx tsc -b`, `npx eslint src`, `npm run build`. No behaviour changes anywhere.

0. **Safety net.** Turn the remaining relative imports (88) into `@/` imports. Add a test that every `vi.mock("…")` path resolves: the type checker does not look inside those strings, so a stale path would silently stop mocking.
1. **Untangle.** The two fixes above, move `legalVersion` to `domain`, delete the barrels `core/store.ts` and `core/apiClient.ts` (about 100 import lines).
2. **Shared folders.** `ui` → `components`; `core` and `utils` → `domain`, `lib`, `store`.
3. **Features.** Dissolve `modals`, `banners`, `onboarding`, `attention`, `shell`.
4. **Pages and app.**
5. **Lock it.** Move each test into a `__tests__` folder beside what it tests. Add the lint rule below. Update the paths in `docs/FEATURES-AND-ARCHITECTURE.md` and regenerate the graph.
6. **Split large files** (separate, optional, one file per commit): start with `useExpenseForm`, `useSplitrData`, `GroupShareMembersModal`, `ExpenseFormModal`.

Use `git mv` so history follows the files, and rewrite imports with a script driven by `007-moves.json`.

### Lint rule for phase 5 (no new dependency)

```js
const features = ["account", "auth", "devices", "expenses", "groups", "settlements"];
const pages = ["account", "activity", "dashboard", "devices", "friends", "group", "legal"];
const ban = (files, group) => ({
  files,
  ignores: ["**/__tests__/**"],
  rules: { "no-restricted-imports": ["error", { patterns: [{ group: [...group, "../../*"] }] }] },
});
const boundaries = [
  ban(["src/{components,domain,lib,store,contract}/**"], ["@/features/**", "@/pages/**", "@/app/**"]),
  ...features.map((f) => ban([`src/features/${f}/**`],
    ["@/pages/**", "@/app/**", ...features.filter((o) => o !== f).map((o) => `@/features/${o}/**`)])),
  ...pages.map((p) => ban([`src/pages/${p}/**`],
    ["@/app/**", ...pages.filter((o) => o !== p).map((o) => `@/pages/${o}/**`)])),
];
```

## Traps

- `src/ui/__tests__/polish.test.tsx` reads files by path (`src/core/theme.ts`, `src/index.css`).
- `vite.config.ts` has a comment pointing at `src/core/env.ts`, and precache patterns that must still match.
- The PDF worker must move together with the file that starts it.
- Persisted data is safe: storage keys do not depend on file paths.
- Open branches will conflict badly. Merge or drop them first.

## Decisions for you

1. **Keep the `pages` layer?** Recommended. The alternative is plain bulletproof-react, with screens inside `features` and more wiring in `app`.
2. **Include phase 6?** Recommended later. Phases 0 to 5 are moves and are easy to check. Splitting files changes real code and deserves its own review.
