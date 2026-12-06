import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";
import { fileURLToPath } from "url";

export default defineConfig({
  plugins: [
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
        // Precache full App Shell + self-hosted woff2 fonts for instant offline cold-start
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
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
      "@": path.resolve(path.dirname(fileURLToPath(import.meta.url)), "src"),
    },
  },
  build: {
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
});
