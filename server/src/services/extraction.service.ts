import {
  ApplicationStatus,
  EmailProcessingStatus,
  EventType,
  Prisma,
  type Email,
} from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/db";
import { AppError } from "../middleware/error.middleware";
import { getAIConfig } from "../config/ai";
import { extractEmail, sourceText } from "./ai.service";
import type { Extraction } from "../validators/extraction.validator";

const active = new Set<string>();
const normalized = (value: string) =>
  value.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
import { campusFacts, detectStage, key } from "./campus.service";
const terminal = new Set<ApplicationStatus>(["ACCEPTED", "REJECTED"]);

export function matchesEvidence(value: string | null, text: string) {
  return Boolean(value && normalized(text).includes(normalized(value)));
}

export function validateStatus(extraction: Extraction, text: string) {
  const { status, statusEvidence } = extraction;
  if (!status || !statusEvidence || !matchesEvidence(statusEvidence, text))
    return false;
  return detectStage(statusEvidence) === status;
}

export function matchApplication<T extends { company: string }>(
  applications: T[],
  company: string,
  _role?: string,
) {
  const same = applications.filter((a) => key(a.company) === key(company));
  if (same.length === 1)
    return { kind: "match" as const, application: same[0] };
  if (same.length > 1) return { kind: "ambiguous" as const };
  return { kind: "new" as const };
}

export function canUpdateStatus(
  current: ApplicationStatus,
  next: ApplicationStatus,
  last: Date,
  received: Date,
) {
  if (
    received.getTime() <= last.getTime() ||
    received.getTime() > Date.now() + 300000
  )
    return false;
  if (current === next) return true;
  if (terminal.has(current)) return false;
  return next !== "AVAILABLE";
}

// Deliberately narrow parser: ISO date/time with explicit zone; written month
// date with explicit year; optional hh:mm and UTC/GMT/numeric offset.
const months = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
export function parseEventDate(
  text: string,
): { startsAt: Date; dateOnly: boolean } | null {
  const value = text.trim();
  if (z.iso.date().safeParse(value).success)
    return { startsAt: new Date(value + "T00:00:00Z"), dateOnly: true };
  if (z.iso.datetime({ offset: true }).safeParse(value).success) {
    const startsAt = new Date(value);
    return Number.isFinite(startsAt.getTime())
      ? { startsAt, dateOnly: false }
      : null;
  }
  const match =
    /^(?:(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})|([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4}))(?:\s+(?:at\s+)?(\d{1,2}):(\d{2})(?:\s*(AM|PM))?\s+(UTC|GMT|(?:UTC|GMT)?[+-]\d{2}:?\d{2}|India Standard Time))?$/i.exec(
      value,
    );
  if (!match) return null;
  const monthName = (match[2] || match[4]).toLowerCase();
  const month = months.findIndex(
    (m) => m === monthName || m.slice(0, 3) === monthName,
  );
  if (month < 0) return null;
  const date = `${match[3] || match[6]}-${String(month + 1).padStart(2, "0")}-${String(match[1] || match[5]).padStart(2, "0")}`;
  if (!z.iso.date().safeParse(date).success) return null;
  if (!match[7])
    return { startsAt: new Date(date + "T00:00:00Z"), dateOnly: true };
  let hour = Number(match[7]);
  if (match[9]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (match[9].toUpperCase() === "PM" ? 12 : 0);
  }
  if (hour > 23 || Number(match[8]) > 59) return null;
  let zone = match[10].toUpperCase();
  if (zone === "INDIA STANDARD TIME") zone = "+05:30";
  else if (zone === "UTC" || zone === "GMT") zone = "Z";
  else {
    zone = zone.replace(/^(UTC|GMT)/, "");
    if (zone.length === 5) zone = zone.slice(0, 3) + ":" + zone.slice(3);
  }
  const iso = `${date}T${String(hour).padStart(2, "0")}:${match[8]}:00${zone}`;
  if (!z.iso.datetime({ offset: true }).safeParse(iso).success) return null;
  const startsAt = new Date(iso);
  return Number.isFinite(startsAt.getTime())
    ? { startsAt, dateOnly: false }
    : null;
}

export function validateEvents(extraction: Extraction, text: string) {
  const accepted: { type: EventType; startsAt: Date; dateOnly: boolean }[] = [];
  let rejected = 0;
  for (const event of extraction.events) {
    const phrase = event.evidence;
    const cue =
      event.type === "ASSESSMENT"
        ? /assessment|coding (?:test|challenge)|online test/i
        : event.type === "INTERVIEW"
          ? /interview/i
          : /deadline|due|submit by|complete by|before|no later than/i;
    const date = parseEventDate(event.dateText);
    if (
      !matchesEvidence(phrase, text) ||
      !matchesEvidence(event.dateText, phrase) ||
      !cue.test(phrase) ||
      /cancelled|canceled|postponed|rescheduled|tentative|if selected/i.test(
        phrase,
      ) ||
      !date
    ) {
      rejected++;
      continue;
    }
    accepted.push({ type: event.type, ...date });
  }
  return { accepted, rejected };
}

type Tx = Prisma.TransactionClient;
async function finalize(
  tx: Tx,
  email: Email,
  extraction: Extraction,
  processingStatus: EmailProcessingStatus,
  processingMessage: string,
  applicationId: string | null = null,
) {
  const saved = await tx.email.update({
    where: { id: email.id },
    data: {
      processingStatus,
      processingMessage,
      extraction: extraction as Prisma.InputJsonValue,
      processedAt: new Date(),
      applicationId,
    },
  });
  return {
    id: saved.id,
    processingStatus: saved.processingStatus,
    processingMessage: saved.processingMessage,
    applicationId: saved.applicationId,
  };
}
const resultFor = (email: Email) => ({
  id: email.id,
  processingStatus: email.processingStatus,
  processingMessage: email.processingMessage,
  applicationId: email.applicationId,
});

export async function applyExtraction(
  tx: Tx,
  userId: string,
  emailId: string,
  extraction: Extraction,
) {
  const email = await tx.email.findFirst({ where: { id: emailId, userId } });
  if (!email) throw new AppError(404, "Email not found.");
  if (email.processingStatus === "PROCESSED") return resultFor(email);
  const applications = await tx.application.findMany({ where: { userId } });
  const text = sourceText(email);
  extraction = campusFacts(
    email,
    extraction,
    applications.map((a) => a.company),
  );
  let { company } = extraction;
  if (
    !company &&
    email.gmailThreadId &&
    !/multiple companies|companies\s*:/i.test(text)
  ) {
    const related = await tx.email.findMany({
      where: { userId, gmailThreadId: email.gmailThreadId },
      select: { applicationId: true },
    });
    const cards = applications.filter((a) =>
      related.some((m) => m.applicationId === a.id),
    );
    if (cards.length === 1) company = cards[0].company;
    // Thread context can attach correspondence, never infer a stage on its own.
    if (company)
      return finalize(
        tx,
        email,
        extraction,
        "REVIEW_REQUIRED",
        "Linked by thread. Verify the stage.",
        cards[0].id,
      );
  }
  if (!extraction.relevant)
    return finalize(
      tx,
      email,
      extraction,
      "IGNORED",
      "No recruitment evidence detected.",
    );
  const role = extraction.role || "Campus recruitment";
  const { status } = extraction;
  if (!company || !company.trim() || company.length > 200)
    return finalize(
      tx,
      email,
      extraction,
      "REVIEW_REQUIRED",
      "Confirm the company and link this message manually.",
    );
  const match = matchApplication(applications, company, role);
  if (
    !status ||
    !validateStatus(extraction, text) ||
    email.receivedAt.getTime() > Date.now() + 300000
  )
    return finalize(
      tx,
      email,
      extraction,
      "REVIEW_REQUIRED",
      "Check the stage manually. No status change.",
      match.kind === "match" ? match.application.id : null,
    );
  if (match.kind === "ambiguous")
    return finalize(
      tx,
      email,
      extraction,
      "REVIEW_REQUIRED",
      "Possible duplicate or ambiguous application match. Create or correct the application manually, then retry.",
    );
  let application = match.kind === "match" ? match.application : undefined;
  const round = text.match(
    /\b(?:round|interview|assessment|OA|test)\s*[-#:]?\s*(?:\d+|I{1,3}|IV|V)\b/i,
  )?.[0];
  const label = round
    ? key(round).replace(/[-#:\s]+/g, " ")
    : status === "INTERVIEW"
      ? text
          .match(/\b(technical|hr|personal|final) interview\b/i)?.[0]
          ?.toLowerCase() || null
      : null;
  let message = "";
  const validated = validateEvents(extraction, text);
  if (
    !application &&
    status === "AVAILABLE" &&
    validated.accepted.some(
      (e) =>
        e.type === "DEADLINE" &&
        e.startsAt.getTime() + (e.dateOnly ? 86400000 : 0) < Date.now(),
    )
  )
    return finalize(
      tx,
      email,
      extraction,
      "REVIEW_REQUIRED",
      "The extracted deadline has passed. Verify before adding.",
    );
  // Uncertain dates, cancellation or backwards transitions are reviewed
  // instead of mutating the affected status/event.
  if (!application) {
    application = await tx.application.create({
      data: {
        userId,
        company,
        role,
        status,
        source: "GMAIL",
        appliedAt: email.receivedAt,
        lastStatusAt: email.receivedAt,
        notes:
          "Tracking started from a campus email. Verify deadlines and eligibility.",
        history: {
          create: { label, newStatus: status, changedAt: email.receivedAt },
        },
      },
    });
    message = "Created application from email.";
  } else {
    const previous = await tx.statusHistory.findFirst({
      where: { applicationId: application.id },
      orderBy: { changedAt: "desc" },
    });
    const last =
      application.lastStatusAt || previous?.changedAt || application.createdAt;
    if (canUpdateStatus(application.status, status, last, email.receivedAt)) {
      const changed = application.status !== status;
      const repeated =
        !changed &&
        label &&
        !(await tx.statusHistory.findFirst({
          where: { applicationId: application.id, newStatus: status, label },
        }));

      const result = await tx.application.updateMany({
        where: {
          id: application.id,
          userId,
          status: application.status,
          updatedAt: application.updatedAt,
        },
        data: {
          ...(application.role === "Campus recruitment" && extraction.role
            ? { role }
            : {}),
          status,
          lastStatusAt: email.receivedAt,
        },
      });
      if (result.count !== 1)
        throw new AppError(
          409,
          "Application changed during processing. Retry the email.",
        );
      if (changed || repeated)
        await tx.statusHistory.create({
          data: {
            label,
            applicationId: application.id,
            previousStatus: application.status,
            newStatus: status,
            changedAt: email.receivedAt,
          },
        });
      message = repeated
        ? "Recorded another round."
        : changed
          ? "Updated application status."
          : "Matched application; status unchanged.";
    } else {
      // Old/same-stage messages never revert state. Conflicting newer
      // statuses require human intervention; do not insert events from them.
      if (email.receivedAt > last && application.status !== status)
        return finalize(
          tx,
          email,
          extraction,
          "REVIEW_REQUIRED",
          "Newer email suggests a backward or terminal status change. Review manually.",
          application.id,
        );
      message = "Matched application; newer status preserved.";
    }
  }
  // Upsert-free createMany uses the unique event key across separate emails.
  const events = validated.accepted.length
    ? await tx.event.createMany({
        data: validated.accepted.map((event) => ({
          ...event,
          applicationId: application!.id,
          emailId: email.id,
        })),
        skipDuplicates: true,
      })
    : { count: 0 };
  if (events.count) message += ` Added ${events.count} event(s).`;
  if (validated.rejected)
    message +=
      " Some date phrases need manual review; unsupported events were not added.";
  return finalize(tx, email, extraction, "PROCESSED", message, application.id);
}

async function processOne(userId: string, id: string) {
  const email = await prisma.email.findFirst({ where: { id, userId } });
  if (!email) throw new AppError(404, "Email not found.");
  if (email.processingStatus === "PROCESSED") return resultFor(email);
  const extraction = await extractEmail(email).catch((error) => {
    // Rescue a clear campus notice on malformed model output or an unavailable model.
    const empty: Extraction = {
      company: null,
      role: null,
      status: null,
      statusEvidence: null,
      relevant: false,
      events: [],
    };
    const facts = campusFacts(email, empty, []);
    if (
      error instanceof AppError &&
      facts.company &&
      facts.status &&
      !/application (received|submitted)|thank you for applying/i.test(
        facts.statusEvidence || "",
      )
    )
      return empty;
    throw error;
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(
        (tx) => applyExtraction(tx, userId, id, extraction),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034" &&
        attempt < 2
      )
        continue;
      throw error;
    }
  }
  throw new AppError(409, "Concurrent processing conflict. Retry.");
}
async function exclusive<T>(userId: string, operation: () => Promise<T>) {
  if (!getAIConfig().enabled)
    throw new AppError(503, "Enable local AI in server/.env and start Ollama.");
  if (active.has(userId))
    throw new AppError(
      409,
      "An AI processing request is running. Try again shortly.",
    );
  active.add(userId);
  try {
    return await operation();
  } finally {
    active.delete(userId);
  }
}
export const getAIStatus = () => {
  const { enabled, model } = getAIConfig();
  return { enabled, model };
};
export async function processEmail(userId: string, id: string) {
  return exclusive(userId, () => processOne(userId, id));
}
export async function processEmails(userId: string) {
  return exclusive(userId, async () => {
    const pending = await prisma.email.findMany({
      where: { userId, processingStatus: "PENDING" },
      orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
      take: 3,
      select: { id: true },
    });
    const results = [];
    // Abort batch on provider/schema error; successful prior messages are persisted.
    for (const email of pending)
      results.push(await processOne(userId, email.id));
    const remaining = await prisma.email.count({
      where: { userId, processingStatus: "PENDING" },
    });
    return { results, remaining };
  });
}
export async function getEvents(userId: string) {
  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  return prisma.event.findMany({
    where: {
      application: { userId },
      OR: [
        { dateOnly: false, startsAt: { gte: now } },
        { dateOnly: true, startsAt: { gte: today } },
      ],
    },
    orderBy: { startsAt: "asc" },
    take: 50,
    select: {
      id: true,
      type: true,
      startsAt: true,
      dateOnly: true,
      application: { select: { id: true, company: true, role: true } },
    },
  });
}
