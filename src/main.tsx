import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { registerSW } from "virtual:pwa-register";
import { queryClient } from "@/core/queryClient";
import { registerPendingSwUpdate } from "@/core/swUpdate";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import App from "@/App";
import "./index.css";

if (typeof navigator !== "undefined") {
  navigator.storage?.persist?.().catch(() => {});
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    registerPendingSwUpdate(updateSW);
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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
);
