/// <reference lib="webworker" />
import {
  handleRenderRequest,
  type RenderRequest,
  type RenderResponse,
} from "@/domain/statement/renderRequest";

/** Module worker: renders statement PDFs off the main thread. */
const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<RenderRequest>) => {
  const { id } = event.data;
  void handleRenderRequest(event.data).then((result) => {
    const response: RenderResponse = { id, ...result };
    if (result.ok) scope.postMessage(response, [result.bytes]);
    else scope.postMessage(response);
  });
};
