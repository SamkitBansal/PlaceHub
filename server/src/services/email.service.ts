import { prisma } from "../config/db";

export type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: { name?: string; value?: string }[];
  body?: { data?: string; attachmentId?: string };
  parts?: GmailPart[];
};
export type GmailMessage = {
  id: string;
  threadId?: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
};

function plainText(part?: GmailPart, depth = 0, html = false): string {
  if (!part || depth > 12 || part.filename || part.body?.attachmentId)
    return "";
  if (html && part.mimeType === "text/html" && part.body?.data) {
    return Buffer.from(part.body.data.slice(0, 150000), "base64url")
      .toString("utf8")
      .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(?:br|\/p|\/div|\/tr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/[ \t]+/g, " ")
      .slice(0, 20000);
  }
  if (part.mimeType === "text/plain" && typeof part.body?.data === "string") {
    return Buffer.from(part.body.data.slice(0, 100000), "base64url")
      .toString("utf8")
      .slice(0, 20000);
  }
  return (part.parts || [])
    .map((child) => plainText(child, depth + 1, html))
    .join("\n")
    .slice(0, 20000);
}

export function parseEmail(message: GmailMessage) {
  const header = (name: string) =>
    message.payload?.headers?.find((h) => h.name?.toLowerCase() === name)
      ?.value || "";
  const clean = (text: string, max: number) =>
    text.replace(/\u0000/g, "").slice(0, max);
  const snippet = clean(message.snippet || "", 1000);
  const receivedAt = new Date(Number(message.internalDate));
  if (
    !message.id ||
    !message.internalDate ||
    !Number.isFinite(receivedAt.getTime())
  )
    return null;
  return {
    gmailMessageId: message.id,
    gmailThreadId: message.threadId || null,
    sender: clean(header("from"), 1000),
    subject: clean(header("subject") || "(No subject)", 1000),
    snippet,
    body: (
      plainText(message.payload).trim() ||
      plainText(message.payload, 0, true).trim() ||
      snippet
    ).replace(/\u0000/g, ""),
    receivedAt,
  };
}

// Conservative rule-based candidate filter. Not a classifier or application matcher.
export function filterEmails(
  email: NonNullable<ReturnType<typeof parseEmail>>,
) {
  const subject = email.subject.toLowerCase();
  const content = (
    email.subject +
    " " +
    email.snippet +
    " " +
    email.body
  ).toLowerCase();
  if (
    /\b(?:job alert|jobs you may like|recommended jobs|newsletter|flash sale|exclusive deal)\b/.test(
      subject,
    )
  )
    return false;
  return (
    /\b(?:campus drive|campus hiring|registration(?:s)? (?:open|for|link)|applications? (?:open|invited)|apply (?:now|for|by|here)|hiring|recruitment|placement|internship|registration deadline|coding test|online test|aptitude test|OA|test link|assessment|interview|shortlist|final selection|selected candidates|application (?:received|submitted|status|update|confirmation|unsuccessful)|thank you for applying|thanks for applying|online assessment|coding assessment|coding challenge|technical interview|interview (?:invitation|schedule|scheduled|request|round)|shortlisted|offer letter|job offer|not selected|recruitment drive|placement drive|hiring process|assessment invitation|unfortunately.{0,70}application)\b/i.test(
      content,
    ) ||
    (/\b(?:recruit|recruiting|recruitment|careers|talent acquisition)\b/i.test(
      email.sender,
    ) &&
      /\b(?:application|interview|assessment|offer|shortlist|candidate)\b/i.test(
        content,
      ))
  );
}

export async function getEmails(userId: string, page: number) {
  const pageSize = 20;
  const [emails, total] = await Promise.all([
    prisma.email.findMany({
      where: { userId },
      orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        gmailMessageId: true,
        sender: true,
        subject: true,
        snippet: true,
        body: true,
        receivedAt: true,
        processingStatus: true,
        extraction: true,
        processingMessage: true,
        processedAt: true,
        applicationId: true,
      },
    }),
    prisma.email.count({ where: { userId } }),
  ]);
  return { emails, page, pageSize, total };
}
