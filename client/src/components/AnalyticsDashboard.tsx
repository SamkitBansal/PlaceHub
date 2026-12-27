import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowRight, Award, BriefcaseBusiness, CalendarDays, ChevronRight, Clock3, RefreshCw, UsersRound } from "lucide-react";
import { analyticsQueryKey, getAnalytics } from "../api/analytics";
import { getErrorMessage } from "../api/client";
import type { AnalyticsFilters, AnalyticsRange, AnalyticsSource } from "../types/analytics";
import { STATUS_LABELS } from "../types/application";
import { eventLabel, formatEventDate } from "../utils/event";
import { ApplicationDetails } from "./ApplicationDetails";
import { ApplicationTrend, StatusDistribution, RecruitmentFunnel, CompanyStatistics } from "./AnalyticsCharts";

const dateFormatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
const controls = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";
const percent = (value: number | null) => value === null ? "No data yet" : `${value}% of tracked applications`;

export function AnalyticsDashboard({ userId, onOpenApplications }: { userId: string; onOpenApplications: () => void }) {
    const [filters, setFilters] = useState<AnalyticsFilters>({ range: "all", source: "ALL" });
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const query = useQuery({
        queryKey: [...analyticsQueryKey(userId), filters.range, filters.source],
        queryFn: () => getAnalytics(filters),
        retry: false,
    });
    const data = query.data;
    return <section className="mt-7 space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Placement overview</h1>
                <p className="mt-1 text-sm text-slate-500">Track your applications, recruitment milestones and upcoming dates.</p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">Applied date
                    <select className={controls} value={filters.range} onChange={event => setFilters(p => ({ ...p, range: event.target.value as AnalyticsRange }))}>
                        <option value="all">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
                    </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">Source
                    <select className={controls} value={filters.source} onChange={event => setFilters(p => ({ ...p, source: event.target.value as AnalyticsSource }))}>
                        <option value="ALL">All sources</option><option value="MANUAL">Manual</option><option value="GMAIL">Gmail</option>
                    </select>
                </label>
                <button type="button" aria-label="Refresh analytics" title="Refresh" disabled={query.isFetching} onClick={() => void query.refetch()} className={controls + " flex h-[38px] items-center gap-2 disabled:opacity-50"}><RefreshCw size={15} className={query.isFetching ? "animate-spin" : ""}/><span className="hidden sm:inline">Refresh</span></button>
            </div>
        </header>

        {query.isPending && <div role="status" className="grid grid-cols-2 gap-3 lg:grid-cols-5"><span className="sr-only">Loading analytics…</span>{[0,1,2,3,4].map(i => <div key={i} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"><div className="mb-4 h-4 w-2/3 rounded bg-slate-100"/><div className="h-8 w-1/2 rounded bg-slate-100"/></div>)}</div>}
        {query.isError && <div role="alert" className="rounded-xl border border-red-200 bg-white p-5"><h2 className="font-medium text-red-800">Could not load analytics</h2><p className="mt-1 text-sm text-red-700">{getErrorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="mt-3 text-sm font-semibold text-blue-700">Try again</button></div>}

        {data && <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                {[
                    { label: "Applications", value: data.summary.total, icon: BriefcaseBusiness, bg:"bg-blue-50", text:"text-blue-700", detail: `${data.summary.companies} distinct companies` },
                    { label: "Active", value: data.summary.active, icon: Activity, bg:"bg-indigo-50", text:"text-indigo-700", detail: "Currently in progress" },
                    { label: "Interviews reached", value: data.summary.interviews, icon: UsersRound, bg:"bg-violet-50", text:"text-violet-700", detail: percent(data.summary.interviewRate) },
                    { label: "Offers reached", value: data.summary.offers, icon: Award, bg:"bg-teal-50", text:"text-teal-700", detail: `${data.summary.accepted} accepted (ever)` },
                    { label: "Upcoming dates", value: data.upcomingCount, icon: CalendarDays, bg:"bg-amber-50", text:"text-amber-700", detail: "Active applications" },
                ].map(metric => <article key={metric.label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold text-slate-600 sm:text-sm">{metric.label}</p><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${metric.bg} ${metric.text}`}><metric.icon size={16}/></span></div>
                    <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-slate-950">{metric.value}</p>
                    <p className="mt-1 text-xs leading-4 text-slate-500">{metric.detail}</p>
                </article>)}
            </div>

            {data.summary.total === 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4"><p className="text-sm text-blue-950">{filters.range === "all" && filters.source === "ALL" ? "No applications yet. Add one manually or import recruitment emails to start tracking." : "No applications match these filters. Try all dates and sources."}</p>{filters.range === "all" && filters.source === "ALL" ? <button onClick={onOpenApplications} className="flex items-center gap-1.5 text-sm font-semibold text-blue-800">Open applications <ArrowRight size={15}/></button> : <button onClick={() => setFilters({range:"all",source:"ALL"})} className="text-sm font-semibold text-blue-800">Clear filters</button>}</div>}

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                <ApplicationTrend trend={data.trend}/>
                <StatusDistribution data={data.statusDistribution}/>
            </div>

            <div className="grid gap-5 xl:grid-cols-2">
                <RecruitmentFunnel data={data.funnel} summary={data.summary}/>
                <CompanyStatistics data={data.companyStats} companyCount={data.summary.companies}/>
            </div>

            <div className="grid gap-5 xl:grid-cols-2">
                <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                        <div><h2 className="flex items-center gap-2 font-semibold text-slate-950"><CalendarDays size={17} className="text-blue-700"/>Upcoming recruitment dates</h2><p className="mt-1 text-xs text-slate-500">Only active applications; verify AI-extracted dates.</p></div>
                        <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">{data.upcomingCount}</span>
                    </div>
                    {data.upcoming.length === 0 ? <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No upcoming dates in this selection.</p> :
                        <ul className="mt-3 divide-y divide-slate-100">{data.upcoming.map(event => <li key={event.id}>
                            <button onClick={() => setSelectedId(event.application.id)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-slate-50 focus-visible:outline-blue-500">
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700"><CalendarDays size={17}/></span>
                                <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold text-slate-900">{event.application.company}</span><span className="block break-words text-xs text-slate-500">{event.application.role}</span><span className="mt-1 block text-xs font-medium text-slate-700">{eventLabel(event.type)} · {formatEventDate(event)}</span></span><ChevronRight size={16} className="shrink-0 text-slate-400"/>
                            </button>
                        </li>)}</ul>}
                    {data.upcomingCount > data.upcoming.length && <button onClick={onOpenApplications} className="mt-3 flex items-center gap-1 text-sm font-semibold text-blue-700">View applications & events <ArrowRight size={15}/></button>}
                </section>

                <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <h2 className="flex items-center gap-2 font-semibold text-slate-950"><Clock3 size={17} className="text-blue-700"/>Recent status activity</h2>
                    <p className="mt-1 text-xs text-slate-500">Latest recorded transitions for the selected applications</p>
                    {data.activity.length === 0 ? <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No status history recorded yet.</p> :
                        <ul className="mt-3 divide-y divide-slate-100">{data.activity.map(item => <li key={item.id}>
                            <button onClick={() => setSelectedId(item.application.id)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-slate-50 focus-visible:outline-blue-500">
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><Activity size={16}/></span>
                                <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold text-slate-900">{item.application.company}</span><span className="block break-words text-xs text-slate-500">{item.application.role}</span>
                                    <span className="mt-1 block text-xs font-medium text-slate-700">{item.previousStatus ? `${STATUS_LABELS[item.previousStatus]} → ${STATUS_LABELS[item.newStatus]}` : `Created as ${STATUS_LABELS[item.newStatus]}`}</span><span className="mt-0.5 block text-[11px] text-slate-500">{dateFormatter.format(new Date(item.changedAt))}</span></span>
                                <ChevronRight size={16} className="shrink-0 text-slate-400"/>
                            </button>
                        </li>)}</ul>}
                </section>
            </div>
            <p className="text-xs text-slate-500">Last refreshed {dateFormatter.format(new Date(data.generatedAt))}. Date filters select applications by applied date; milestones include their recorded history. Gmail-derived applied dates can be estimates.</p>
        </>}
        {selectedId && <ApplicationDetails key={selectedId} userId={userId} id={selectedId} onClose={() => setSelectedId(null)}/>}
    </section>;
}
