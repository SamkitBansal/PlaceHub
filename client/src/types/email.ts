export type GmailStatus = {
    configured: boolean; connected: boolean; email: string | null;
    lastSyncedAt: string | null; needsReconnect: boolean; hasMore: boolean;
};
export type Email = {
    id: string; gmailMessageId: string; sender: string; subject: string;
    snippet: string; body: string; receivedAt: string;
};
export type EmailPage = { emails: Email[]; page: number; pageSize: number; total: number };
export type SyncResult = { scanned: number; relevant: number; inserted: number; skipped: number; hasMore: boolean; lastSyncedAt: string };
