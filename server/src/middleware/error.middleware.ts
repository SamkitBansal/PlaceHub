import type { NextFunction, Request, Response } from "express";
export class AppError extends Error { constructor(public status: number, message: string) { super(message); } }
export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) { return (req: Request, res: Response, next: NextFunction) => { void fn(req,res,next).catch(next); }; }
export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) { const e=error instanceof AppError?error:new AppError(500,"Authentication request failed"); res.status(e.status).json({success:false,message:e.message}); }
