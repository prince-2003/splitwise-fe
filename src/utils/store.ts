import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { api } from "@/api/client";
import type {
  Expense,
  ExpenseCategory,
  Group,
  GroupTokens,
  Person,
  QueuedMutation,
  Settlement,
  ToastMessage,
} from "@/types";

export type NavSection = "dashboard" | "activity" | "friends" | "group";

function inferCategory(description: string): ExpenseCategory {
  const d = description.toLowerCase();
  if (/(grocer|milk|veggie|fruit|blinkit|zepto|instamart|supermarket)/.test(d))
    return "groceries";
  if (/(bill|electric|wifi|internet|water|gas|bescom|recharge|utility)/.test(d))
    return "utilities";
  if (/(cab|uber|ola|auto|taxi|flight|train|bus|metro|petrol|fuel|scooter|bike)/.test(d))
    return "transport";
  if (/(hotel|villa|airbnb|stay|rent|room|hostel|flat)/.test(d))
    return "stay";
  if (/(movie|concert|ticket|club|party|game|netflix)/.test(d))
    return "entertainment";
  if (/(dinner|lunch|breakfast|food|coffee|biryani|pizza|drink|cafe|meal|restaurant)/.test(d))
    return "food";
  return "other";
}

function isNetworkError(err: unknown): boolean {
  if (!navigator.onLine) return true;
  return err instanceof TypeError; // fetch() throws TypeError on network failure
}

interface AppStore {
  currentUser: Person | null;
  people: Person[];
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  tokens: Record<string, GroupTokens>;
  pendingQueue: QueuedMutation[];

  activeNav: NavSection;
  activeGroupId: string | null;
  simplifyDebts: boolean;
  isLoading: boolean;
  isSyncingQueue: boolean;
  isOnline: boolean;
  toasts: ToastMessage[];

  setActiveNav: (nav: NavSection, groupId?: string | null) => void;
  setOnlineStatus: (online: boolean) => void;
  toggleSimplifyDebts: () => void;

  loginUser: (name: string, email: string) => Promise<void>;
  logoutUser: () => void;
  setGroupTokens: (groupId: string, tokens: Partial<GroupTokens>) => void;

  syncAll: () => Promise<void>;
  flushQueue: () => Promise<void>;
  openInviteGroup: (groupId: string, groupSecret?: string, claimToken?: string) => Promise<void>;
  joinGroupViaInvite: (groupId: string, name: string, email: string) => Promise<void>;
  claimGroupIdentity: (groupId: string, member: Person) => Promise<void>;

  addExpense: (payload: {
    groupId: string;
    title: string;
    amount: number;
    paidBy: string;
    splits: { personId: string; share: number }[];
  }) => Promise<void>;

  updateExpense: (
    groupId: string,
    expenseId: string,
    payload: {
      title: string;
      amount: number;
      paidBy: string;
      splits: { personId: string; share: number }[];
    }
  ) => Promise<void>;

  deleteExpense: (groupId: string, expenseId: string) => Promise<void>;

  recordSettlement: (payload: {
    groupId: string;
    from: string;
    to: string;
    amount: number;
    note?: string;
  }) => Promise<void>;

  createGroup: (payload: {
    name: string;
    category: string;
    members: { name: string; email: string }[];
  }) => Promise<string>;

  addFriend: (name: string, email: string) => Promise<void>;
  addMemberToGroup: (groupId: string, name: string, email: string) => Promise<void>;

  pushToast: (message: string, type?: ToastMessage["type"]) => void;
  dismissToast: (id: string) => void;
}

const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      currentUser: null,
      people: [],
      groups: [],
      expenses: [],
      settlements: [],
      tokens: {},
      pendingQueue: [],

      activeNav: "dashboard",
      activeGroupId: null,
      simplifyDebts: true,
      isLoading: false,
      isSyncingQueue: false,
      isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
      toasts: [],

      setActiveNav: (nav, groupId = null) =>
        set({ activeNav: nav, activeGroupId: groupId }),

      setOnlineStatus: (online) => {
        const wasOffline = !get().isOnline;
        set({ isOnline: online });
        if (online && wasOffline) {
          get().pushToast("Back online — syncing changes...", "info");
          get().flushQueue();
        } else if (!online) {
          get().pushToast("You are offline — changes will queue locally", "info");
        }
      },

      toggleSimplifyDebts: () =>
        set((s) => ({ simplifyDebts: !s.simplifyDebts })),

      setGroupTokens: (groupId, patch) =>
        set((s) => {
          const prev = s.tokens[groupId] ?? { groupSecret: "", personToken: "" };
          return {
            tokens: {
              ...s.tokens,
              [groupId]: {
                groupSecret: patch.groupSecret ?? prev.groupSecret,
                personToken: patch.personToken ?? prev.personToken,
              },
            },
          };
        }),

      loginUser: async (name, email) => {
        set({ isLoading: true });
        try {
          const u = await api.createOrFindUser(name.trim(), email.trim());
          set({
            currentUser: { id: u._id, name: u.name, email: u.email },
          });
          await get().syncAll();
          get().pushToast(`Signed in as ${u.name}`, "success");
        } catch (err) {
          get().pushToast(
            err instanceof Error ? err.message : "Failed to sign in",
            "error"
          );
          throw err;
        } finally {
          set({ isLoading: false });
        }
      },

      logoutUser: () => {
        set({
          currentUser: null,
          groups: [],
          expenses: [],
          settlements: [],
          pendingQueue: [],
          activeNav: "dashboard",
          activeGroupId: null,
        });
        get().pushToast("Signed out", "info");
      },

      syncAll: async () => {
        const user = get().currentUser;
        if (!user || !navigator.onLine) return;

        // Always flush pending offline mutations before pulling fresh server state
        if (get().pendingQueue.length > 0) {
          await get().flushQueue();
        }

        set({ isLoading: true });
        try {
          const [rawGroups, rawPeople] = await Promise.all([
            api.getUserGroups(user.id),
            api.getAllPeople().catch(() => []),
          ]);

          const peopleMap = new Map<string, Person>();
          for (const p of rawPeople) {
            peopleMap.set(p._id, { id: p._id, name: p.name, email: p.email });
          }

          const groups: Group[] = rawGroups.map((g) => {
            for (const m of g.members) {
              if (!peopleMap.has(m._id)) {
                peopleMap.set(m._id, {
                  id: m._id,
                  name: m.name,
                  email: m.email || "",
                });
              }
            }
            return {
              id: g._id,
              name: g.name,
              category: g.category || "trip",
              memberIds: g.members.map((m) => m._id),
              createdAt: g.createdAt,
            };
          });

          const groupDetails = await Promise.all(
            groups.map(async (g) => {
              const [rawExps, rawHist] = await Promise.all([
                api.getGroupExpenses(g.id).catch(() => []),
                api.getSettlementHistory(g.id).catch(() => []),
              ]);
              return { groupId: g.id, rawExps, rawHist };
            })
          );

          const expenses: Expense[] = [];
          const settlements: Settlement[] = [];

          for (const { groupId, rawExps, rawHist } of groupDetails) {
            for (const e of rawExps) {
              if (e.paid_by && !peopleMap.has(e.paid_by._id)) {
                peopleMap.set(e.paid_by._id, {
                  id: e.paid_by._id,
                  name: e.paid_by.name,
                  email: e.paid_by.email,
                });
              }
              expenses.push({
                id: e._id,
                groupId,
                title: e.description,
                amount: e.amount,
                paidBy: e.paid_by?._id ?? "",
                date: (e.createdAt || new Date().toISOString()).slice(0, 10),
                category: inferCategory(e.description),
                splitMethod: "exact",
                splits: e.split_details.map((s) => ({
                  personId: s.id,
                  name: s.name,
                  share: s.share,
                })),
                createdAt: e.createdAt,
              });
            }

            for (const st of rawHist) {
              settlements.push({
                id: st._id,
                groupId,
                from: st.from?._id ?? "",
                to: st.to?._id ?? "",
                amount: st.amount,
                date: (st.settledAt || new Date().toISOString()).slice(0, 10),
                note: st.note,
              });
            }
          }

          set({
            people: Array.from(peopleMap.values()),
            groups,
            expenses,
            settlements,
          });
        } catch (err) {
          if (!isNetworkError(err)) {
            get().pushToast(
              err instanceof Error ? err.message : "Failed to sync data",
              "error"
            );
          }
        } finally {
          set({ isLoading: false });
        }
      },

      flushQueue: async () => {
        if (get().isSyncingQueue || !navigator.onLine) return;
        const queue = [...get().pendingQueue];
        if (queue.length === 0) return;

        set({ isSyncingQueue: true });
        // Maps offline temp expense IDs -> real MongoDB _ids created during this flush
        const tempIdMap: Record<string, string> = {};
        let syncedCount = 0;

        try {
          for (const item of queue) {
            const t = get().tokens[item.groupId];
            if (!t?.groupSecret || !t?.personToken) {
              // Cannot replay without tokens; drop or stop
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              continue;
            }

            try {
              if (item.type === "ADD_EXPENSE") {
                const created: any = await api.addExpense(
                  item.groupId,
                  item.payload,
                  t.groupSecret,
                  t.personToken,
                  (next) => get().setGroupTokens(item.groupId, { personToken: next })
                );
                if (created?._id) {
                  tempIdMap[item.tempId] = created._id;
                }
              } else if (item.type === "UPDATE_EXPENSE") {
                const realId = tempIdMap[item.expenseId] ?? item.expenseId;
                await api.updateExpense(
                  item.groupId,
                  realId,
                  item.payload,
                  t.groupSecret,
                  t.personToken,
                  (next) => get().setGroupTokens(item.groupId, { personToken: next })
                );
              } else if (item.type === "DELETE_EXPENSE") {
                const realId = tempIdMap[item.expenseId] ?? item.expenseId;
                await api.deleteExpense(
                  item.groupId,
                  realId,
                  t.groupSecret,
                  t.personToken,
                  (next) => get().setGroupTokens(item.groupId, { personToken: next })
                );
              } else if (item.type === "RECORD_SETTLEMENT") {
                await api.recordSettlement(
                  item.groupId,
                  item.payload,
                  t.groupSecret,
                  t.personToken,
                  (next) => get().setGroupTokens(item.groupId, { personToken: next })
                );
              }

              // Remove successfully synced item from queue
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              syncedCount++;
            } catch (err) {
              if (isNetworkError(err)) {
                // Stop flushing if we lost connection again; keep remaining items queued
                break;
              }
              // Non-network error (e.g. validation/404): drop bad item and notify
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              get().pushToast(
                err instanceof Error ? `Sync skipped: ${err.message}` : "Sync error",
                "error"
              );
            }
          }

          if (syncedCount > 0) {
            get().pushToast(
              `Synced ${syncedCount} offline ${syncedCount === 1 ? "change" : "changes"}`,
              "success"
            );
            // Pull clean server state
            set({ isSyncingQueue: false });
            await get().syncAll();
          }
        } finally {
          set({ isSyncingQueue: false });
        }
      },

      openInviteGroup: async (groupId, groupSecret, claimToken) => {
        if (groupSecret) {
          get().setGroupTokens(groupId, { groupSecret });
        }
        if (!navigator.onLine) {
          set({ activeNav: "group", activeGroupId: groupId });
          return;
        }
        set({ isLoading: true });
        try {
          const activeSecret = groupSecret || get().tokens[groupId]?.groupSecret;
          if (claimToken && activeSecret) {
            try {
              const claimed = await api.claimMemberToken(groupId, claimToken, activeSecret);
              get().setGroupTokens(groupId, { personToken: claimed.personToken });
              get().pushToast("Private session token claimed", "success");
            } catch (err) {
              get().pushToast(
                err instanceof Error ? err.message : "Invite token already claimed or invalid",
                "error"
              );
            }
          }

          const [g, rawExps, rawHist] = await Promise.all([
            api.getGroup(groupId),
            api.getGroupExpenses(groupId).catch(() => []),
            api.getSettlementHistory(groupId).catch(() => []),
          ]);

          set((s) => {
            const peopleMap = new Map(s.people.map((p) => [p.id, p]));
            for (const m of g.members) {
              const existing = peopleMap.get(m._id);
              peopleMap.set(m._id, {
                id: m._id,
                name: m.name,
                email: m.email || existing?.email || "",
              });
            }

            const newGroup: Group = {
              id: g._id,
              name: g.name,
              category: g.category || "trip",
              memberIds: g.members.map((m) => m._id),
              createdAt: g.createdAt,
            };

            const otherGroups = s.groups.filter((x) => x.id !== g._id);
            const otherExps = s.expenses.filter((x) => x.groupId !== g._id);
            const otherSets = s.settlements.filter((x) => x.groupId !== g._id);

            const mappedExps: Expense[] = rawExps.map((e) => ({
              id: e._id,
              groupId: g._id,
              title: e.description,
              amount: e.amount,
              paidBy: e.paid_by?._id ?? "",
              date: (e.createdAt || new Date().toISOString()).slice(0, 10),
              category: inferCategory(e.description),
              splitMethod: "exact",
              splits: e.split_details.map((sp) => ({
                personId: sp.id,
                name: sp.name,
                share: sp.share,
              })),
              createdAt: e.createdAt,
            }));

            const mappedSets: Settlement[] = rawHist.map((st) => ({
              id: st._id,
              groupId: g._id,
              from: st.from?._id ?? "",
              to: st.to?._id ?? "",
              amount: st.amount,
              date: (st.settledAt || new Date().toISOString()).slice(0, 10),
              note: st.note,
            }));

            return {
              people: Array.from(peopleMap.values()),
              groups: [...otherGroups, newGroup],
              expenses: [...mappedExps, ...otherExps],
              settlements: [...mappedSets, ...otherSets],
              activeNav: "group",
              activeGroupId: g._id,
            };
          });
        } catch (err) {
          if (!isNetworkError(err)) {
            get().pushToast(
              err instanceof Error ? err.message : "Could not load group",
              "error"
            );
          }
        } finally {
          set({ isLoading: false });
        }
      },

      joinGroupViaInvite: async (groupId, name, email) => {
        const secret = get().tokens[groupId]?.groupSecret;
        if (!secret) {
          throw new Error("Missing group secret. Please use the full invite link.");
        }
        const user = await api.createOrFindUser(name.trim(), email.trim());
        set({ currentUser: { id: user._id, name: user.name, email: user.email } });

        const res = await api.addMemberToGroup(
          groupId,
          { name: user.name, email: user.email },
          secret
        );
        if (res.claimToken) {
          const claimed = await api.claimMemberToken(groupId, res.claimToken, secret);
          get().setGroupTokens(groupId, { personToken: claimed.personToken });
        }
        await get().openInviteGroup(groupId, secret);
        get().pushToast(`Joined group as ${user.name}`, "success");
      },

      claimGroupIdentity: async (groupId, member) => {
        set({ currentUser: member });
        const secret = get().tokens[groupId]?.groupSecret;
        if (secret && member.email && !get().tokens[groupId]?.personToken) {
          try {
            const res = await api.addMemberToGroup(
              groupId,
              { name: member.name, email: member.email },
              secret
            );
            if (res.claimToken) {
              const claimed = await api.claimMemberToken(groupId, res.claimToken, secret);
              get().setGroupTokens(groupId, { personToken: claimed.personToken });
            }
          } catch {
            // Already claimed
          }
        }
        get().pushToast(`Acting as ${member.name}`, "success");
      },

      addExpense: async ({ groupId, title, amount, paidBy, splits }) => {
        const t = get().tokens[groupId];
        if (!t?.groupSecret || !t?.personToken) {
          get().pushToast(
            "Join the group via its invite link to get your personal token before adding expenses.",
            "error"
          );
          throw new Error("Missing groupSecret or personToken");
        }

        const apiPayload = {
          description: title,
          amount,
          paid_by: paidBy,
          split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        };

        const queueOffline = () => {
          const tempId = uid("offline_exp");
          const optimistic: Expense = {
            id: tempId,
            groupId,
            title,
            amount,
            paidBy,
            date: new Date().toISOString().slice(0, 10),
            category: inferCategory(title),
            splitMethod: "exact",
            splits: splits.map((s) => ({
              personId: s.personId,
              name: get().people.find((p) => p.id === s.personId)?.name,
              share: s.share,
            })),
            createdAt: new Date().toISOString(),
          };
          set((s) => ({
            expenses: [optimistic, ...s.expenses],
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                type: "ADD_EXPENSE",
                tempId,
                groupId,
                payload: apiPayload,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Saved offline — will sync when online", "info");
        };

        if (!navigator.onLine) {
          queueOffline();
          return;
        }

        try {
          await api.addExpense(
            groupId,
            apiPayload,
            t.groupSecret,
            t.personToken,
            (nextToken) => get().setGroupTokens(groupId, { personToken: nextToken })
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Expense added", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          throw err;
        }
      },

      updateExpense: async (groupId, expenseId, { title, amount, paidBy, splits }) => {
        const t = get().tokens[groupId];
        if (!t?.groupSecret || !t?.personToken) {
          get().pushToast(
            "Only the payer with a verified person token can edit this expense.",
            "error"
          );
          throw new Error("Missing groupSecret or personToken");
        }

        const apiPayload = {
          description: title,
          amount,
          paid_by: paidBy,
          split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        };

        const queueOffline = () => {
          set((s) => ({
            expenses: s.expenses.map((e) =>
              e.id === expenseId
                ? {
                    ...e,
                    title,
                    amount,
                    paidBy,
                    category: inferCategory(title),
                    splits: splits.map((sp) => ({
                      personId: sp.personId,
                      name: s.people.find((p) => p.id === sp.personId)?.name,
                      share: sp.share,
                    })),
                  }
                : e
            ),
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                type: "UPDATE_EXPENSE",
                groupId,
                expenseId,
                payload: apiPayload,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Edit saved offline — will sync when online", "info");
        };

        if (!navigator.onLine || expenseId.startsWith("offline_")) {
          queueOffline();
          return;
        }

        try {
          await api.updateExpense(
            groupId,
            expenseId,
            apiPayload,
            t.groupSecret,
            t.personToken,
            (nextToken) => get().setGroupTokens(groupId, { personToken: nextToken })
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Expense updated", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          throw err;
        }
      },

      deleteExpense: async (groupId, expenseId) => {
        const t = get().tokens[groupId];
        if (!t?.groupSecret || !t?.personToken) {
          get().pushToast(
            "Only the payer with a verified person token can delete this expense.",
            "error"
          );
          return;
        }

        const queueOffline = () => {
          set((s) => {
            // If deleting an expense that was only created offline, remove its pending ADD/UPDATE instead
            if (expenseId.startsWith("offline_")) {
              return {
                expenses: s.expenses.filter((e) => e.id !== expenseId),
                pendingQueue: s.pendingQueue.filter(
                  (q) =>
                    !(
                      (q.type === "ADD_EXPENSE" && q.tempId === expenseId) ||
                      (q.type === "UPDATE_EXPENSE" && q.expenseId === expenseId)
                    )
                ),
              };
            }
            return {
              expenses: s.expenses.filter((e) => e.id !== expenseId),
              pendingQueue: [
                ...s.pendingQueue,
                {
                  id: uid("q"),
                  type: "DELETE_EXPENSE",
                  groupId,
                  expenseId,
                  createdAt: new Date().toISOString(),
                },
              ],
            };
          });
          get().pushToast("Deleted offline — will sync when online", "info");
        };

        if (!navigator.onLine || expenseId.startsWith("offline_")) {
          queueOffline();
          return;
        }

        try {
          await api.deleteExpense(
            groupId,
            expenseId,
            t.groupSecret,
            t.personToken,
            (nextToken) => get().setGroupTokens(groupId, { personToken: nextToken })
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Expense deleted", "info");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          get().pushToast(
            err instanceof Error ? err.message : "Failed to delete expense",
            "error"
          );
        }
      },

      recordSettlement: async ({ groupId, from, to, amount, note }) => {
        const t = get().tokens[groupId];
        if (!t?.groupSecret || !t?.personToken) {
          get().pushToast(
            "Missing person token. Claim your identity in the group first.",
            "error"
          );
          throw new Error("Missing tokens");
        }

        const queueOffline = () => {
          const tempId = uid("offline_stl");
          set((s) => ({
            settlements: [
              {
                id: tempId,
                groupId,
                from,
                to,
                amount,
                date: new Date().toISOString().slice(0, 10),
                note,
              },
              ...s.settlements,
            ],
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                type: "RECORD_SETTLEMENT",
                tempId,
                groupId,
                payload: { to, amount, note },
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Settlement saved offline — will sync when online", "info");
        };

        if (!navigator.onLine) {
          queueOffline();
          return;
        }

        try {
          await api.recordSettlement(
            groupId,
            { to, amount, note },
            t.groupSecret,
            t.personToken,
            (nextToken) => get().setGroupTokens(groupId, { personToken: nextToken })
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Marked as settled", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          throw err;
        }
      },

      createGroup: async ({ name, category, members }) => {
        const res = await api.createGroup({ name, category, members });
        const groupId = res.group._id;
        const userId = get().currentUser?.id;

        get().setGroupTokens(groupId, { groupSecret: res.groupSecret });

        const myClaim = userId ? res.claimTokens[userId] : undefined;
        if (myClaim) {
          const claimed = await api.claimMemberToken(groupId, myClaim, res.groupSecret);
          get().setGroupTokens(groupId, { personToken: claimed.personToken });
        }

        await get().syncAll();
        set({ activeNav: "group", activeGroupId: groupId });
        get().pushToast(`Group "${name}" created`, "success");
        return groupId;
      },

      addFriend: async (name, email) => {
        const p = await api.createOrFindUser(name.trim(), email.trim());
        set((s) => {
          if (s.people.some((x) => x.id === p._id)) return s;
          return {
            people: [...s.people, { id: p._id, name: p.name, email: p.email }],
          };
        });
        get().pushToast(`${p.name} added`, "success");
      },

      addMemberToGroup: async (groupId, name, email) => {
        const secret = get().tokens[groupId]?.groupSecret;
        if (!secret) {
          get().pushToast("Missing group secret to add member.", "error");
          throw new Error("Missing group secret");
        }
        await api.addMemberToGroup(groupId, { name: name.trim(), email: email.trim() }, secret);
        await get().openInviteGroup(groupId, secret);
        get().pushToast(`${name} added to group`, "success");
      },

      pushToast: (message, type = "success") => {
        const id = uid("toast");
        set((s) => ({ toasts: [...s.toasts, { id, message, type }] }));
        setTimeout(() => {
          get().dismissToast(id);
        }, 3200);
      },

      dismissToast: (id) =>
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: "splitr-backend-v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        currentUser: state.currentUser,
        people: state.people,
        groups: state.groups,
        expenses: state.expenses,
        settlements: state.settlements,
        tokens: state.tokens,
        pendingQueue: state.pendingQueue,
        simplifyDebts: state.simplifyDebts,
      }),
    }
  )
);
