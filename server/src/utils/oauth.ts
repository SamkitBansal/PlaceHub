import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function createOAuthAttempt() {
    const state = randomBytes(32).toString("hex");
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    return { state, verifier, challenge };
}

export function matchesState(expected: unknown, received: unknown): boolean {
    if (typeof expected !== "string" || typeof received !== "string") return false;
    if (!/^[a-f0-9]{64}$/.test(expected) || !/^[a-f0-9]{64}$/.test(received)) return false;
    return timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}
