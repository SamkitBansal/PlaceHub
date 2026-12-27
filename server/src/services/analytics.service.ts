import { ApplicationStatus, ApplicationSource, Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import type { AnalyticsQuery } from "../validators/analytics.validator";

const DAY = 86400000;
const activeStatuses: ApplicationStatus[] = [
  "AVAILABLE",
  "ASSESSMENT",
  "INTERVIEW",
];
const isActive = (status: ApplicationStatus) => activeStatuses.includes(status);
const utcDay = (date: Date) =>
  new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
const dayString = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * DAY);
const monthStart = (date: Date, offset: number) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));

type AnalyticsApplication = {
  id: string;
  company: string;
  status: ApplicationStatus;
  source: ApplicationSource;
  appliedAt: Date;
  history: {
    previousStatus: ApplicationStatus | null;
    newStatus: ApplicationStatus;
  }[];
};

export function getCohortFilter(
  userId: string,
  filters: AnalyticsQuery,
  now: Date,
): Prisma.ApplicationWhereInput {
  const today = utcDay(now);
  return {
    userId,
    ...(filters.range === "all"
      ? {}
      : {
          appliedAt: {
            gte: addDays(today, 1 - Number(filters.range)),
            lt: addDays(today, 1),
          },
        }),
    ...(filters.source === "ALL" ? {} : { source: filters.source }),
  };
}

export function buildTrend(
  applications: AnalyticsApplication[],
  range: AnalyticsQuery["range"],
  now: Date,
) {
  const today = utcDay(now);
  const end = addDays(today, 1);
  const unit = range === "all" ? "month" : range === "90" ? "week" : "day";
  const start =
    range === "all"
      ? monthStart(today, -11)
      : addDays(today, 1 - Number(range));
  const points: {
    date: string;
    endDate: string;
    manual: number;
    gmail: number;
    total: number;
  }[] = [];
  const intervals: { start: number; end: number }[] = [];
  for (let cursor = start; cursor < end;) {
    const next =
      unit === "month"
        ? monthStart(cursor, 1)
        : addDays(cursor, unit === "week" ? 7 : 1);
    const stop = new Date(Math.min(next.getTime(), end.getTime()));
    points.push({
      date: dayString(cursor),
      endDate: dayString(addDays(stop, -1)),
      manual: 0,
      gmail: 0,
      total: 0,
    });
    intervals.push({ start: cursor.getTime(), end: stop.getTime() });
    cursor = stop;
  }
  // Bounded to at most 30 buckets. Missing dates are emitted as zeroes.
  for (const application of applications) {
    const applied = application.appliedAt.getTime();
    const i = intervals.findIndex(
      (interval) => applied >= interval.start && applied < interval.end,
    );
    if (i === -1) continue;
    const point = points[i];
    point.total++;
    if (application.source === "GMAIL") point.gmail++;
    else point.manual++;
  }
  return {
    unit,
    startDate: dayString(start),
    endDate: dayString(today),
    points,
  };
}

const rate = (count: number, denominator: number) =>
  denominator ? Math.round((count * 1000) / denominator) / 10 : null;
const normalizeCompany = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function summarizeApplications(
  applications: AnalyticsApplication[],
  filters: AnalyticsQuery,
  now: Date,
) {
  const statuses = Object.values(ApplicationStatus).map((status) => ({
    status,
    count: 0,
  }));
  const sources = Object.values(ApplicationSource).map((source) => ({
    source,
    count: 0,
  }));
  const statusCounts = new Map(statuses.map((row) => [row.status, row]));
  const sourceCounts = new Map(sources.map((row) => [row.source, row]));
  const milestones = {
    TRACKED: applications.length,
    AVAILABLE: 0,
    ASSESSMENT: 0,
    INTERVIEW: 0,
    REJECTED: 0,
    ACCEPTED: 0,
  };
  const companies = new Map<
    string,
    { company: string; total: number; active: number; accepted: number }
  >();
  let active = 0;

  for (const application of applications) {
    statusCounts.get(application.status)!.count++;
    sourceCounts.get(application.source)!.count++;
    const reached = new Set<ApplicationStatus>([application.status]);
    for (const row of application.history) {
      if (row.previousStatus) reached.add(row.previousStatus);
      reached.add(row.newStatus);
    }
    if (reached.has("AVAILABLE")) milestones.AVAILABLE++;
    if (reached.has("ASSESSMENT")) milestones.ASSESSMENT++;
    if (reached.has("INTERVIEW")) milestones.INTERVIEW++;
    if (reached.has("REJECTED")) milestones.REJECTED++;
    const accepted = reached.has("ACCEPTED");
    if (reached.has("ACCEPTED")) milestones.ACCEPTED++;
    if (isActive(application.status)) active++;

    const key = normalizeCompany(application.company);
    let company = companies.get(key);
    if (!company) {
      company = {
        company:
          application.company.trim().replace(/\s+/g, " ") || "Unknown company",
        total: 0,
        active: 0,
        accepted: 0,
      };
      companies.set(key, company);
    }
    company.total++;
    if (isActive(application.status)) company.active++;
    if (accepted) company.accepted++;
  }

  const total = applications.length;
  const companyStats = [...companies.values()].sort(
    (a, b) => b.total - a.total || a.company.localeCompare(b.company),
  );
  return {
    summary: {
      total,
      active,
      companies: companies.size,
      interviews: milestones.INTERVIEW,
      rejected: milestones.REJECTED,
      accepted: milestones.ACCEPTED,
      interviewRate: rate(milestones.INTERVIEW, total),
      rejectionRate: rate(milestones.REJECTED, total),
      acceptanceRate: rate(milestones.ACCEPTED, total),
    },
    statusDistribution: statuses,
    sourceDistribution: sources,
    funnel: Object.entries(milestones).map(([stage, count]) => ({
      stage,
      count,
      rate: rate(count, total),
    })),
    trend: buildTrend(applications, filters.range, now),
    companyStats: companyStats.slice(0, 10),
  };
}

export async function getAnalytics(
  userId: string,
  filters: AnalyticsQuery,
  now = new Date(),
) {
  const cohort = getCohortFilter(userId, filters, now);
  const upcomingWhere: Prisma.EventWhereInput = {
    application: { ...cohort, status: { in: activeStatuses } },
    OR: [
      { dateOnly: false, startsAt: { gte: now } },
      { dateOnly: true, startsAt: { gte: utcDay(now) } },
    ],
  };
  // Read only the fields used by analytics. A consistent snapshot prevents
  // summary, history and events from disagreeing during an edit/import.
  return prisma.$transaction(
    async (tx) => {
      const applications = await tx.application.findMany({
        where: cohort,
        orderBy: { id: "asc" },
        select: {
          id: true,
          company: true,
          status: true,
          source: true,
          appliedAt: true,
          history: { select: { previousStatus: true, newStatus: true } },
        },
      });
      const upcoming = await tx.event.findMany({
        where: upcomingWhere,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: 6,
        select: {
          id: true,
          type: true,
          startsAt: true,
          dateOnly: true,
          application: { select: { id: true, company: true, role: true } },
        },
      });
      const upcomingCount = await tx.event.count({ where: upcomingWhere });
      const activity = await tx.statusHistory.findMany({
        where: { application: cohort },
        orderBy: [{ changedAt: "desc" }, { id: "desc" }],
        take: 8,
        select: {
          id: true,
          previousStatus: true,
          newStatus: true,
          changedAt: true,
          application: { select: { id: true, company: true, role: true } },
        },
      });
      return {
        ...summarizeApplications(applications, filters, now),
        filters,
        generatedAt: now,
        upcoming,
        upcomingCount,
        activity,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: 10000,
    },
  );
}
