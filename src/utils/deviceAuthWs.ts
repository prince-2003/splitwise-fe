import { generateNonce, signDeviceRequest } from "@/utils/deviceAuth";

const HTTP_BASE =
  (import.meta.env.VITE_API_URL as string) || "http://localhost:3000";
const WS_URL = `${HTTP_BASE.replace(/^http/i, "ws").replace(/\/+$/, "")}/ws`;

export interface DeviceAuthWsCallbacks {
  personId: string;
  proof?: { groupId: string; groupSecret: string };
  watchRequestId?: string;
  watchPollToken?: string;
  onPendingApprovals: (
    requests: { _id: string; code: string; deviceLabel: string; createdAt: string }[]
  ) => void;
  onResolved: (
    status: "approved" | "denied" | "expired",
    groups?: { groupId: string; groupSecret: string }[]
  ) => void;
  onDeviceRevoked?: (kid: string) => void;
  onGroupKicked?: (groupId: string) => void;
  onAuthError?: (message: string) => void;
  onStatusChange?: (connected: boolean) => void;
}

/**
 * Maintains an authenticated WebSocket connection for instant device-approval
 * push, explicit ACKs, and automatic replay on reconnect.
 */
export function connectDeviceAuthWs(cb: DeviceAuthWsCallbacks): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed || !navigator.onLine) return;
    try {
      ws = new WebSocket(WS_URL);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = async () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      cb.onStatusChange?.(true);

      if (cb.proof) {
        try {
          const nonce = generateNonce();
          const signature = await signDeviceRequest(
            cb.proof.groupId,
            "WS",
            "/ws",
            nonce,
            ""
          );
          ws.send(
            JSON.stringify({
              type: "auth_device",
              personId: cb.personId,
              groupId: cb.proof.groupId,
              groupSecret: cb.proof.groupSecret,
              nonce,
              signature,
            })
          );
        } catch {
          // Ignore signing error
        }
      }

      if (cb.watchRequestId) {
        ws.send(
          JSON.stringify({
            type: "watch_request",
            requestId: cb.watchRequestId,
            pollToken: cb.watchPollToken,
          })
        );
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg?.type === "device_auth:pending" && Array.isArray(msg.requests)) {
          cb.onPendingApprovals(msg.requests);
          for (const req of msg.requests) {
            if (req?._id && ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "device_auth:ack", requestId: req._id }));
            }
          }
        } else if (msg?.type === "device_auth:resolved") {
          if (msg.requestId && ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "device_auth:resolved_ack",
                requestId: msg.requestId,
                pollToken: cb.watchPollToken,
              })
            );
          }
          cb.onResolved(msg.status, msg.groups);
        } else if (msg?.type === "device:revoked" && typeof msg.kid === "string") {
          if (msg.requestId && ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "device:revoked_ack",
                requestId: msg.requestId,
              })
            );
          }
          cb.onDeviceRevoked?.(msg.kid);
        } else if (msg?.type === "group:kicked" && typeof msg.groupId === "string") {
          cb.onGroupKicked?.(msg.groupId);
        } else if (msg?.type === "auth_error") {
          cb.onAuthError?.(
            typeof msg.message === "string" ? msg.message : "Device authentication failed"
          );
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = (event) => {
      cb.onStatusChange?.(false);
      if (event.code === 4001) {
        closed = true;
        return;
      }
      if (!closed && navigator.onLine) {
        scheduleReconnect();
      }
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, 3000);
  };

  const onWake = () => {
    if (closed || !navigator.onLine) return;
    if (document.visibilityState === "visible" && (!ws || ws.readyState === WebSocket.CLOSED)) {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      connect();
    }
  };
  window.addEventListener("focus", onWake);
  window.addEventListener("online", onWake);
  document.addEventListener("visibilitychange", onWake);

  connect();

  return () => {
    closed = true;
    window.removeEventListener("focus", onWake);
    window.removeEventListener("online", onWake);
    document.removeEventListener("visibilitychange", onWake);
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    ws?.close();
  };
}
