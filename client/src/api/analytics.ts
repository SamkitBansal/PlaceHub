import { api } from "./client";
import type { Analytics, AnalyticsFilters } from "../types/analytics";

export const analyticsQueryKey = (userId: string) => ["analytics", userId] as const;
export async function getAnalytics(filters: AnalyticsFilters): Promise<Analytics> {
    const { data } = await api.get<Analytics>("/analytics", { params: filters });
    return data;
}
