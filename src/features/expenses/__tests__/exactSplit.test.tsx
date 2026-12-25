import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/store";
import { ExpenseFormModal } from "@/features/expenses/ExpenseFormModal";

const mockData = vi.hoisted(() => ({
  groups: [{ id: "g1", name: "Goa", category: "trip", memberIds: ["u1", "u2", "u3", "u4"] }],
  people: ["Asha", "Bala", "Chitra", "Dev"].map((name, i) => ({
    id: `u${i + 1}`,
    name,
    email: `${name}@example.com`,
  })),
}));

vi.mock("@/lib/useSplitrData", () => ({
  useAccountKeyReady: () => true,
  useSharedSplitrData: () => ({
    groups: mockData.groups,
    people: mockData.people,
    expenses: [],
    settlements: [],
    groupErrors: {},
  }),
}));

const field = (name: string) =>
  screen.getByLabelText(`Exact amount for ${name}`) as HTMLInputElement;
const type = (name: string, value: string) =>
  fireEvent.change(field(name), { target: { value } });
const amounts = () => ["Asha", "Bala", "Chitra", "Dev"].map((n) => field(n).value);

describe("exact split fills in the amounts nobody typed", () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Asha", email: "asha@example.com" },
      accountKeyTrusted: true,
      tokens: {
        g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
      activeGroupId: "g1",
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ExpenseFormModal isOpen onClose={() => {}} />
      </QueryClientProvider>
    );
    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: /exact/i }));
  });

  it("locks what you type and shares the rest among the others", () => {
    type("Asha", "400");
    expect(amounts()).toEqual(["400", "200.00", "200.00", "200.00"]);
    type("Bala", "100");
    expect(amounts()).toEqual(["400", "100", "250.00", "250.00"]);
    type("Chitra", "300");
    expect(amounts()).toEqual(["400", "100", "300", "200.00"]);
    type("Asha", "350");
    expect(amounts()).toEqual(["350", "100", "300", "250.00"]);
  });

  it("keeps typed amounts when the total changes", () => {
    type("Asha", "400");
    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), { target: { value: "1300" } });
    expect(amounts()).toEqual(["400", "300.00", "300.00", "300.00"]);
  });

  it("lets a cleared field be retyped, then fills it again on leaving", () => {
    type("Asha", "400");
    type("Bala", "100");
    type("Chitra", "300");
    type("Dev", "150");
    expect(screen.getByText(/remaining/i)).toBeInTheDocument();
    type("Bala", "");
    expect(field("Bala").value).toBe("");
    fireEvent.blur(field("Bala"));
    expect(amounts()).toEqual(["400", "150.00", "300", "150"]);
  });

  it("fills in the percentages nobody typed, the same way", () => {
    fireEvent.click(screen.getByRole("button", { name: /percent/i }));
    const pct = (n: string) => screen.getByLabelText(`Percentage for ${n}`) as HTMLInputElement;
    const all = () => ["Asha", "Bala", "Chitra", "Dev"].map((n) => pct(n).value);
    fireEvent.change(pct("Asha"), { target: { value: "40" } });
    expect(all()).toEqual(["40", "20.00", "20.00", "20.00"]);
    fireEvent.change(pct("Bala"), { target: { value: "30" } });
    expect(all()).toEqual(["40", "30", "15.00", "15.00"]);
    fireEvent.change(pct("Bala"), { target: { value: "" } });
    expect(pct("Bala").value).toBe("");
    fireEvent.blur(pct("Bala"));
    expect(all()).toEqual(["40", "20.00", "20.00", "20.00"]);
  });

  it("names the dropdowns with the chosen value and makes each box focus its input", () => {
    expect(screen.getByRole("button", { name: "Group: Goa" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Paid by: Asha (You)" })).toBeInTheDocument();
    expect(field("Asha").closest("label")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /percent/i }));
    expect(screen.getByLabelText("Percentage for Asha").closest("label")).not.toBeNull();
  });
});
