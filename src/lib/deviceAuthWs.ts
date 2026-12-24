import { WS_SERVER_EVENTS, WS_CLIENT_EVENTS, type WsServerEventType } from "@/contract";
import {
  generateNonce,
  hasAccountKey,
  signAccountRequestWithKid,
  signDeviceRequestWithKid,
} from "@/lib/deviceAuth";
import { getWsUrl } from "@/lib/env";
import { useSecurityAlertsStore } from "@/lib/securityAlerts";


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
export type WsServerMessageType = WsServerEventType;

export interface DeviceAuthWsCallbacks {
  personId: string;
  /** Set when this device is trusted for one group only: the server refuses its key for the account. */
  proof?: WsProofCredentials;
  /** Not signed in yet: send no signature, only watch the approval request. */
  watchOnly?: boolean;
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
  onDeviceRevoked?: (kid: string, reason?: string) => void;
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
        if (!cb.proof && !cb.watchOnly && (await hasAccountKey())) {
          const nonce = generateNonce();
          const timestamp = String(Date.now());
          const { signature, kid } = await signAccountRequestWithKid("WS", "/ws", nonce, "", timestamp);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: WS_CLIENT_EVENTS.AUTH_DEVICE,
                personId: cb.personId,
                nonce,
                timestamp,
                signature,
                kid,
              })
            );
          }
        } else if (cb.proof) {
          const nonce = generateNonce();
          const timestamp = String(Date.now());
          const { signature, kid } = await signDeviceRequestWithKid(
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
                type: WS_CLIENT_EVENTS.AUTH_DEVICE,
                personId: cb.personId,
                groupId: cb.proof.groupId,
                nonce,
                timestamp,
                signature,
                kid,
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
            type: WS_CLIENT_EVENTS.WATCH_REQUEST,
            requestId: cb.watchRequestId,
            pollToken: cb.watchPollToken,
          })
        );
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg?.type === WS_SERVER_EVENTS.AUTH_OK && typeof msg.personId === "string") {
          cb.onAuthOk?.(msg.personId);
        } else if (msg?.type === WS_SERVER_EVENTS.QUERY_INVALIDATE && Array.isArray(msg.keys)) {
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
        } else if (msg?.type === WS_SERVER_EVENTS.DEVICE_AUTH_PENDING && Array.isArray(msg.requests)) {
          cb.onPendingApprovals(msg.requests, Boolean(msg.replay));
          for (const req of msg.requests) {
            if (req?._id && ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: WS_CLIENT_EVENTS.DEVICE_AUTH_ACK, requestId: req._id }));
            }
          }
        } else if (msg?.type === WS_SERVER_EVENTS.DEVICE_AUTH_RESOLVED) {
          if (msg.requestId && ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: WS_CLIENT_EVENTS.DEVICE_AUTH_RESOLVED_ACK,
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
          msg?.type === WS_SERVER_EVENTS.ACCOUNT_DELETED ||
          (msg?.type === WS_SERVER_EVENTS.DEVICE_REVOKED && msg?.reason === "account_deleted")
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
        } else if (msg?.type === WS_SERVER_EVENTS.DEVICE_REVOKED && typeof msg.kid === "string") {
          closed = true;
          terminalHandled = true;
          if (reconnectTimer !== null) {
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
          if (msg.requestId && ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: WS_CLIENT_EVENTS.DEVICE_REVOKED_ACK,
                requestId: msg.requestId,
              })
            );
          }
          const revokedKid = msg.kid;
          const reason = typeof msg.reason === "string" ? msg.reason : undefined;
          window.setTimeout(() => {
            cb.onDeviceRevoked?.(revokedKid, reason);
          }, 50);
        } else if (msg?.type === WS_SERVER_EVENTS.GROUP_KICKED && typeof msg.groupId === "string") {
          cb.onGroupKicked?.(msg.groupId);
        } else if (
          msg?.type === WS_SERVER_EVENTS.GROUP_MEMBER_RECOVERY_ISSUED &&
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
        } else if (msg?.type === WS_SERVER_EVENTS.ACCOUNT_RECOVERY_SIGN_IN) {
          useSecurityAlertsStore.getState().addRecoverySignInAlert(cb.personId, msg.deviceLabel);
        } else if (msg?.type === WS_SERVER_EVENTS.ACCOUNT_SECURITY_ALERT) {
          useSecurityAlertsStore
            .getState()
            .addAccountAccessAlert(cb.personId, msg.event, msg.deviceLabel);
        } else if (msg?.type === WS_SERVER_EVENTS.AUTH_ERROR) {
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
