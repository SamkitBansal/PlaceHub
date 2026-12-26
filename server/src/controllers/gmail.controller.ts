import type { AuthRequest } from "../middleware/auth.middleware";
import { AppError, asyncHandler } from "../middleware/error.middleware";
import { prisma } from "../config/db";
import { env } from "../config/env";
import { cookieOptions } from "../utils/session";
import { createOAuthAttempt, matchesState } from "../utils/oauth";
import jwt from "jsonwebtoken";
import * as gmailService from "../services/gmail.service";
import * as emailService from "../services/email.service";

const ATTEMPT = "gmail_oauth_attempt";
const audience = "placehub-gmail-connect";
const options = { ...cookieOptions, maxAge: 600000 };
const resultUrl = (result: string) => `${env.clientUrl}/dashboard?gmail=${result}`;

export const connectGmail = asyncHandler(async (req, res) => {
    const userId = (req as AuthRequest).userId!;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, googleId: true } });
    if (!user?.googleId) throw new AppError(409, "Sign in with Google first.");
    const { state, verifier, challenge } = createOAuthAttempt();
    const url = gmailService.connectGmail(state, challenge, user.email);
    const signed = jwt.sign({ state, verifier }, env.jwtSecret, { algorithm: "HS256", subject: userId, audience, issuer: "placehub", expiresIn: 600 });
    res.cookie(ATTEMPT, signed, options);
    res.json({ url });
});

export const handleGmailCallback = asyncHandler(async (req, res) => {
    const cookie = req.cookies?.[ATTEMPT];
    res.clearCookie(ATTEMPT, cookieOptions);
    const userId = (req as AuthRequest).userId!;
    try {
        const attempt = jwt.verify(cookie || "", env.jwtSecret, { algorithms: ["HS256"], audience, issuer: "placehub", subject: userId });
        if (typeof attempt === "string" || !matchesState(attempt.state, req.query.state) ||
            typeof attempt.verifier !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(attempt.verifier)) {
            return res.redirect(resultUrl("invalid_state"));
        }
        if (req.query.error) return res.redirect(resultUrl("cancelled"));
        if (typeof req.query.code !== "string" || !req.query.code) return res.redirect(resultUrl("failed"));
        try {
            await gmailService.handleGmailCallback(userId, req.query.code, attempt.verifier);
            return res.redirect(resultUrl("connected"));
        } catch (error) {
            return res.redirect(resultUrl(error instanceof AppError && error.status === 403 ? "permission_or_account" : "failed"));
        }
    } catch { return res.redirect(resultUrl("invalid_state")); }
});

export const getGmailStatus = asyncHandler(async (req, res) => {
    res.json(await gmailService.getGmailStatus((req as AuthRequest).userId!));
});
export const syncEmails = asyncHandler(async (req, res) => {
    res.json(await gmailService.syncEmails((req as AuthRequest).userId!));
});
export const getEmails = asyncHandler(async (req, res) => {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new AppError(400, "Invalid page.");
    res.json(await emailService.getEmails((req as AuthRequest).userId!, page));
});
export const disconnectGmail = asyncHandler(async (req, res) => {
    res.clearCookie(ATTEMPT, cookieOptions);
    await gmailService.disconnectGmail((req as AuthRequest).userId!);
    res.json({ success: true });
});
