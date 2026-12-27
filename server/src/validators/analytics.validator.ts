import { z } from "zod";

export const analyticsQuerySchema = z.strictObject({
    range: z.enum(["all", "7", "30", "90"]).default("all"),
    source: z.enum(["ALL", "MANUAL", "GMAIL"]).default("ALL"),
});
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
