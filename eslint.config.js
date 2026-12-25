import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { globalIgnores } from "eslint/config";


// Imports only go app -> pages -> features -> shared, and features and pages
// never import each other.
const features = ["account", "auth", "devices", "expenses", "groups", "settlements"];
const pages = ["account", "activity", "dashboard", "devices", "friends", "group", "legal"];
const ban = (files, group) => ({
  files,
  ignores: ["**/__tests__/**"],
  rules: {
    "no-restricted-imports": ["error", { patterns: [{ group: [...group, "../../*"] }] }],
  },
});
const boundaries = [
  // A package stands on its own: nothing from the app.
  ban(["packages/**"], ["@/**"]),
  ban(
    ["src/{components,domain,lib,store,contract}/**"],
    ["@/features/**", "@/pages/**", "@/app/**"]
  ),
  ...features.map((f) =>
    ban(
      [`src/features/${f}/**`],
      ["@/pages/**", "@/app/**", ...features.filter((o) => o !== f).map((o) => `@/features/${o}/**`)]
    )
  ),
  ...pages.map((p) =>
    ban(
      [`src/pages/${p}/**`],
      ["@/app/**", ...pages.filter((o) => o !== p).map((o) => `@/pages/${o}/**`)]
    )
  ),
];

export default tseslint.config([
  globalIgnores(["dist", "dev-dist"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs["recommended-latest"],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },
  ...boundaries,
]);
