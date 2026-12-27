import { Prisma, type GmailConnection } from "@prisma/client";
import { CodeChallengeMethod } from "google-auth-library";
import { z } from "zod";
import { prisma } from "../config/db";
import { createGmailClient, getGmailConfig, GMAIL_SCOPE, requireGmailConfig } from "../config/google";
import { AppError } from "../middleware/error.middleware";
import { encryptToken, decryptToken } from "../utils/encryption";
import { filterEmails, parseEmail, type GmailMessage } from "./email.service";

const activeUsers = new Set<string>();
async function exclusive<T>(userId: string, action: () => Promise<T>) {
    if (activeUsers.has(userId)) throw new AppError(409, "Another Gmail operation is running. Try again shortly.");
    activeUsers.add(userId);
    try { return await action(); } finally { activeUsers.delete(userId); }
}
const context = (userId: string, purpose: string) => `placehub:gmail:${userId}:${purpose}`;
const encrypt = (value: string, userId: string, purpose: string) => encryptToken(value, requireGmailConfig().key, context(userId, purpose));
const decrypt = (value: string, userId: string, purpose: string) => decryptToken(value, requireGmailConfig().key, context(userId, purpose));

export function connectGmail(state: string, challenge: string, email: string) {
    return createGmailClient().generateAuthUrl({
        scope: ["openid", "email", GMAIL_SCOPE],
        state, code_challenge: challenge, code_challenge_method: CodeChallengeMethod.S256,
        access_type: "offline", prompt: "consent select_account", login_hint: email, include_granted_scopes: false
    });
}

export async function handleGmailCallback(userId: string, code: string, verifier: string) {
    return exclusive(userId, async () => {
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { googleId: true } });
        if (!user?.googleId) throw new AppError(409, "Sign in with Google first.");
        const client = createGmailClient();
        const { tokens } = await client.getToken({ code, codeVerifier: verifier });
        if (!tokens.id_token || !tokens.access_token || !tokens.refresh_token || !tokens.expiry_date ||
            tokens.expiry_date <= Date.now()) throw new AppError(400, "Gmail consent did not provide offline access. Try connecting again.");
        const identity = (await client.verifyIdToken({ idToken: tokens.id_token, audience: requireGmailConfig().clientId })).getPayload();
        if (!identity || identity.sub !== user.googleId || !identity.email || identity.email_verified !== true) {
            throw new AppError(403, "Connect the same Google account used to sign in.");
        }
        const scopes = tokens.scope?.split(/\s+/) || (await client.getTokenInfo(tokens.access_token)).scopes;
        if (!scopes.includes(GMAIL_SCOPE)) throw new AppError(403, "Read-only Gmail access was not granted.");
        // Do not accept broader Gmail permissions than requested.
        if (scopes.some(s => s === "https://mail.google.com/" || (s.startsWith("https://www.googleapis.com/auth/gmail.") && s !== GMAIL_SCOPE))) {
            throw new AppError(403, "Only read-only Gmail permission is supported.");
        }
        const data = {
            email: identity.email, accessToken: encrypt(tokens.access_token, userId, "access"),
            refreshToken: encrypt(tokens.refresh_token, userId, "refresh"), expiresAt: new Date(tokens.expiry_date),
            needsReconnect: false, syncPageToken: null, syncQuery: null
        };
        await prisma.gmailConnection.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    });
}

export async function getGmailStatus(userId: string) {
    const configured = Boolean(getGmailConfig());
    const connection = await prisma.gmailConnection.findUnique({ where: { userId },
        select: { email: true, lastSyncedAt: true, needsReconnect: true, syncPageToken: true } });
    return { configured, connected: Boolean(connection), email: connection?.email ?? null,
        lastSyncedAt: connection?.lastSyncedAt ?? null, needsReconnect: connection?.needsReconnect ?? false,
        hasMore: Boolean(connection?.syncPageToken) };
}

const tokenResponse = z.object({ access_token: z.string().min(1), expires_in: z.number().positive(), refresh_token: z.string().min(1).optional() });

async function providerFetch(url: string, init: RequestInit = {}) {
    try { return await fetch(url, { ...init, signal: AbortSignal.timeout(15000), redirect: "error" }); }
    catch { throw new AppError(502, "Google could not be reached. Try again."); }
}

export async function refreshAccessToken(connection: GmailConnection, force = false): Promise<string> {
    const { userId } = connection;
    if (connection.needsReconnect) throw new AppError(409, "Reconnect Gmail to continue.");
    if (!force && connection.expiresAt.getTime() > Date.now() + 60000) {
        return decrypt(connection.accessToken, userId, "access");
    }
    const config = requireGmailConfig();
    const refresh = decrypt(connection.refreshToken, userId, "refresh");
    const response = await providerFetch("https://oauth2.googleapis.com/token", { method: "POST",
        body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: refresh, grant_type: "refresh_token" }) });
    if (!response.ok) {
        const error = await response.json().catch(() => ({})) as { error?: string };
        if (error.error === "invalid_grant") {
            await prisma.gmailConnection.update({ where: { userId }, data: { needsReconnect: true } });
            throw new AppError(409, "Gmail authorization expired or was revoked. Reconnect Gmail.");
        }
        throw new AppError(502, "Gmail token refresh failed. Try again.");
    }
    const result = tokenResponse.safeParse(await response.json());
    if (!result.success) throw new AppError(502, "Google returned an invalid token response.");
    const tokens = result.data;
    const stored = await prisma.gmailConnection.update({ where: { userId }, data: {
        accessToken: encrypt(tokens.access_token, userId, "access"),
        refreshToken: encrypt(tokens.refresh_token || refresh, userId, "refresh"),
        expiresAt: new Date(Date.now() + tokens.expires_in * 1000)
    } });
    Object.assign(connection, stored);
    return tokens.access_token;
}

type MessagePage = { messages?: {id: string}[]; nextPageToken?: string };
const baseUrl = "https://gmail.googleapis.com/gmail/v1/users/me/messages";

async function getGmailResource<T>(url: string, connection: GmailConnection): Promise<T | null> {
    let token = await refreshAccessToken(connection);
    let response = await providerFetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) {
        token = await refreshAccessToken(connection, true);
        response = await providerFetch(url, { headers: { Authorization: `Bearer ${token}` } });
    }
    if (response.status === 404) return null; // Message deleted between listing and fetching.
    if (response.status === 401) {
        await prisma.gmailConnection.update({ where: { userId: connection.userId }, data: { needsReconnect: true } });
        throw new AppError(409, "Gmail authorization is no longer valid. Reconnect Gmail.");
    }
    if (response.status === 429) throw new AppError(429, "Gmail rate limit reached. Try later.");
    if (response.status === 403) throw new AppError(502, "Gmail access denied. Check API configuration, permissions or quota.");
    if (response.status === 400 && connection.syncPageToken && url.includes("pageToken=")) {
        await prisma.gmailConnection.update({ where: { userId: connection.userId }, data: { syncPageToken: null, syncQuery: null } });
        throw new AppError(409, "The Gmail page expired. Sync again to restart the scan safely.");
    }
    if (!response.ok) throw new AppError(502, "Gmail request failed. Try again.");
    return await response.json() as T;
}

// Each request scans at most 25 candidate messages. Checkpoint the same query
// until the scan finishes; a new scan starts from the newest messages.
export async function fetchEmails(connection: GmailConnection) {
    const query = connection.syncQuery || `after:${Math.floor(Date.now() / 1000) - 90 * 86400} {registration registrations register apply applications internship "campus drive" "online test" "coding test" OA shortlist "selected candidates" "final selection" "test link" application interview assessment shortlisted recruitment offer hiring placement candidate "coding challenge" "thank you for applying" "not selected"}`;
    const params = new URLSearchParams({ q: query, maxResults: "25", includeSpamTrash: "false" });
    if (connection.syncPageToken) params.set("pageToken", connection.syncPageToken);
    const page = await getGmailResource<MessagePage>(baseUrl + "?" + params, connection);
    if (!page) throw new AppError(502, "Gmail mailbox was not found.");
    const ids = [...new Set((page.messages || []).map(m => m.id).filter(id => typeof id === "string"))].slice(0, 25);
    const known = await prisma.email.findMany({ where: { userId: connection.userId, gmailMessageId: { in: ids } }, select: { gmailMessageId: true } });
    const knownIds = new Set(known.map(row => row.gmailMessageId));
    const candidates = ids.filter(id => !knownIds.has(id));
    const relevant: NonNullable<ReturnType<typeof parseEmail>>[] = [];
    // Sequential requests avoid concurrent token refreshes. Bounded manual batches.
    for (const id of candidates) {
        const message = await getGmailResource<GmailMessage>(baseUrl + "/" + encodeURIComponent(id) + "?format=full", connection);
        if (!message) continue;
        const parsed = parseEmail(message);
        if (parsed && parsed.gmailMessageId === id && filterEmails(parsed)) relevant.push(parsed);
    }
    return { query, nextPageToken: page.nextPageToken || null, scanned: ids.length, skipped: knownIds.size, relevant };
}

export async function syncEmails(userId: string) {
    return exclusive(userId, async () => {
        const connection = await prisma.gmailConnection.findUnique({ where: { userId } });
        if (!connection) throw new AppError(409, "Connect Gmail first.");
        const batch = await fetchEmails(connection);
        const now = new Date();
        try {
            const [inserted] = await prisma.$transaction([
                prisma.email.createMany({ data: batch.relevant.map(email => ({ ...email, userId })), skipDuplicates: true }),
                prisma.gmailConnection.update({ where: { userId }, data: {
                    lastSyncedAt: now, syncPageToken: batch.nextPageToken, syncQuery: batch.nextPageToken ? batch.query : null
                } })
            ]);
            return { scanned: batch.scanned, relevant: batch.relevant.length, inserted: inserted.count, skipped: batch.skipped,
                hasMore: Boolean(batch.nextPageToken), lastSyncedAt: now };
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2003", "P2025"].includes(error.code)) {
                throw new AppError(409, "Gmail connection changed. Try again.");
            }
            throw error;
        }
    });
}

export async function disconnectGmail(userId: string) {
    return exclusive(userId, async () => {
        const connection = await prisma.gmailConnection.findUnique({ where: { userId } });
        if (!connection) return;
        const refresh = decrypt(connection.refreshToken, userId, "refresh");
        const response = await providerFetch("https://oauth2.googleapis.com/revoke", {
            method: "POST", body: new URLSearchParams({ token: refresh })
        });
        if (!response.ok) {
            const error = await response.json().catch(() => ({})) as { error?: string };
            if (!(response.status === 400 && error.error === "invalid_token")) throw new AppError(502, "Google revocation failed. No local data was deleted. Try again.");
        }
        // Foreign key cascades delete imported emails only; applications remain.
        await prisma.gmailConnection.deleteMany({ where: { userId } });
    });
}
