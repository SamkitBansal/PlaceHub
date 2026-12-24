import axios from "axios";

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
    withCredentials: true
});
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
