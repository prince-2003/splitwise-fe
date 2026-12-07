import {
  generateNonce,
  hasAccountKey,
  signAccountRequest,
  signDeviceRequest,
} from "@/core/deviceAuth";
import { getWsUrl } from "@/core/env";
import { useSecurityAlertsStore } from "@/core/securityAlerts";


export type WsAuthErrorCode = string;

export interface WsPendingApprovalItem {
  _id: string;
  code?: string;
  deviceLabel: string;
  createdAt: string;
}

export interface WsInvalidationActor {
  actorPersonId?: string;
  actorKid?: string;
}

export interface WsProofCredentials {
  groupId: string;
  groupSecret: string;
}

export type WsApprovalStatus = "approved" | "denied" | "expired" | "completed";

/** Payload of the `group:member_recovery_issued` security alert. */
export interface WsMemberRecoveryIssued {
  groupId: string;
  groupName?: string;
  issuedByName?: string;
}

/** Every server -> client message type this socket understands. */
export type WsServerMessageType =
  | "auth_ok"
  | "auth_error"
  | "query:invalidate"
  | "device_auth:pending"
  | "device_auth:resolved"
  | "device:revoked"
  | "account:deleted"
  | "group:kicked"
  | "group:member_recovery_issued";

export interface DeviceAuthWsCallbacks {
  personId: string;
  proof?: WsProofCredentials;
  watchRequestId?: string;
  watchPollToken?: string;
  onPendingApprovals: (
    requests: WsPendingApprovalItem[],
    replay?: boolean
  ) => void;
  onResolved: (
    status: WsApprovalStatus,
    groups?: WsProofCredentials[],
    /** Sent with `approved`: the account this device was admitted to. */
    personId?: string
  ) => void;
  onAuthOk?: (personId: string) => void;
  onQueryInvalidate?: (
    keys: readonly (readonly unknown[])[],
    meta: WsInvalidationActor
  ) => void;
  onDeviceRevoked?: (kid: string) => void;
  onAccountDeleted?: () => void;
  onGroupKicked?: (groupId: string) => void;
  /** A group owner created a device-recovery link for THIS account. */
  onMemberRecoveryIssued?: (event: WsMemberRecoveryIssued) => void;
  onAuthError?: (message: string, code?: WsAuthErrorCode) => void;
  onStatusChange?: (connected: boolean) => void;
}

/**
 * Maintains an authenticated WebSocket connection for real-time query
 * invalidations, instant device-approval push, ACKs, and reconnect replay.
 */
export function connectDeviceAuthWs(cb: DeviceAuthWsCallbacks): () => void {
  let closed = false;
  let terminalHandled = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed || !navigator.onLine) return;
    try {
      ws = new WebSocket(getWsUrl());
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = async () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      cb.onStatusChange?.(true);

      try {
        const useAccountKey = await hasAccountKey();
        if (useAccountKey) {
          const nonce = generateNonce();
          const timestamp = String(Date.now());
          const signature = await signAccountRequest("WS", "/ws", nonce, "", timestamp);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "auth_device",
                personId: cb.personId,
                nonce,
                timestamp,
                signature,
              })
            );
          }
        } else if (cb.proof) {
          const nonce = generateNonce();
          const timestamp = String(Date.now());
          const signature = await signDeviceRequest(
            cb.proof.groupId,
            "WS",
            "/ws",
            nonce,
            "",
            timestamp
          );
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "auth_device",
                personId: cb.personId,
                groupId: cb.proof.groupId,
                nonce,
                timestamp,
                signature,
              })
            );
          }
        }
      } catch {
        // Ignore signing error
      }

      if (cb.watchRequestId && ws.readyState === WebSocket.OPEN) {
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
        if (msg?.type === "auth_ok" && typeof msg.personId === "string") {
          cb.onAuthOk?.(msg.personId);
        } else if (msg?.type === "query:invalidate" && Array.isArray(msg.keys)) {
          const validKeys = msg.keys.filter(
            (k: unknown): k is readonly unknown[] => Array.isArray(k) && k.length > 0
          );
          if (validKeys.length > 0) {
            cb.onQueryInvalidate?.(validKeys, {
              actorPersonId:
                typeof msg.actorPersonId === "string" ? msg.actorPersonId : undefined,
              actorKid: typeof msg.actorKid === "string" ? msg.actorKid : undefined,
            });
          }
        } else if (msg?.type === "device_auth:pending" && Array.isArray(msg.requests)) {
          cb.onPendingApprovals(msg.requests, Boolean(msg.replay));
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
          cb.onResolved(
            msg.status,
            msg.groups,
            typeof msg.personId === "string" ? msg.personId : undefined
          );
        } else if (
          msg?.type === "account:deleted" ||
          (msg?.type === "device:revoked" && msg?.reason === "account_deleted")
        ) {
          closed = true;
          terminalHandled = true;
          if (reconnectTimer !== null) {
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
          window.setTimeout(() => {
            cb.onAccountDeleted?.();
          }, 50);
        } else if (msg?.type === "device:revoked" && typeof msg.kid === "string") {
          closed = true;
          terminalHandled = true;
          if (reconnectTimer !== null) {
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
          if (msg.requestId && ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "device:revoked_ack",
                requestId: msg.requestId,
              })
            );
          }
          const revokedKid = msg.kid;
          window.setTimeout(() => {
            cb.onDeviceRevoked?.(revokedKid);
          }, 50);
        } else if (msg?.type === "group:kicked" && typeof msg.groupId === "string") {
          cb.onGroupKicked?.(msg.groupId);
        } else if (
          msg?.type === "group:member_recovery_issued" &&
          typeof msg.groupId === "string"
        ) {
          const event: WsMemberRecoveryIssued = {
            groupId: msg.groupId,
            ...(typeof msg.groupName === "string" ? { groupName: msg.groupName } : {}),
            ...(typeof msg.issuedByName === "string"
              ? { issuedByName: msg.issuedByName }
              : {}),
          };
          // Persist the alert even if no UI callback is wired (survives reloads).
          useSecurityAlertsStore.getState().addMemberRecoveryAlert(cb.personId, event);
          cb.onMemberRecoveryIssued?.(event);
        } else if (msg?.type === "auth_error") {
          cb.onAuthError?.(
            typeof msg.message === "string" ? msg.message : "Device authentication failed",
            typeof msg.code === "string" ? msg.code : undefined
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
        if (!terminalHandled) {
          terminalHandled = true;
          if (/account deleted/i.test(event.reason || "")) {
            cb.onAccountDeleted?.();
          } else {
            cb.onDeviceRevoked?.("");
          }
        }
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
    if (
      document.visibilityState === "visible" &&
      (!ws || ws.readyState === WebSocket.CLOSED)
    ) {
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
