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