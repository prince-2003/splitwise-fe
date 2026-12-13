import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { registerSW } from "virtual:pwa-register";
import { queryClient } from "@/core/queryClient";
import {
  applyPendingSwUpdate,
  isUpdateBlocked,
  markSwApplying,
  registerPendingSwUpdate,
} from "@/core/swUpdate";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { initTheme } from "@/core/theme";
import { initErrorReporting } from "@/core/errorReporting";
import { restoreNavFromUrl } from "@/app/navUrl";
import { resolvePublicRoute } from "@/app/publicRoutes";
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

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    registerPendingSwUpdate(updateSW);
    // While the app is on screen, never reload under the user: the "Update
    // ready" prompt waits for "Update now", or the update installs once the
    // app is backgrounded (see useSwUpdate). Only apply right away if the
    // update was found while already in the background.
    if (document.hidden && !isUpdateBlocked()) {
      void applyPendingSwUpdate();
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
initErrorReporting();

// Public pages (/privacy, /terms, 404) render without the app shell.
const publicRoute = resolvePublicRoute(window.location.pathname);
const root = createRoot(document.getElementById("root")!);

if (publicRoute) {
  const PublicRouteView = lazy(
    () => import("@/features/legal/PublicRouteView")
  );
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <MotionConfig reducedMotion="user">
          <Suspense fallback={<div className="min-h-screen bg-alabaster" />}>
            <PublicRouteView route={publicRoute} />
          </Suspense>
        </MotionConfig>
      </ErrorBoundary>
    </StrictMode>
  );
} else {
  // Reopen the page the user was on before a reload (pull-to-refresh, update).
  restoreNavFromUrl();

  root.render(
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
}
