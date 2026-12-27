import type { ApplicationStatus, UpcomingEvent } from "./application";

export type AnalyticsRange = "all" | "7" | "30" | "90";
export type AnalyticsSource = "ALL" | "MANUAL" | "GMAIL";
export type AnalyticsFilters = { range: AnalyticsRange; source: AnalyticsSource };
export type TrendPoint = { date: string; endDate: string; total: number; manual: number; gmail: number };
export type Analytics = {
    filters: AnalyticsFilters;
    generatedAt: string;
    summary: {
        total: number; active: number; companies: number; interviews: number; rejected: number; accepted: number;
        interviewRate: number | null; rejectionRate: number | null; acceptanceRate: number | null;
    };
    statusDistribution: { status: ApplicationStatus; count: number }[];
    sourceDistribution: { source: "MANUAL" | "GMAIL"; count: number }[];
    funnel: { stage: "TRACKED" | "AVAILABLE" | "ASSESSMENT" | "INTERVIEW" | "REJECTED" | "ACCEPTED"; count: number; rate: number | null }[];
    trend: { unit: "day" | "week" | "month"; startDate: string; endDate: string; points: TrendPoint[] };
    companyStats: { company: string; total: number; active: number; accepted: number }[];
    upcomingCount: number;
    upcoming: UpcomingEvent[];
    activity: { id: string; previousStatus: ApplicationStatus | null; newStatus: ApplicationStatus; changedAt: string; application: { id: string; company: string; role: string } }[];
};
