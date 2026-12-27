// Keep these values in sync with server/prisma/schema.prisma.
export const APPLICATION_STATUSES = [
    "APPLIED", "SHORTLISTED", "ASSESSMENT", "INTERVIEW",
    "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN",
] as const;

export type ApplicationStatus = typeof APPLICATION_STATUSES[number];

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
    APPLIED: "Applied",
    SHORTLISTED: "Shortlisted",
    ASSESSMENT: "Assessment",
    INTERVIEW: "Interview",
    OFFER: "Offer",
    ACCEPTED: "Accepted",
    REJECTED: "Rejected",
    WITHDRAWN: "Withdrawn",
};

export type StatusHistory = {
    id: string;
    applicationId: string;
    previousStatus: ApplicationStatus | null;
    newStatus: ApplicationStatus;
    changedAt: string;
};

export type Application = {
    id: string;
    userId: string;
    company: string;
    role: string;
    status: ApplicationStatus;
    source: "MANUAL" | "GMAIL";
    location: string | null;
    jobUrl: string | null;
    notes: string | null;
    appliedAt: string;
    createdAt: string;
    updatedAt: string;
};

export type ApplicationEvent = {id:string; type:"ASSESSMENT" | "INTERVIEW" | "DEADLINE"; startsAt:string; dateOnly:boolean};
export type UpcomingEvent = ApplicationEvent & {application:{id:string; company:string; role:string}};
export type ApplicationDetails = Application & { history: StatusHistory[]; events: ApplicationEvent[] };

export type CreateApplicationInput = {
    company: string;
    role: string;
    location: string | null;
    jobUrl: string | null;
    notes: string | null;
    appliedAt: string;
    status?: ApplicationStatus;
};

export type UpdateApplicationInput = Partial<Omit<CreateApplicationInput, "status">>;
