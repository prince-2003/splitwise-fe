import type {
  RawExpense,
  RawGroupDetail,
  RawMember,
  RawPaymentNudge,
  RawRecurringTemplate,
  RawSettlementHistoryItem,
  RawUserGroup,
} from "@/lib/api";
import { inferCategory } from "@/store";
import type {
  Expense,
  ExpenseDispute,
  Group,
  PaymentNudge,
  Person,
  RecurringTemplate,
  Settlement,
} from "@/domain/types";

function extractId(
  val?: string | { _id: string; name?: string }
): string | undefined {
  if (!val) return undefined;
  return typeof val === "string" ? val : val._id;
}

function extractName(
  val?: string | { _id: string; name?: string }
): string | undefined {
  if (!val || typeof val === "string") return undefined;
  return val.name;
}

export function mapRawExpense(groupId: string, e: RawExpense): Expense {
  const createdBySource = e.created_by ?? e.createdBy;
  const lastEditedBySource = e.last_edited_by ?? e.lastEditedBy;
  const createdBy = extractId(createdBySource);
  const createdByName = e.createdByName || extractName(createdBySource);
  const lastEditedBy = extractId(lastEditedBySource);
  const disputes: ExpenseDispute[] | undefined = Array.isArray(e.disputes)
    ? e.disputes.map((d) => {
        const actorSource = d.person ?? d.by;
        return {
          by: extractId(actorSource) || "",
          byName: d.byName || extractName(actorSource),
          reason: d.reason,
          createdAt: d.createdAt,
        };
      })
    : undefined;

  return {
    id: e._id,
    groupId,
    title: e.description,
    amount: e.amount,
    paidBy: e.paid_by?._id ?? "",
    ...(createdBy ? { createdBy } : {}),
    ...(createdByName ? { createdByName } : {}),
    ...(lastEditedBy ? { lastEditedBy } : {}),
    date: (e.expenseDate || e.createdAt || new Date().toISOString()).slice(
      0,
      10
    ),
    category: e.category || inferCategory(e.description),
    splitMethod: "exact",
    version: e.version ?? 1,
    splits: e.split_details.map((s) => ({
      personId: s.id,
      name: s.name,
      share: s.share,
    })),
    ...(e.notes ? { notes: e.notes } : {}),
    ...(disputes && disputes.length > 0 ? { disputes } : {}),
    ...(e.kind ? { kind: e.kind } : {}),
    ...(e.source ? { source: e.source } : {}),
    ...mapExpenseConfirmation(e),
    createdAt: e.createdAt,
  };
}

/** Mirrors the server: naming someone else as payer makes the expense wait for them. */
export function optimisticConfirmation(
  paidBy: string | undefined,
  requesterId: string | null | undefined
): Pick<Expense, "status" | "pendingPayerIds"> {
  if (paidBy && requesterId && paidBy !== requesterId) {
    return { status: "pending", pendingPayerIds: [paidBy] };
  }
  return { status: "active", pendingPayerIds: undefined };
}

/** Payer-confirmation fields; legacy rows without a status are active. */
function mapExpenseConfirmation(e: RawExpense): Partial<Expense> {
  const status = e.status === "pending" || e.status === "rejected" ? e.status : "active";
  const rejectedBy = e.rejectedBy ? extractId(e.rejectedBy) : undefined;
  const rejectedByName = e.rejectedBy ? extractName(e.rejectedBy) : undefined;
  return {
    status,
    ...(status === "pending"
      ? { pendingPayerIds: (e.pendingPayerIds ?? []).map((id) => String(id)) }
      : {}),
    ...(status === "rejected" && rejectedBy ? { rejectedBy } : {}),
    ...(status === "rejected" && rejectedByName ? { rejectedByName } : {}),
    ...(status === "rejected" && e.rejectedReason ? { rejectedReason: e.rejectedReason } : {}),
  };
}

export function mapRawNudge(n: RawPaymentNudge): PaymentNudge {
  const groupId = extractId(n.group) || "";
  const groupName = n.groupName || extractName(n.group);
  const from = extractId(n.from) || "";
  const fromName = n.fromName || extractName(n.from);
  const to = extractId(n.to) || "";
  const toName = n.toName || extractName(n.to);
  return {
    id: n._id,
    ...(n.kind ? { kind: n.kind, expenseId: n.expenseId, expenseTitle: n.expenseTitle } : {}),
    groupId,
    ...(groupName ? { groupName } : {}),
    from,
    ...(fromName ? { fromName } : {}),
    to,
    ...(toName ? { toName } : {}),
    amount: n.amount,
    ...(n.message ? { message: n.message } : {}),
    readAt: n.readAt ?? null,
    createdAt: n.createdAt,
  };
}

export function mapRawTemplate(t: RawRecurringTemplate): RecurringTemplate {
  const title = t.title ?? t.description ?? "";
  return {
    id: t._id,
    groupId: t.group,
    title,
    amount: t.amount,
    ...(t.amountPaise !== undefined ? { amountPaise: t.amountPaise } : {}),
    paidBy: extractId(t.paid_by) || extractId(t.createdBy) || "",
    category: t.category || inferCategory(title),
    splitMethod: t.splitMethod ?? "exact",
    splits: Array.isArray(t.split_details)
      ? t.split_details.map((s) => ({
          personId: extractId(s.id) || "",
          share: s.share,
        }))
      : [],
    ...(t.notes ? { notes: t.notes } : {}),
    cadence: t.cadence ?? "monthly",
    dayOfMonth: t.dayOfMonth ?? 1,
    nextDueDate: t.nextDueDate,
    paused: Boolean(t.paused),
    ...(t.createdBy ? { createdBy: t.createdBy } : {}),
    ...(t.createdAt ? { createdAt: t.createdAt } : {}),
  };
}

export function mapRawSettlement(
  groupId: string,
  st: RawSettlementHistoryItem
): Settlement {
  return {
    id: st._id,
    groupId,
    from: st.from?._id ?? "",
    to: st.to?._id ?? "",
    amount: st.amount,
    date: (st.settledAt || new Date().toISOString()).slice(0, 10),
    settledAt: st.settledAt,
    note: st.note,
    // Legacy rows have no status → confirmed (they already moved balances).
    status: st.status ?? "confirmed",
    ...(st.recordedBy ? { recordedBy: String(st.recordedBy) } : {}),
    ...(st.confirmedAt !== undefined ? { confirmedAt: st.confirmedAt } : {}),
    ...(st.respondedBy !== undefined
      ? { respondedBy: st.respondedBy ? String(st.respondedBy) : null }
      : {}),
    ...(st.rejectionReason !== undefined
      ? { rejectionReason: st.rejectionReason }
      : {}),
  };
}

/** Name the server writes onto an anonymized (deleted) account. */
const DELETED_USER_NAME = "Deleted user";

/** A group member as a person, keeping what an earlier record knew. */
export function toPerson(m: RawMember, existing: Person | undefined): Person {
  return {
    id: m._id,
    name: m.name,
    email: m.email || existing?.email || "",
    upiId: m.upiId !== undefined ? m.upiId : existing?.upiId,
    claimed: m.claimed !== undefined ? m.claimed : existing?.claimed,
    // Older servers send no flag; account deletion renames the person to "Deleted user".
    deleted: m.deleted ?? existing?.deleted ?? m.name === DELETED_USER_NAME,
  };
}

/** A group from the list or its detail; both carry the same fields. */
export function toGroup(g: RawUserGroup | RawGroupDetail): Group {
  return {
    id: g._id,
    name: g.name,
    category: g.category || "trip",
    memberIds: g.members.map((m) => m._id),
    owner: g.owner || g.members[0]?._id,
    createdAt: g.createdAt,
    archivedAt: g.archivedAt ?? null,
    ...(g.isDirect !== undefined ? { isDirect: g.isDirect } : {}),
    ...(g.kittyEnabled !== undefined ? { kittyEnabled: g.kittyEnabled } : {}),
    ...(g.kittyHolder !== undefined ? { kittyHolder: g.kittyHolder } : {}),
    ...(g.kittyLog ? { kittyLog: g.kittyLog } : {}),
    ...("emailVerificationRequired" in g && g.emailVerificationRequired
      ? { emailVerificationRequired: true }
      : {}),
  };
}
