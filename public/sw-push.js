// Only ever open same-origin URLs. A plain startsWith("/") check is not
// enough: "/\evil.com" is resolved by browsers as "//evil.com".
function toSafeSameOriginPath(raw) {
  if (typeof raw !== "string" || !raw.startsWith("/")) return "/";
  try {
    const u = new URL(raw, self.location.origin);
    if (u.origin !== self.location.origin) return "/";
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return "/";
  }
}

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = {};
    }
  }

  const title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : "Splitr";

  // Privacy guard: never render financial amounts in OS push notifications
  const rawBody =
    typeof payload.body === "string" ? payload.body.trim() : "";
  const safeBody =
    rawBody && !/[₹$€£]\s*\d/.test(rawBody)
      ? rawBody
      : "You have a new payment reminder on Splitr.";
  const targetUrl = toSafeSameOriginPath(payload.url);
  const groupId =
    typeof payload.groupId === "string" ? payload.groupId : null;
  const type =
    typeof payload.type === "string"
      ? payload.type
      : typeof payload.kind === "string"
        ? payload.kind
        : "nudge";
  const tag =
    typeof payload.tag === "string" && payload.tag.trim()
      ? payload.tag.trim()
      : "splitr-nudge";

  event.waitUntil(
    self.registration.showNotification(title, {
      body: safeBody,
      icon: "/pwa-192x192.png",
      badge: "/pwa-192x192.png",
      tag,
      data: { url: targetUrl, groupId, type },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url;
  const isApproval = event.notification?.tag === "splitr-device-approval";
  const targetUrl = isApproval ? "/?approvals=1" : toSafeSameOriginPath(rawUrl);

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            if (isApproval) {
              client.postMessage({ type: "splitr-open-approvals" });
              return client.focus();
            }
            if (
              targetUrl !== "/" &&
              "navigate" in client &&
              typeof client.navigate === "function"
            ) {
              try {
                await client.navigate(targetUrl);
              } catch {
                // Ignore cross-navigation restriction
              }
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
