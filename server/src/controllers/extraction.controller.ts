import { AppError, asyncHandler } from "../middleware/error.middleware";
import type { AuthRequest } from "../middleware/auth.middleware";
import * as service from "../services/extraction.service";

export const getAIStatus = asyncHandler(async (_req, res) => {
  res.json(service.getAIStatus());
});
export const processEmail = asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (typeof id !== "string" || !id || id.length > 100)
    throw new AppError(400, "Invalid email ID.");
  res.json(await service.processEmail((req as AuthRequest).userId!, id));
});
export const processEmails = asyncHandler(async (req, res) => {
  res.json(await service.processEmails((req as AuthRequest).userId!));
});
export const getEvents = asyncHandler(async (req, res) => {
  res.json(await service.getEvents((req as AuthRequest).userId!));
});

import { prisma } from "../config/db";
export const linkEmail = asyncHandler(async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const applicationId = req.body?.applicationId;
  if (typeof applicationId !== "string" || !applicationId)
    throw new AppError(400, "Choose a company.");
  const card = await prisma.application.findFirst({
    where: { userId, id: applicationId },
  });
  if (!card) throw new AppError(404, "Company not found.");
  const result = await prisma.email.updateMany({
    where: {
      userId,
      id: String(req.params.id),
      processingStatus: { not: "PROCESSED" },
    },
    data: {
      applicationId,
      processingStatus: "PROCESSED",
      processedAt: new Date(),
      processingMessage: "Linked manually. Stage unchanged.",
    },
  });
  if (!result.count) throw new AppError(404, "Unprocessed email not found.");
  res.json({ applicationId });
});
