export type GmailStatus = {
    configured: boolean; connected: boolean; email: string | null;
    lastSyncedAt: string | null; needsReconnect: boolean; hasMore: boolean;
};
export type Email = {
    id: string; gmailMessageId: string; sender: string; subject: string;
    snippet: string; body: string; receivedAt: string;
    processingStatus: EmailProcessingStatus; extraction: ExtractedEmail | null; processingMessage: string | null; processedAt: string | null; applicationId: string | null;
};
export type EmailPage = { emails: Email[]; page: number; pageSize: number; total: number };
export type SyncResult = { scanned: number; relevant: number; inserted: number; skipped: number; hasMore: boolean; lastSyncedAt: string };

export type EmailProcessingStatus = "PENDING" | "PROCESSED" | "REVIEW_REQUIRED" | "IGNORED";
export type ProcessingResult = { id:string; processingStatus:EmailProcessingStatus; processingMessage:string|null; applicationId:string|null };
export type AIStatus = {enabled:boolean;model:string};

export type ExtractedEmail = {relevant:boolean;company:string|null;role:string|null;status:string|null;statusEvidence:string|null;events:{type:string;dateText:string;evidence:string}[]};
