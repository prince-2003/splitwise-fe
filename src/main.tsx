import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { registerSW } from "virtual:pwa-register";
import { queryClient } from "@/core/queryClient";
import {
  applyPendingSwUpdate,
  isSwUpdateBannerSnoozed,
  isUpdateBlocked,
  markSwApplying,
  registerPendingSwUpdate,
} from "@/core/swUpdate";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { initTheme } from "@/core/theme";
import App from "@/App";
import "./index.css";

if (typeof navigator !== "undefined") {
  navigator.storage?.persist?.().catch(() => {});
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!markSwApplying()) return;
      window.location.reload();
    });
  }
}

let autoApplyTimer: number | null = null;

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    registerPendingSwUpdate(updateSW);
    if (!isUpdateBlocked()) {
      if (document.hidden) {
        void applyPendingSwUpdate();
      } else {
        if (autoApplyTimer !== null) {
          window.clearTimeout(autoApplyTimer);
        }
        autoApplyTimer = window.setTimeout(() => {
          autoApplyTimer = null;
          if (!isUpdateBlocked() && !isSwUpdateBannerSnoozed()) {
            void applyPendingSwUpdate();
          }
        }, 1500);
      }
    }
  },
  onOfflineReady() {},
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        registration.update().catch(() => {});
      }
    });
    window.setInterval(() => {
      if (navigator.onLine) {
        registration.update().catch(() => {});
      }
    }, 30 * 60 * 1000);
  },
});

initTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        {/* Honour prefers-reduced-motion everywhere, including onboarding,
            welcome, verify and invite screens that render outside the shell. */}
        <MotionConfig reducedMotion="user">
          <App />
        </MotionConfig>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
);
