import axios from "axios";

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
    withCredentials: true,
});

export function getErrorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
        if (error.response?.status === 401) return "Your session has expired. Sign in again.";
        const message = error.response?.data?.message;
        const issue = error.response?.data?.errors?.[0];
        if (typeof issue?.message === "string") {
            const field = issue.path?.join(".");
            return field ? `${field}: ${issue.message}` : issue.message;
        }
        if (typeof message === "string") return message;
    }
    return "Could not complete the request. Please try again.";
}
