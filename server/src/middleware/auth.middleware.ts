import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { cookieOptions, SESSION_COOKIE, verifySession } from "../utils/session";

export interface AuthRequest extends Request { userId?: string }

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
    res.set("Cache-Control", "no-store");
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== "string" || !token) {
        return res.status(401).json({ success: false, message: "Authentication required" });
    }
    try {
        req.userId = verifySession(token);
    } catch {
        res.clearCookie(SESSION_COOKIE, cookieOptions);
        return res.status(401).json({ success: false, message: "Invalid or expired session" });
    }
    next();
}

// Cookie-authenticated writes must originate from the configured frontend.
export function requireTrustedOrigin(req: Request, res: Response, next: NextFunction) {
    if (req.get("origin") !== env.clientUrl) {
        return res.status(403).json({ success: false, message: "Untrusted request origin" });
    }
    next();
}
