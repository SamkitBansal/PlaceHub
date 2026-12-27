import type { ApplicationStatus, Email } from "@prisma/client";
import type { Extraction } from "../validators/extraction.validator";

export const key = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
const blocked =
  /\b(?:cancelled|canceled|postponed|rescheduled|tentative|not yet|not hiring|do not apply|not open|no longer accepting|not invited|registration closed|applications? (?:are )?closed|deadline has passed|no longer hiring|withdrawn)\b/i;
const patterns: [ApplicationStatus, RegExp][] = [
  [
    "REJECTED",
    /\b(?:not (?:been )?(?:selected|shortlisted|moving forward|proceeding)|unsuccessful|application (?:was |has been )?rejected|unable to (?:proceed|move forward)|regret to inform you that you (?:were|are) not)\b/i,
  ],
  [
    "ACCEPTED",
    /\b(?:you (?:have been|are|were) (?:finally )?selected (?:for (?:the )?(?:role|position|job|internship)|by )|you have been hired|pleased to offer you (?:the |a |an )?(?:position|role|job|internship|employment)|your offer has been accepted|you have accepted (?:our|the) offer|congratulations.{0,30}you (?:are|have been) selected$)/i,
  ],
  [
    "AVAILABLE",
    /\b(?:applications? (?:are |now |is )*(?:open|invited)|registrations? (?:are |now |is )*open|apply (?:here|now|by|before|for|using|through|via|at)|register (?:here|now|by|before|for|using|through|via|at)|open for (?:applications|registration|hiring)|is (?:now )?hiring|is inviting applications|is recruiting|registration (?:link|deadline)|last date to (?:apply|register)|invites? applications|interested (?:students|candidates).{0,50}(?:apply|register|fill)|application (?:received|submitted)|thank you for applying|please (?:fill|submit) (?:the |this )?(?:google |registration )?form)\b/i,
  ],
  [
    "INTERVIEW",
    /\b(?:interview(?:s)? (?:invitation|invite|schedule[d]?|confirmed|on|at|round|slot|tomorrow)|(?:invited|shortlisted|selected|schedule|report).{0,60}interview|(?:technical|hr|personal|final) interview|interview invitation|interview\s*(?:#?\d|round)|round\s*\d.{0,25}interview)\b/i,
  ],
  [
    "ASSESSMENT",
    /\b(?:(?:online|coding|aptitude|written|technical) (?:test|assessment|challenge)|assessment (?:invitation|scheduled|round|on|link)|(?:invited|shortlisted|complete|take|attend).{0,50}assessment|OA (?:link|schedule|round|on)|(?:OA|assessment)\s*#?\d)\b/i,
  ],
];
export function detectStage(phrase: string) {
  if (
    blocked.test(phrase) ||
    /\b(?:selection process|hiring process includes|preparation|practice test|sample test|mock interview|if selected|if shortlisted|not eligible)\b/i.test(
      phrase,
    )
  )
    return null;
  return patterns.find(([, re]) => re.test(phrase))?.[0] ?? null;
}
export function campusFacts(email: Email, ai: Extraction, companies: string[]) {
  const body = email.body.split(
    /\n(?:On .+wrote:|>+|-----Original Message)/i,
  )[0];
  const subject = email.subject
    .replace(/^(?:(?:re|fw|fwd):\s*|\[[^\]]+\]\s*)+/gi, "")
    .trim();
  const current = [subject, body || email.snippet].join("\n");
  const lines = current
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const found = new Map<string, string>();
  for (const line of lines) {
    const name =
      line.match(/^(?:on[- ]campus |campus )?(?:placement|recruitment|hiring) drive\s*(?:for |of |by |at |[:\-–|]\s*)(.{2,70}?)(?:\s*[-–|:(].*|$)/i)?.[1] ||
      line.match(
        /^(.{2,65}?)\s+(?:is (?:now )?open for (?:applications|registration|hiring)|is inviting applications|is now hiring|is recruiting|will be visiting (?:our |the )?campus)/i,
      )?.[1] ||
      line.match(
        /^(?:company(?: name)?|organisation|organization|employer|name of (?:the )?company)\s*[:\-–]\s*([^|,;]{2,100})$/i,
      )?.[1] ||
      line.match(
        /^(.{2,70}?)\s+(?:is hiring|invites applications|(?:campus |on[- ]campus )?(?:placement|recruitment|hiring) drive\b)/i,
      )?.[1] ||
      line.match(
        /^(?:campus |on[- ]campus )?(?:placement drive|recruitment drive|campus drive|hiring drive|registrations? open|registration link|registrations?|applications? open|online test|online assessment|interview(?: schedule)?|technical interview|assessment|shortlist(?:ed)?|OA|final results?)\s*(?:for |of |by |at |[:\-–|]\s*)(.{2,70}?)(?:\s+[-–|:(].*|$)/i,
      )?.[1] ||
      line.match(
        /^(.{2,65}?)\s*[-–:|]\s*(?:campus|hiring|registration|applications?|invitation|assessment|interview|online|OA\b|shortlist|technical|HR |coding|placement|recruitment|round|result)/i,
      )?.[1];
    const cleaned = name
      ?.split(
        /\s+(?:for (?:the |batch|20)|is hiring|registrations? (?:open|link)|applications? open|[-–|]\s)/i,
      )[0]
      .replace(/\s*[-:–|]\s*$/, "")
      .trim();
    if (
      cleaned &&
      !/^(?:on[- ]campus|company|registration|applications?|placement|recruitment|interview|assessment|campus|round \d+|important|update|reminder|dear|eligible|students|invitation|notice|urgent|TPO|T&P)\b/i.test(
        cleaned,
      ) &&
      !/[,@/<>]|\s(?:and|for|with|at|by)\s/i.test(cleaned)
    )
      found.set(key(cleaned), cleaned);
  }
  const explicit = ai.company?.trim();
  // A subject may put a job title after the employer, before a colon.
  if (
    explicit &&
    found.size === 1 &&
    ai.role &&
    found.has(key(explicit + " " + ai.role))
  )
    found.clear();
  if (
    explicit &&
    key(current).includes(key(explicit)) &&
    !/^(?:tpo|placement cell|unknown|training and placement cell)$/i.test(
      explicit,
    ) &&
    !found.size
  )
    found.set(key(explicit), explicit);
  const padded = " " + key(current).replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  const known = companies.filter(
    (c) => key(c).length >= 2 && padded.includes(" " + key(c) + " "),
  );
  if (known.length === 1 && found.size === 1) {
    const inferred = [...found.keys()][0];
    if (
      inferred.startsWith(key(known[0]) + " ") &&
      ai.role &&
      inferred.endsWith(" " + key(ai.role))
    )
      found.clear();
  }
  if (!found.size) for (const c of known) found.set(key(c), c);
  const ambiguous =
    found.size > 1 ||
    known.length > 1 ||
    /\b(?:multiple companies|companies\s*:|list of companies)\b/i.test(current);
  const company = ambiguous ? null : ([...found.values()][0] ?? null);
  const role =
    ai.role?.trim() && key(current).includes(key(ai.role))
      ? ai.role.trim()
      : current
          .match(
            /^(?:job role|role|position|designation)\s*[:\-]\s*([^\n|]{1,150})/im,
          )?.[1]
          ?.trim() || null;
  const evidence = ai.statusEvidence;
  const verified =
    evidence &&
    key(current).includes(key(evidence)) &&
    detectStage(evidence) === ai.status
      ? evidence
      : null;
  const opening = lines.find((l) => detectStage(l) === "AVAILABLE");
  const primary = lines.slice(0, 1).find((l) => detectStage(l));
  const outcome = lines.find((l) =>
    ["ACCEPTED", "REJECTED"].includes(detectStage(l) || ""),
  );
  const replyStage = /^(?:re|fw|fwd):/i.test(email.subject) ? lines.slice(1).find(l=>detectStage(l)) : undefined;
  const quote =
    outcome || replyStage ||
    primary ||
    opening ||
    verified ||
    lines.find((l) => detectStage(l)) ||
    null;
  const group =
    /\b(?:attached|following|list of|below mentioned)\b.{0,60}\b(?:students|candidates|shortlist|results|selected)\b|\b(?:selected|shortlisted) (?:students|candidates)\b/i.test(
      current,
    );
  const unsafe =
    blocked.test(current) ||
    (/\b(?:if selected|may be invited|may be shortlisted|if shortlisted|tentative schedule)\b/i.test(
      current,
    ) &&
      !opening) ||
    (group && (!opening || !!outcome));
  const status = unsafe || ambiguous ? null : quote ? detectStage(quote) : null;
  const relevant = !!(
    ai.relevant ||
    company ||
    quote ||
    ambiguous ||
    /\b(?:campus|placement|recruitment|registrations?|hiring|shortlisted|shortlist|interview|assessment|internship|apply|offer letter|test link|OA|application|coding test|selected|rejected)\b/i.test(
      current,
    )
  );
  return {
    ...ai,
    relevant,
    company,
    role,
    status,
    statusEvidence: status ? quote : null,
  };
}
