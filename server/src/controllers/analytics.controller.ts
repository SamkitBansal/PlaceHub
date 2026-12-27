import { AppError, asyncHandler } from "../middleware/error.middleware";
import type { AuthRequest } from "../middleware/auth.middleware";
import { analyticsQuerySchema } from "../validators/analytics.validator";
import * as analyticsService from "../services/analytics.service";

export const getAnalytics = asyncHandler(async (req, res) => {
    const filters = analyticsQuerySchema.safeParse(req.query);
    if (!filters.success) throw new AppError(400, "Invalid analytics filters. Choose range all, 7, 30 or 90 and source ALL, MANUAL or GMAIL.");
    res.json(await analyticsService.getAnalytics((req as AuthRequest).userId!, filters.data));
});
