import { OAuth2Client } from "google-auth-library";
import { env } from "./env";
import { AppError } from "../middleware/error.middleware";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

export function getGmailConfig() {
    const redirectUri = process.env.GMAIL_REDIRECT_URI;
    const key = process.env.GMAIL_TOKEN_KEY;
    if (!redirectUri || !key) return null;
    let url: URL;
    try { url = new URL(redirectUri); } catch { throw new AppError(503, "Configure a valid Gmail callback URL."); }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.pathname !== "/api/gmail/callback" || url.search || url.hash ||
        (env.production && url.protocol !== "https:")) {
        throw new AppError(503, "Configure a valid Gmail callback URL.");
    }
    if (!/^[0-9a-f]{64}$/i.test(key)) throw new AppError(503, "GMAIL_TOKEN_KEY must contain 64 hex characters.");
    const clientId = process.env.GMAIL_CLIENT_ID;
    const clientSecret = process.env.GMAIL_CLIENT_SECRET;
    if (Boolean(clientId) !== Boolean(clientSecret)) throw new AppError(503, "Configure both optional Gmail OAuth credentials.");
    return { redirectUri, key: Buffer.from(key, "hex"), clientId: clientId || env.googleClientId, clientSecret: clientSecret || env.googleClientSecret };
}

export function requireGmailConfig() {
    const config = getGmailConfig();
    if (!config) throw new AppError(503, "Gmail is not configured. Set GMAIL_REDIRECT_URI and GMAIL_TOKEN_KEY.");
    return config;
}

export function createGmailClient() {
    const config = requireGmailConfig();
    return new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
}
