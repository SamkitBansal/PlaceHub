import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Mail } from "lucide-react";
import { getEmails, gmailQueryKey } from "../api/gmail";
import { analyticsQueryKey } from "../api/analytics";
import { getErrorMessage } from "../api/client";
import {
  getAIStatus,
  processEmail,
  processEmails,
  eventQueryKey,
} from "../api/extraction";
import { api } from "../api/client";
import { applicationQueryKey, getApplications } from "../api/application";

export function EmailList({ userId }: { userId: string }) {
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);
  const query = useQuery({
    queryKey: [...gmailQueryKey(userId), "emails", page],
    queryFn: () => getEmails(page),
    retry: false,
  });
  const data = query.data;
  const cards = useQuery({
    queryKey: applicationQueryKey(userId),
    queryFn: getApplications,
    enabled: !!expanded,
  });
  async function link(id: string, applicationId: string) {
    if (!applicationId) return;
    setProcessing(id);
    setError("");
    setMessage("");
    try {
      await api.post("/extraction/emails/" + id + "/link", { applicationId });
      await Promise.all([
        client.invalidateQueries({ queryKey: gmailQueryKey(userId) }),
        client.invalidateQueries({ queryKey: applicationQueryKey(userId) }),
      ]);
      setMessage("Email linked. Open the company card to view it.");
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setProcessing(null);
    }
  }
  const client = useQueryClient();
  const ai = useQuery({
    queryKey: [...gmailQueryKey(userId), "ai"],
    queryFn: getAIStatus,
    retry: false,
  });
  const [processing, setProcessing] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function analyze(id?: string) {
    setProcessing(id || "batch");
    setMessage("");
    setError("");
    try {
      if (id) {
        const result = await processEmail(id);
        setMessage(result.processingMessage || "Analysis complete.");
      } else {
        const result = await processEmails();
        setMessage(
          `Processed ${result.results.length} email(s). ${result.remaining} pending. Open flagged emails for review.`,
        );
      }
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      await Promise.all([
        client.invalidateQueries({ queryKey: gmailQueryKey(userId) }),
        client.invalidateQueries({ queryKey: applicationQueryKey(userId) }),
        client.invalidateQueries({ queryKey: eventQueryKey(userId) }),
        client.invalidateQueries({ queryKey: analyticsQueryKey(userId) }),
      ]);
      setProcessing(null);
    }
  }
  const labels = {
    PENDING: "Pending",
    PROCESSED: "Processed",
    REVIEW_REQUIRED: "Needs review",
    IGNORED: "Ignored",
  };
  return (
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h2 className="font-semibold text-slate-900">Recruitment emails</h2>
        {data && (
          <span className="text-sm text-slate-500">{data.total} imported</span>
        )}
      </div>
      <div className="border-b border-slate-100 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              AI application extraction
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {ai.data?.enabled
                ? `Local model: ${ai.data.model}. Processing may create or update applications.`
                : "Enable AI_ENABLED in server/.env and start Ollama."}
            </p>
          </div>
          <button
            disabled={!ai.data?.enabled || !!processing}
            onClick={() => analyze()}
            className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {processing === "batch" ? "Processing…" : "Process next 3 pending"}
          </button>
        </div>
        {ai.isError && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {getErrorMessage(ai.error)}
          </p>
        )}
        {message && (
          <p role="status" className="mt-3 text-sm text-emerald-700">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
      {query.isLoading && (
        <p className="px-5 py-8 text-sm text-slate-500">Loading emails…</p>
      )}
      {query.isError && (
        <div className="p-5">
          <p role="alert" className="text-sm text-red-700">
            {getErrorMessage(query.error)}
          </p>
          <button
            onClick={() => query.refetch()}
            className="mt-2 text-sm font-semibold text-blue-700"
          >
            Retry
          </button>
        </div>
      )}
      {data && data.emails.length === 0 && (
        <div className="flex flex-col items-center px-5 py-12 text-center">
          <Mail className="text-slate-400" size={28} />
          <h3 className="mt-3 font-medium text-slate-800">
            No emails on this page
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Sync Gmail to import matching recruitment messages.
          </p>
        </div>
      )}
      <ul className="divide-y divide-slate-100">
        {data?.emails.map((email) => (
          <li key={email.id}>
            <button
              type="button"
              onClick={() =>
                setExpanded(expanded === email.id ? null : email.id)
              }
              aria-expanded={expanded === email.id}
              className="flex w-full items-start gap-4 px-5 py-4 text-left hover:bg-slate-50"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
                <Mail size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium text-slate-900">
                  {email.subject}
                </span>
                <span className="mt-1 block break-words text-xs text-slate-500">
                  {email.sender || "Unknown sender"}
                </span>
                {expanded !== email.id && (
                  <span className="mt-1 block truncate text-sm text-slate-600">
                    {email.snippet}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                {new Date(email.receivedAt).toLocaleDateString()}
                <ChevronDown size={15} />
              </span>
            </button>
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
              <span
                className={`rounded-full px-2 py-1 text-xs font-medium ${email.processingStatus === "PROCESSED" ? "bg-emerald-50 text-emerald-700" : email.processingStatus === "REVIEW_REQUIRED" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}
              >
                {labels[email.processingStatus] || "Pending"}
              </span>
              {email.processingStatus !== "PROCESSED" && (
                <button
                  disabled={!ai.data?.enabled || !!processing}
                  onClick={() => analyze(email.id)}
                  className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-blue-700 disabled:opacity-50"
                >
                  {processing === email.id
                    ? "Analyzing…"
                    : email.processingStatus === "PENDING"
                      ? "Analyze & apply"
                      : "Retry analysis"}
                </button>
              )}
              {email.processingMessage && (
                <p className="min-w-0 text-xs text-slate-600">
                  {email.processingMessage}
                </p>
              )}
            </div>
            {expanded === email.id && (
              <div className="px-5 pb-5">
                {email.processingStatus !== "PROCESSED" && (
                  <label className="mb-3 block text-sm">
                    Link email without changing stage
                    <select
                      className="mt-1 block w-full rounded-lg border p-2"
                      disabled={!!processing}
                      value=""
                      onChange={(e) => void link(email.id, e.target.value)}
                    >
                      <option value="">Choose an existing company…</option>
                      {cards.data?.map((card) => (
                        <option key={card.id} value={card.id}>
                          {card.company}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {email.extraction && (
                  <div className="mb-3 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
                    <h4 className="font-semibold text-slate-900">
                      AI-extracted facts (verify against email)
                    </h4>
                    <dl className="mt-2 grid gap-1 sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-slate-500">Company</dt>
                        <dd className="break-words">
                          {email.extraction.company || "Unconfirmed"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Role</dt>
                        <dd className="break-words">
                          {email.extraction.role || "Unconfirmed"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Status</dt>
                        <dd>{email.extraction.status || "Unconfirmed"}</dd>
                      </div>
                    </dl>
                    {email.extraction.statusEvidence && (
                      <p className="mt-2 whitespace-pre-wrap break-words text-xs">
                        Evidence: {email.extraction.statusEvidence}
                      </p>
                    )}
                    {email.extraction.events.length > 0 && (
                      <ul className="mt-2 text-xs">
                        {email.extraction.events.map((event, i) => (
                          <li key={i}>
                            {event.type}: {event.dateText}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <div className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                  {email.body || email.snippet || "No text available."}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {data && (
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
          <span>
            Page {page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}
          </span>
          <div className="flex gap-2">
            <button
              aria-label="Previous page"
              disabled={page === 1}
              onClick={() => {
                setPage((p) => p - 1);
                setExpanded(null);
              }}
              className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              aria-label="Next page"
              disabled={page * data.pageSize >= data.total}
              onClick={() => {
                setPage((p) => p + 1);
                setExpanded(null);
              }}
              className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
