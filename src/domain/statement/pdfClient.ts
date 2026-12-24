import type { RenderResponse } from "@/domain/statement/renderRequest";
import type { GroupStatement } from "@/domain/statement/statementModel";

const RENDER_TIMEOUT_MS = 20_000;
const IDLE_TERMINATE_MS = 30_000;

interface Pending {
  resolve: (bytes: Uint8Array) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let worker: Worker | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function clearIdle(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
}

function stopWorker(): void {
  clearIdle();
  worker?.terminate();
  worker = null;
}

function failAll(err: Error): void {
  for (const [id, p] of pending) {
    clearTimeout(p.timer);
    p.reject(err);
    pending.delete(id);
  }
}

function scheduleIdle(): void {
  clearIdle();
  if (pending.size > 0) return;
  idleTimer = setTimeout(stopWorker, IDLE_TERMINATE_MS);
}

function getWorker(): Worker {
  if (worker) return worker;
  if (typeof Worker === "undefined") throw new Error("Workers unavailable");
  const w = new Worker(new URL("./statementPdf.worker.ts", import.meta.url), {
    type: "module",
  });
  w.onmessage = (event: MessageEvent<RenderResponse>) => {
    const msg = event.data;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(new Uint8Array(msg.bytes));
    else p.reject(new Error(msg.error));
    scheduleIdle();
  };
  const onFatal = () => {
    // A crashed/blocked worker is discarded; callers fall back to the main thread.
    if (worker === w) stopWorker();
    failAll(new Error("Statement worker failed"));
  };
  w.onerror = onFatal;
  w.onmessageerror = onFatal;
  worker = w;
  return w;
}

function renderInWorker(statement: GroupStatement): Promise<Uint8Array> {
  const w = getWorker();
  clearIdle();
  const id = nextId++;
  return new Promise<Uint8Array>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      // The worker may be wedged; drop it so the next call starts fresh.
      stopWorker();
      reject(new Error("Statement worker timed out"));
    }, RENDER_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    try {
      w.postMessage({ id, statement });
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      stopWorker();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

async function renderOnMainThread(statement: GroupStatement): Promise<Uint8Array> {
  const { renderStatementPdf } = await import("@/domain/statement/statementPdf");
  return renderStatementPdf(statement);
}

/**
 * Renders the statement PDF in a Web Worker so the UI never blocks. Falls back
 * to the (also fast) main-thread renderer when workers are unavailable or fail.
 */
export async function renderStatementInWorker(
  statement: GroupStatement
): Promise<Uint8Array> {
  try {
    return await renderInWorker(statement);
  } catch {
    return renderOnMainThread(statement);
  }
}

/** Test hook: drop the worker and any pending state. */
export function disposeStatementWorker(): void {
  stopWorker();
  failAll(new Error("Statement worker disposed"));
}
