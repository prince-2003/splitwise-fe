import type { ExpenseFormData } from "@/components/addExpense";
import type { Group } from "@/components/header";

export async function getGroupExpenses(groupId: string): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/groups/${groupId}/expenses`, {
        method: "GET",
        headers: {
            "Content-Type": "application/json",
        },
    });
}

export async function getGroups(userId: string): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/users/${userId}/groups`, {
        method: "GET",
        headers: {
            "Content-Type": "application/json",
        },
    });
}

export async function createGroup(groupData: Group): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/groups`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(groupData),
    });
}

export async function getGroupExpensesById(groupId: string): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/groups/${groupId}/expenses`, {
        method: "GET",
        headers: {
            "Content-Type": "application/json",
        },
    });
}

export async function getGroupSettlement(groupId: string): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/groups/${groupId}/settlements`, {
        method: "GET",
        headers: {
            "Content-Type": "application/json",
        },
    });
}

export async function addExpenseToGroup(groupId: string, expenseData: ExpenseFormData): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/groups/${groupId}/expenses`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(expenseData),
    });
}

export async function updateExpenseInGroup(groupId: string, expenseId: string, expenseData: ExpenseFormData): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/groups/${groupId}/expenses/${expenseId}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(expenseData),
    });
}