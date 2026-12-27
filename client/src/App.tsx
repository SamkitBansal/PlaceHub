import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { BriefcaseBusiness, LogOut, ShieldCheck } from "lucide-react";
import { getCurrentUser, type User } from "./auth";
import { api } from "./api/client";
import { applicationQueryKey } from "./api/application";
import { EventList } from "./components/EventList";
import { eventQueryKey } from "./api/extraction";
import { GmailConnect } from "./components/GmailConnect";
import { gmailQueryKey } from "./api/gmail";
import { AnalyticsDashboard } from "./components/AnalyticsDashboard";
import { analyticsQueryKey } from "./api/analytics";
import { ApplicationBoard } from "./components/ApplicationBoard";

function Brand() { return <div className="flex items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-700 text-white"><BriefcaseBusiness size={18}/></span><span className="text-lg font-semibold tracking-tight text-slate-950">PlaceHub</span></div>; }
function Loading() { return <main className="grid min-h-screen place-items-center bg-[#f6f8fb]"><p className="text-sm text-slate-500">Loading your PlaceHub workspace…</p></main>; }
function Login() { const q=useQuery({queryKey:["currentUser"],queryFn:getCurrentUser,retry:false}); const loc=useLocation(); if(q.isLoading)return <Loading/>; if(q.data)return <Navigate to="/dashboard" replace/>; const reason=new URLSearchParams(loc.search).get("error"); const authMessage=reason==="cancelled"?"Google sign-in was cancelled. Try again.":reason?"Sign-in could not be completed. Please try again.":q.isError?"Cannot connect to PlaceHub. Check that the backend is running.":null; return <main className="flex min-h-screen items-center justify-center bg-[#f6f8fb] px-5"><section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-[0_24px_80px_-40px_rgba(15,23,42,.25)] sm:p-10"><Brand/><div className="mt-10"><p className="text-sm font-semibold text-blue-700">YOUR JOB SEARCH, IN ONE PLACE</p><h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Welcome to PlaceHub</h1><p className="mt-3 leading-6 text-slate-500">Keep your next opportunity organized from the first application to the final decision.</p></div><a href={`${api.defaults.baseURL}/auth/google`} className="mt-8 flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-100"><span className="grid h-5 w-5 place-items-center rounded-full bg-white text-xs font-bold text-blue-700">G</span>Sign in with Google</a>{authMessage&&<p role="alert" className="mt-4 text-center text-sm text-red-700">{authMessage}</p>}<div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400"><ShieldCheck size={15}/>Secure sign-in with a protected session cookie.</div></section></main>; }
function Protected({children}:{children:React.ReactNode}) { const q=useQuery({queryKey:["currentUser"],queryFn:getCurrentUser,retry:false}); const loc=useLocation(); if(q.isLoading)return <Loading/>; if(q.isError||!q.data)return <Navigate to="/login" replace state={{from:loc.pathname}}/>; return <>{children}</>; }
function Dashboard() {
    const q = useQuery({ queryKey: ["currentUser"], queryFn: getCurrentUser, retry: false });
    const client = useQueryClient();
    const user = q.data as User;
    const location = useLocation();
    const [tab, setTab] = useState<"overview" | "applications" | "gmail">(() => new URLSearchParams(location.search).has("gmail") ? "gmail" : "overview");
    const [busy, setBusy] = useState(false);
    const [logoutError, setLogoutError] = useState("");

    async function logout() {
        setBusy(true);
        setLogoutError("");
        try {
            await client.cancelQueries({ queryKey: ["currentUser"] });
            await api.post("/auth/logout");
            await client.cancelQueries({ queryKey: applicationQueryKey(user.id) });
            client.removeQueries({ queryKey: applicationQueryKey(user.id) });
            await client.cancelQueries({ queryKey: gmailQueryKey(user.id) });
            client.removeQueries({ queryKey: gmailQueryKey(user.id) });
            await client.cancelQueries({queryKey:eventQueryKey(user.id)});
            client.removeQueries({queryKey:eventQueryKey(user.id)});
            await client.cancelQueries({queryKey:analyticsQueryKey(user.id)});
            client.removeQueries({queryKey:analyticsQueryKey(user.id)});
            client.setQueryData(["currentUser"], null);
        } catch {
            setLogoutError("Sign-out failed. Please try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="min-h-screen bg-[#f6f8fb]">
            <header className="border-b border-slate-200 bg-white">
                <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
                    <Brand/>
                    <div className="flex items-center gap-3">
                        {user.avatar ? <img src={user.avatar} alt="" className="h-9 w-9 rounded-full bg-slate-200 object-cover"/> :
                            <div className="grid h-9 w-9 place-items-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">{user.name?.[0]?.toUpperCase()}</div>}
                        <div className="hidden text-sm sm:block">
                            <p className="font-medium text-slate-900">{user.name}</p>
                            <p className="text-xs text-slate-500">{user.email}</p>
                        </div>
                        <button onClick={logout} disabled={busy}
                            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50">
                            <LogOut size={16}/>{busy ? "Signing out…" : "Sign out"}
                        </button>
                    </div>
                </div>
            </header>
            <div className="mx-auto max-w-[1600px] px-5 pb-12 sm:px-8">
                {logoutError && <p role="alert" className="mt-4 text-sm text-red-700">{logoutError}</p>}
                <nav aria-label="Workspace" className="mt-6 flex gap-1 border-b border-slate-200 sm:gap-2">
                    <button onClick={() => setTab("overview")} aria-current={tab === "overview" ? "page" : undefined} className={`border-b-2 px-3 py-3 text-sm font-semibold sm:px-4 ${tab === "overview" ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500"}`}>Overview</button>
                    <button onClick={() => setTab("applications")} aria-current={tab === "applications" ? "page" : undefined} className={`border-b-2 px-3 py-3 text-sm font-semibold sm:px-4 ${tab === "applications" ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500"}`}>Applications</button>
                    <button onClick={() => setTab("gmail")} aria-current={tab === "gmail" ? "page" : undefined} className={`border-b-2 px-3 py-3 text-sm font-semibold sm:px-4 ${tab === "gmail" ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500"}`}>Gmail</button>
                </nav>
                {tab === "overview" ? <AnalyticsDashboard key={user.id} userId={user.id} onOpenApplications={() => setTab("applications")}/> : tab === "applications" ? <><ApplicationBoard key={user.id} userId={user.id}/><EventList userId={user.id}/></> : <GmailConnect key={user.id} userId={user.id}/>}
            </div>
        </main>
    );
}
export default function App() { return <BrowserRouter><Routes><Route path="/login" element={<Login/>}/><Route path="/dashboard" element={<Protected><Dashboard/></Protected>}/><Route path="*" element={<Navigate to="/dashboard" replace/>}/></Routes></BrowserRouter>; }
