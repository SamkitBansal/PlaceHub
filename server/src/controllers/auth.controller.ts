import type { Request, Response } from "express";
import { CodeChallengeMethod } from "google-auth-library";
import { oauthClient, signInGoogle } from "../services/auth.service";
import { AppError, asyncHandler } from "../middleware/error.middleware";
import type { AuthRequest } from "../middleware/auth.middleware";
import prisma from "../config/db";
import { env } from "../config/env";
import { cookieOptions, SESSION_COOKIE } from "../utils/session";
import { createOAuthAttempt, matchesState } from "../utils/oauth";

const STATE_COOKIE = "oauth_state";
const VERIFIER_COOKIE = "oauth_verifier";
const attemptOptions = { ...cookieOptions, maxAge: 600_000 };
const loginError = (res: Response, reason: string) => res.redirect(`${env.clientUrl}/login?error=${reason}`);

export function start(_req: Request, res: Response) {
    const { state, verifier, challenge } = createOAuthAttempt();
    res.cookie(STATE_COOKIE, state, attemptOptions);
    res.cookie(VERIFIER_COOKIE, verifier, attemptOptions);
    res.redirect(oauthClient.generateAuthUrl({
        scope: ["openid", "email", "profile"], state,
        code_challenge: challenge, code_challenge_method: CodeChallengeMethod.S256,
        include_granted_scopes: false
    }));
}

export const callback = asyncHandler(async (req, res) => {
    const state = req.cookies?.[STATE_COOKIE];
    const verifier = req.cookies?.[VERIFIER_COOKIE];
    res.clearCookie(STATE_COOKIE, cookieOptions);
    res.clearCookie(VERIFIER_COOKIE, cookieOptions);
    if (!matchesState(state, req.query.state)) return loginError(res, "invalid_state");
    if (req.query.error) return loginError(res, req.query.error === "access_denied" ? "cancelled" : "google_failed");
    if (typeof req.query.code !== "string" || !req.query.code ||
        typeof verifier !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(verifier)) {
        return loginError(res, "invalid_callback");
    }
    try {
        const { token } = await signInGoogle(req.query.code, verifier);
        res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: env.jwtExpiresInSeconds * 1000 });
        return res.redirect(`${env.clientUrl}/dashboard`);
    } catch (error) {
        // Do not log provider tokens, authorization codes, or raw errors.
        console.warn("Google sign-in did not complete", error instanceof AppError ? error.status : 500);
        return loginError(res, "google_failed");
    }
});

export const me = asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: (req as AuthRequest).userId },
        select: { id: true, name: true, email: true, avatar: true }
    });
    res.set("Cache-Control", "no-store");
    if (!user) {
        res.clearCookie(SESSION_COOKIE, cookieOptions);
        throw new AppError(401, "User not found");
    }
    res.json({ success: true, user });
});

export function logout(req: Request, res: Response) {
    // A browser cross-origin POST has an Origin header; reject untrusted origins.
    if (req.get("origin") !== env.clientUrl) throw new AppError(403, "Untrusted request origin");
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.json({ success: true });
}
