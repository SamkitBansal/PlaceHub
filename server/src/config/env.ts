import "dotenv/config";

export function validateEnv() {
    // Accept the previous Codex-generated name during migration.
    const redirect = process.env.GOOGLE_REDIRECT_URI || process.env.GOOGLE_CALLBACK_URL;
    const required = ["DATABASE_URL", "REDIS_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "JWT_SECRET", "CLIENT_URL"];
    const missing = required.filter(key => !process.env[key]?.trim());
    if (!redirect?.trim()) missing.push("GOOGLE_REDIRECT_URI");
    if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
    if (process.env.JWT_SECRET!.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
    for (const [name, value] of [["GOOGLE_REDIRECT_URI", redirect!], ["CLIENT_URL", process.env.CLIENT_URL!]]) {
        const url = new URL(value);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
            throw new Error(`${name} must be an HTTP(S) URL without credentials`);
        }
    }
    const client = new URL(process.env.CLIENT_URL!);
    if (client.pathname !== "/" || client.search || client.hash) throw new Error("CLIENT_URL must be an origin");
    const expiry = process.env.JWT_EXPIRES_IN || "1d";
    const match = /^(\d+)(s|m|h|d)$/.exec(expiry);
    if (!match) throw new Error("JWT_EXPIRES_IN must use a positive duration such as 1d");
    const units: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    const seconds = Number(match[1]) * units[match[2]];
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 7 * 86400) {
        throw new Error("JWT_EXPIRES_IN must be between 1 second and 7 days");
    }
    return {
        clientUrl: client.origin,
        googleClientId: process.env.GOOGLE_CLIENT_ID!,
        googleClientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        googleRedirectUri: redirect!,
        jwtSecret: process.env.JWT_SECRET!,
        jwtExpiresInSeconds: seconds,
        redisUrl: process.env.REDIS_URL!.replace(/^redis:\/\/localhost(?=[:/]|$)/, "redis://127.0.0.1"),
        production: process.env.NODE_ENV === "production"
    };
}

export const env = validateEnv();
