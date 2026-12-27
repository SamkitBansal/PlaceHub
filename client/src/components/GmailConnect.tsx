import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { applicationQueryKey } from "../api/application";
import { Mail, RefreshCw, Unplug } from "lucide-react";
import { connectGmail, disconnectGmail, getGmailStatus, gmailQueryKey, syncEmails } from "../api/gmail";
import { getErrorMessage } from "../api/client";
import { EmailList } from "./EmailList";

export function GmailConnect({ userId }: { userId: string }) {
    const client = useQueryClient();
    const key = gmailQueryKey(userId);
    const location = useLocation();
    const navigate = useNavigate();
    const status = useQuery({ queryKey: [...key, "status"], queryFn: getGmailStatus, retry: false });
    const [busy, setBusy] = useState<"connect" | "sync" | "disconnect" | null>(null);
    const result = new URLSearchParams(location.search).get("gmail");
    const [message, setMessage] = useState(result === "connected" ? "Gmail connected. You can now sync recruitment emails." : "");
    const [error, setError] = useState(result && result !== "connected" ?
        result === "cancelled" ? "Gmail authorization was cancelled." :
        result === "permission_or_account" ? "Choose the same Google account and allow read-only Gmail access." :
        result === "invalid_state" ? "Gmail authorization expired or was invalid. Try again." :
        "Gmail authorization failed. Check the callback configuration and try again." : "");
    const [confirm, setConfirm] = useState(false);
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const result = params.get("gmail");
        if (!result) return;
        params.delete("gmail");
        navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
    }, [location.pathname, location.search, navigate]);

    async function run(action: "connect" | "sync" | "disconnect") {
        setBusy(action); setMessage(""); setError(""); setConfirm(false);
        try {
            if (action === "connect") { window.location.assign(await connectGmail()); return; }
            if (action === "sync") {
                const r = await syncEmails();
                setMessage(`Scanned ${r.scanned} candidates · ${r.inserted} new emails · ${r.skipped} already imported.${r.hasMore ? " Continue sync for the next batch." : " Scan complete."}`);
            } else {
                await disconnectGmail();
                client.removeQueries({queryKey:applicationQueryKey(userId)});
                await client.cancelQueries({ queryKey: key });
                client.removeQueries({ queryKey: [...key, "emails"] });
                setMessage("Gmail disconnected. Imported emails were removed.");
            }
        } catch (e) { setError(getErrorMessage(e)); }
        finally { await client.invalidateQueries({ queryKey: key }); setBusy(null); }
    }
    const data = status.data;
    const actionClass = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
    return <section className="mt-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex gap-3">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><Mail size={22}/></div>
                    <div><h1 className="text-lg font-semibold text-slate-950">Gmail integration</h1>
                        <p className="mt-1 text-sm text-slate-500">{data?.connected ? data.email : "Import recruitment emails with read-only access."}</p>
                        {data?.lastSyncedAt && <p className="mt-1 text-xs text-slate-500">Last synced {new Date(data.lastSyncedAt).toLocaleString()}</p>}
                    </div>
                </div>
                {data && <span className={`rounded-full px-3 py-1 text-xs font-semibold ${data.connected && !data.needsReconnect ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{data.needsReconnect ? "Reconnect required" : data.connected ? "Connected" : "Not connected"}</span>}
            </div>
            {status.isLoading && <p className="mt-4 text-sm text-slate-500">Checking Gmail connection…</p>}
            {status.isError && <div className="mt-4"><p role="alert" className="text-sm text-red-700">{getErrorMessage(status.error)}</p><button className="mt-2 text-sm font-semibold text-blue-700" onClick={() => status.refetch()}>Retry</button></div>}
            {data && !data.configured && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Set Gmail configuration in server/.env before connecting. See the README.</p>}
            {data && <div className="mt-5 flex flex-wrap gap-3">
                {(!data.connected || data.needsReconnect) && <button disabled={!!busy || !data.configured} onClick={() => run("connect")} className={actionClass + " bg-blue-700 text-white hover:bg-blue-800"}>{busy === "connect" ? "Connecting…" : data.needsReconnect ? "Reconnect Gmail" : "Connect Gmail"}</button>}
                {data.connected && <><button disabled={!!busy || data.needsReconnect || !data.configured} onClick={() => run("sync")} className={actionClass + " bg-blue-700 text-white hover:bg-blue-800"}><RefreshCw size={16} className={busy === "sync" ? "animate-spin" : ""}/>{busy === "sync" ? "Syncing…" : data.hasMore ? "Continue sync" : "Sync emails"}</button>
                    <button disabled={!!busy || !data.configured} onClick={() => setConfirm(true)} className={actionClass + " border border-slate-200 text-slate-700 hover:bg-slate-50"}><Unplug size={16}/>Disconnect</button></>}
            </div>}
            {confirm && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4"><p className="text-sm text-red-900">Disconnect Gmail and delete all imported emails from PlaceHub? Your Gmail mailbox and existing applications/extracted events will not be changed.</p><div className="mt-3 flex gap-2"><button disabled={!!busy} onClick={() => run("disconnect")} className={actionClass + " bg-red-700 text-white"}>Disconnect and delete imported emails</button><button onClick={() => setConfirm(false)} className={actionClass + " border border-red-200 bg-white text-slate-700"}>Cancel</button></div></div>}
            {message && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
            {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <p className="mt-4 text-xs leading-5 text-slate-500">Sync scans recent recruitment candidates from the last 90 days, 25 at a time. Emails are stored locally; filtering is rule-based and may miss messages. Sync only imports emails; click Analyze & apply or Process next 3 to extract application updates locally.</p>
        </div>
        {data?.connected && <EmailList userId={userId}/>}
    </section>;
}
