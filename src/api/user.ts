export async function createUser(email: string, name: string): Promise<Response> {
    return await fetch(`${import.meta.env.VITE_API_URL}/users`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, name }),
    });
}



