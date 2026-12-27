import { AppError, asyncHandler } from "../middleware/error.middleware";
import type { AuthRequest } from "../middleware/auth.middleware";
import * as service from "../services/extraction.service";

export const getAIStatus = asyncHandler(async (_req,res)=>{res.json(service.getAIStatus());});
export const processEmail = asyncHandler(async (req,res)=>{
    const id=req.params.id;
    if(typeof id!=="string"||!id||id.length>100)throw new AppError(400,"Invalid email ID.");
    res.json(await service.processEmail((req as AuthRequest).userId!,id));
});
export const processEmails = asyncHandler(async (req,res)=>{res.json(await service.processEmails((req as AuthRequest).userId!));});
export const getEvents = asyncHandler(async (req,res)=>{res.json(await service.getEvents((req as AuthRequest).userId!));});
