import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const APP_VERSION = (
  JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
    version?: string;
  }
).version ?? "0.0.0";

const DEFAULT_API_URL = "http://localhost:3000";
const DEV_CONNECT_SOURCES = [
  "http://localhost:*",
  "http://127.0.0.1:*",
  "ws://localhost:*",
  "ws://127.0.0.1:*",
];

/** Origin of an absolute http(s)/ws(s) URL, or null for same-origin paths. */
function absoluteOrigin(raw: string): URL | null {
  if (!raw || (raw.startsWith("/") && !raw.startsWith("//"))) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/**
 * connect-src sources mirroring src/core/env.ts: 'self' + the exact API
 * origin + its ws(s) counterpart (or VITE_WS_URL's origin). Same-origin
 * relative URLs ("/api") need nothing beyond 'self'.
 */
export function buildConnectSrc(
  env: Record<string, string | undefined>,
  dev: boolean
): string[] {
  const sources = new Set<string>(["'self'"]);
  const apiRaw = (env.VITE_API_URL ?? "").trim() || DEFAULT_API_URL;
  const api = absoluteOrigin(apiRaw);
  const wsRaw = (env.VITE_WS_URL ?? "").trim();
  if (api && /^https?:$/.test(api.protocol)) {
    sources.add(api.origin);
    if (!wsRaw) {
      sources.add(`${api.protocol === "https:" ? "wss:" : "ws:"}//${api.host}`);
    }
  }
  const ws = absoluteOrigin(wsRaw);
  if (ws) {
    const scheme =
      ws.protocol === "https:" || ws.protocol === "wss:" ? "wss:" : "ws:";
    sources.add(`${scheme}//${ws.host}`);
  }
  if (dev) DEV_CONNECT_SOURCES.forEach((src) => sources.add(src));
  return [...sources];
}

/**
 * Injects a <meta> CSP whose connect-src is pinned to the configured API.
 * Browsers enforce every CSP they receive, so this narrows the broader
 * baseline sent as a header by vercel.json/nginx. Header-only directives
 * (frame-ancestors, report-uri, sandbox) stay in the header.
 */
function cspMetaPlugin(env: Record<string, string | undefined>): Plugin {
  let dev = false;
  return {
    name: "splitr-csp-meta",
    configResolved(config) {
      dev = config.command === "serve";
      if (!dev && !(env.VITE_API_URL ?? "").trim()) {
        config.logger.warn(
          `[splitr-csp-meta] VITE_API_URL is unset; production build will target ${DEFAULT_API_URL}`
        );
      }
    },
    transformIndexHtml() {
      const connectSrc = buildConnectSrc(env, dev).join(" ");
      // Dev: only pin connect-src (Vite/React-refresh use inline scripts).
      const policy = dev
        ? `connect-src ${connectSrc}`
        : [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "font-src 'self' data:",
            `connect-src ${connectSrc}`,
            "worker-src 'self'",
            "manifest-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
          ].join("; ");
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: policy },
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

export default defineConfig(({ mode }) => {
  // loadEnv merges .env files with VITE_* vars from process.env (CI/Vercel).
  const env = loadEnv(mode, ROOT, "VITE_");
  return {
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION),
    },
    plugins: [
      cspMetaPlugin(env),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "prompt",
        includeAssets: ["splitr.svg", "pwa-192x192.png", "pwa-512x512.png"],
        manifest: {
          name: "Splitr — Expense Ledger",
          short_name: "Splitr",
          description: "Offline-first, zero-password expense splitting for friends and flatmates",
          theme_color: "#121316",
          background_color: "#F6F5F0",
          display: "standalone",
          start_url: "/",
          icons: [
            {
              src: "pwa-192x192.png",
              sizes: "192x192",
              type: "image/png",
            },
            {
              src: "pwa-512x512.png",
              sizes: "512x512",
              type: "image/png",
            },
            {
              src: "pwa-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any maskable",
            },
          ],
        },
        workbox: {
          importScripts: ["/sw-push.js"],
          // Precache the full App Shell, self-hosted woff2 fonts, and the PDF statement
          // assets (worker chunk, main-thread fallback chunk, and the four WOFF files the
          // statement embeds) so exports work offline from the first launch.
          globPatterns: [
            "**/*.{js,css,html,ico,png,svg,woff2}",
            "**/plus-jakarta-sans-latin{,-ext}-{400,700}-normal-*.woff",
          ],
          // Hidden sourcemaps are emitted for error tooling but never precached/served to SW clients.
          globIgnores: ["**/node_modules/**/*", "**/*.map"],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: "/index.html",
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          // Never intercept API calls in the Service Worker; Zustand handles offline queue + ECDSA signing
          navigateFallbackDenylist: [/^\/api/],
        },
      }),
    ],
    resolve: {
      alias: {
        "@": path.resolve(ROOT, "src"),
      },
    },
    worker: { format: "es" },
    build: {
      // Generate maps for symbolication but don't reference them from bundles.
      sourcemap: "hidden",
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return;
            if (
              id.includes("/node_modules/react/") ||
              id.includes("/node_modules/react-dom/") ||
              id.includes("/node_modules/scheduler/")
            ) {
              return "vendor-react";
            }
            if (id.includes("@tanstack/react-query")) {
              return "vendor-query";
            }
            if (id.includes("/node_modules/motion/") || id.includes("framer-motion")) {
              return "vendor-motion";
            }
            if (id.includes("@simplewebauthn")) {
              return "vendor-webauthn";
            }
            if (id.includes("qrcode.react")) {
              return "vendor-qr";
            }
          },
        },
      },
    },
  };
});
