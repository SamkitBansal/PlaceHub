import axios from "axios";

import { api } from "./api/client";

export type User = { id: string; name: string; email: string; avatar: string | null };
export async function getCurrentUser(): Promise<User | null> {
    try {
        const { data } = await api.get<{user: User}>("/auth/me");
        return data.user;
    } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 401) return null;
        throw error;
    }
}
