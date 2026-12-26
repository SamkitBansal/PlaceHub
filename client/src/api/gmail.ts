import { api } from "./client";
import type { GmailStatus, EmailPage, SyncResult } from "../types/email";

export async function connectGmail() {
    const { data } = await api.post<{url: string}>("/gmail/connect");
    return data.url;
}
export async function getGmailStatus(): Promise<GmailStatus> {
    const { data } = await api.get<GmailStatus>("/gmail/status");
    return data;
}
export async function syncEmails(): Promise<SyncResult> {
    const { data } = await api.post<SyncResult>("/gmail/sync");
    return data;
}
export async function getEmails(page: number): Promise<EmailPage> {
    const { data } = await api.get<EmailPage>("/gmail/emails", { params: { page } });
    return data;
}
export async function disconnectGmail() {
    await api.delete("/gmail/disconnect");
}
export const gmailQueryKey = (userId: string) => ["gmail", userId] as const;
