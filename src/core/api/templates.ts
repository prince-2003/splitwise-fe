import type { ExpenseCategory, SplitMethod, TemplateCadence } from "@/core/types";
import { BASE, fetch, buildSignedGroupHeaders, handleJson } from "@/core/api/http";
import type { RawRecurringTemplate } from "@/core/api/types";

export const templatesApi = {
  // Recurring Group Templates
  async getGroupTemplates(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/templates`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "GET",
      headers,
      cache: "no-store",
    });
    const data = await handleJson<
      RawRecurringTemplate[] | { items?: RawRecurringTemplate[]; templates?: RawRecurringTemplate[] } | null
    >(res);
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.templates)) return data.templates;
    return [];
  },

  async createGroupTemplate(
    groupId: string,
    payload: {
      title: string;
      amount: number;
      category?: ExpenseCategory;
      notes?: string;
      splitMethod: SplitMethod;
      split_details: { id: string; share: number }[];
      cadence: TemplateCadence;
      dayOfMonth?: number;
      nextDueDate?: string;
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/templates`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<RawRecurringTemplate>(res);
  },

  async updateGroupTemplate(
    groupId: string,
    templateId: string,
    action: "advance" | "pause" | "resume",
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/templates/${templateId}`;
    const bodyString = JSON.stringify({ action });
    const headers = await buildSignedGroupHeaders(
      groupId,
      "PATCH",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PATCH",
      headers,
      body: bodyString,
    });
    return handleJson<RawRecurringTemplate>(res);
  },

  async deleteGroupTemplate(
    groupId: string,
    templateId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/templates/${templateId}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
    });
    return handleJson<void>(res);
  },

};
