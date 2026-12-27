import type { NextFunction, Request, Response } from "express";

export class AppError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
    return (req: Request, res: Response, next: NextFunction) => {
        void fn(req, res, next).catch(next);
    };
}

export function errorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
    if (res.headersSent) return next(error);
    if ((error as {code?:string})?.code==="P2002") return res.status(409).json({message:"Duplicate record. Check existing company cards."});
    if (error instanceof AppError) {
        return res.status(error.status).json({ success: false, message: error.message });
    }
    if (error instanceof SyntaxError && "status" in error && error.status === 400) {
        return res.status(400).json({ success: false, message: "Invalid JSON body" });
    }
    if (error && typeof error === "object" && "status" in error && error.status === 413) {
        return res.status(413).json({ success: false, message: "Request body is too large" });
    }
    console.error("Unhandled API error", error instanceof Error ? error.name : "UnknownError");
    return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
}
