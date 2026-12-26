import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Mail } from "lucide-react";
import { getEmails, gmailQueryKey } from "../api/gmail";
import { getErrorMessage } from "../api/client";

export function EmailList({ userId }: { userId: string }) {
    const [page, setPage] = useState(1);
    const [expanded, setExpanded] = useState<string | null>(null);
    const query = useQuery({ queryKey: [...gmailQueryKey(userId), "emails", page], queryFn: () => getEmails(page), retry: false });
    const data = query.data;
    return <section className="mt-5 rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Recruitment emails</h2>
            {data && <span className="text-sm text-slate-500">{data.total} imported</span>}
        </div>
        {query.isLoading && <p className="px-5 py-8 text-sm text-slate-500">Loading emails…</p>}
        {query.isError && <div className="p-5"><p role="alert" className="text-sm text-red-700">{getErrorMessage(query.error)}</p><button onClick={() => query.refetch()} className="mt-2 text-sm font-semibold text-blue-700">Retry</button></div>}
        {data && data.emails.length === 0 && <div className="flex flex-col items-center px-5 py-12 text-center"><Mail className="text-slate-400" size={28}/><h3 className="mt-3 font-medium text-slate-800">No emails on this page</h3><p className="mt-1 text-sm text-slate-500">Sync Gmail to import matching recruitment messages.</p></div>}
        <ul className="divide-y divide-slate-100">
            {data?.emails.map(email => <li key={email.id}>
                <button type="button" onClick={() => setExpanded(expanded === email.id ? null : email.id)} aria-expanded={expanded === email.id} className="flex w-full items-start gap-4 px-5 py-4 text-left hover:bg-slate-50">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><Mail size={17}/></span>
                    <span className="min-w-0 flex-1"><span className="block break-words font-medium text-slate-900">{email.subject}</span><span className="mt-1 block break-words text-xs text-slate-500">{email.sender || "Unknown sender"}</span>{expanded !== email.id && <span className="mt-1 block truncate text-sm text-slate-600">{email.snippet}</span>}</span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">{new Date(email.receivedAt).toLocaleDateString()}<ChevronDown size={15}/></span>
                </button>
                {expanded === email.id && <div className="px-5 pb-5"><div className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">{email.body || email.snippet || "No text available."}</div></div>}
            </li>)}
        </ul>
        {data && <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
            <span>Page {page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}</span>
            <div className="flex gap-2">
                <button aria-label="Previous page" disabled={page === 1} onClick={() => {setPage(p => p - 1); setExpanded(null);}} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronLeft size={16}/></button>
                <button aria-label="Next page" disabled={page * data.pageSize >= data.total} onClick={() => {setPage(p => p + 1); setExpanded(null);}} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronRight size={16}/></button>
            </div>
        </div>}
    </section>;
}
