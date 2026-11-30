const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:3000";

function buildHeaders(groupSecret?: string, personToken?: string) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (groupSecret) h["x-group-secret"] = groupSecret;
  if (personToken) h["x-person-token"] = personToken;
  return h;
}

async function handleJson<T>(
  res: Response,
  onNextToken?: (nextToken: string) => void
): Promise<T> {
  const nextToken = res.headers.get("x-next-person-token");
  if (nextToken && onNextToken) {
    onNextToken(nextToken);
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Request failed (${res.status})`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  // Users
  async createOrFindUser(name: string, email: string) {
    const res = await fetch(`${BASE}/users`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ name, email }),
    });
    return handleJson<{ _id: string; name: string; email: string }>(res);
  },

  async getAllPeople() {
    const res = await fetch(`${BASE}/users`, { headers: buildHeaders() });
    return handleJson<{ _id: string; name: string; email: string }[]>(res);
  },

  // Groups
  async getUserGroups(userId: string) {
    const res = await fetch(`${BASE}/users/${userId}/groups`, {
      headers: buildHeaders(),
    });
    const data = await handleJson<
      | {
          _id: string;
          name: string;
          category?: string;
          members: { _id: string; name: string; email?: string }[];
          createdAt?: string;
        }[]
      | null
    >(res);
    return data ?? [];
  },

  async getGroup(groupId: string) {
    const res = await fetch(`${BASE}/groups/${groupId}`, {
      headers: buildHeaders(),
    });
    return handleJson<{
      _id: string;
      name: string;
      category?: string;
      members: { _id: string; name: string; email?: string }[];
      createdAt?: string;
    }>(res);
  },

  async createGroup(payload: {
    name: string;
    category: string;
    members: { name: string; email: string }[];
  }) {
    const res = await fetch(`${BASE}/groups`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(payload),
    });
    return handleJson<{
      group: { _id: string; name: string; category: string; members: string[]; createdAt: string };
      groupSecret: string;
      claimTokens: Record<string, string>;
    }>(res);
  },

  async addMemberToGroup(
    groupId: string,
    member: { name: string; email: string },
    groupSecret: string
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/members`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify({ member }),
    });
    return handleJson<{
      group: { _id: string; name: string; category: string; members: { _id: string; name: string }[] };
      claimToken: string | null;
    }>(res);
  },

  async claimMemberToken(
    groupId: string,
    claimToken: string,
    groupSecret: string
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/claim`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify({ claimToken }),
    });
    return handleJson<{ personId: string; personToken: string }>(res);
  },

  // Expenses
  async getGroupExpenses(groupId: string) {
    const res = await fetch(`${BASE}/groups/${groupId}/expenses`, {
      headers: buildHeaders(),
    });
    return handleJson<
      {
        _id: string;
        description: string;
        amount: number;
        paid_by: { _id: string; name: string; email: string };
        split_details: { id: string; name?: string; share: number }[];
        group: string;
        createdAt: string;
      }[]
    >(res);
  },

  async addExpense(
    groupId: string,
    payload: {
      description: string;
      amount: number;
      paid_by: string;
      split_details: { id: string; share: number }[];
    },
    groupSecret: string,
    personToken: string,
    onNextToken?: (nextToken: string) => void
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/expenses`, {
      method: "POST",
      headers: buildHeaders(groupSecret, personToken),
      body: JSON.stringify(payload),
    });
    return handleJson(res, onNextToken);
  },

  async updateExpense(
    groupId: string,
    expenseId: string,
    payload: {
      description: string;
      amount: number;
      paid_by: string;
      split_details: { id: string; share: number }[];
    },
    groupSecret: string,
    personToken: string,
    onNextToken?: (nextToken: string) => void
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/expenses/${expenseId}`, {
      method: "PUT",
      headers: buildHeaders(groupSecret, personToken),
      body: JSON.stringify(payload),
    });
    return handleJson(res, onNextToken);
  },

  async deleteExpense(
    groupId: string,
    expenseId: string,
    groupSecret: string,
    personToken: string,
    onNextToken?: (nextToken: string) => void
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/expenses/${expenseId}`, {
      method: "DELETE",
      headers: buildHeaders(groupSecret, personToken),
    });
    return handleJson<void>(res, onNextToken);
  },

  // Settlements
  async getSettlementHistory(groupId: string) {
    const res = await fetch(`${BASE}/groups/${groupId}/settlements/history`, {
      headers: buildHeaders(),
    });
    return handleJson<
      {
        _id: string;
        from: { _id: string; name: string; email: string };
        to: { _id: string; name: string; email: string };
        amount: number;
        note?: string;
        settledAt: string;
      }[]
    >(res);
  },

  async recordSettlement(
    groupId: string,
    payload: { to: string; amount: number; note?: string },
    groupSecret: string,
    personToken: string,
    onNextToken?: (nextToken: string) => void
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/settlements`, {
      method: "POST",
      headers: buildHeaders(groupSecret, personToken),
      body: JSON.stringify(payload),
    });
    return handleJson(res, onNextToken);
  },
};
