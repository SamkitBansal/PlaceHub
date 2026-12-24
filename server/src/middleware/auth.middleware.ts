import type { NextFunction, Request, Response } from "express";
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
