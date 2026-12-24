import { afterEach, expect, it, vi } from "vitest";
import * as http from "@/lib/api/http";
import { nudgesApi } from "@/lib/api/nudges";

vi.mock("@/lib/api/http", async (load) => ({
  ...(await load<typeof http>()),
  buildSignedAccountHeaders: async () => ({}),
  fetch: vi.fn(),
}));
afterEach(() => vi.clearAllMocks());

const reply = (body: unknown) =>
  vi.mocked(http.fetch).mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));

it("reads expense notices next to reminders, and still works with a server that has none", async () => {
  reply({ nudges: [{ _id: "r1" }], notices: [{ _id: "n1", kind: "expense_added" }] });
  expect((await nudgesApi.listMyNudges("u1", "n")).map((n) => n._id)).toEqual(["r1", "n1"]);
  reply({ nudges: [{ _id: "r1" }] });
  expect((await nudgesApi.listMyNudges("u1", "n")).map((n) => n._id)).toEqual(["r1"]);
});
