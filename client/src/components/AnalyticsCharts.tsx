import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { STATUS_LABELS, type ApplicationStatus } from "../types/application";
import type { Analytics, TrendPoint } from "../types/analytics";

const colors: Record<ApplicationStatus, string> = {
    APPLIED: "#3b82f6", SHORTLISTED: "#8b5cf6", ASSESSMENT: "#d97706",
    INTERVIEW: "#6366f1", OFFER: "#0d9488", ACCEPTED: "#16a34a",
    REJECTED: "#dc2626", WITHDRAWN: "#94a3b8",
};
const manualColor = "#2563eb";
const gmailColor = "#0d9488";
const shortDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const monthDate = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const fromDate = (date: string) => new Date(date + "T00:00:00Z");

function periodLabel(point: TrendPoint) {
    return fullDate.format(fromDate(point.date)) + (point.date === point.endDate ? "" : " – " + fullDate.format(fromDate(point.endDate)));
}

export function ApplicationTrend({ trend }: { trend: Analytics["trend"] }) {
    const values = trend.points;
    const count = values.reduce((sum, point) => sum + point.total, 0);
    return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-semibold text-slate-950">Application activity</h2>
                <p className="mt-1 text-xs text-slate-500">{trend.unit === "month" ? "Last 12 calendar months" : trend.unit === "week" ? "7-day buckets" : "Daily applications"} · based on applied date (UTC)</p></div>
            <span className="text-2xl font-semibold tabular-nums text-slate-950">{count}<span className="ml-1 text-xs font-normal text-slate-500"> in chart</span></span>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: manualColor }}/>Manual</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: gmailColor }}/>Gmail</span>
        </div>
        {count === 0 ? <div className="my-4 grid h-56 place-items-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">No applications in this chart period.</div> :
            <div className="mt-4 h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={values} accessibilityLayer margin={{ top: 8, right: 4, left: -15, bottom: 4 }} maxBarSize={30}>
                        <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 4"/>
                        <XAxis dataKey="date" tickFormatter={(date: string) => trend.unit === "month" ? monthDate.format(fromDate(date)) : shortDate.format(fromDate(date))} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} minTickGap={24}/>
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} domain={[0, "auto"]}/>
                        <Tooltip labelFormatter={label => { const point = values.find(v => v.date === label); return point ? periodLabel(point) : String(label); }} contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }} cursor={{ fill: "#f1f5f9" }}/>
                        <Bar dataKey="manual" name="Manual" fill={manualColor} stackId="sources" isAnimationActive={false}/>
                        <Bar dataKey="gmail" name="Gmail" fill={gmailColor} stackId="sources" isAnimationActive={false}/>
                    </BarChart>
                </ResponsiveContainer>
            </div>}
        <details className="mt-2 text-xs text-slate-500">
            <summary className="cursor-pointer font-medium text-blue-700">View chart data</summary>
            <div className="mt-2 max-h-56 overflow-auto">
                <table className="w-full text-left"><thead className="sticky top-0 bg-white"><tr className="border-b border-slate-200"><th className="py-1 pr-2">Period</th><th className="text-right">Manual</th><th className="pl-2 text-right">Gmail</th><th className="pl-2 text-right">Total</th></tr></thead><tbody>
                    {values.map(point => <tr className="border-b border-slate-100" key={point.date}><td className="py-1 pr-2">{periodLabel(point)}</td><td className="text-right tabular-nums">{point.manual}</td><td className="pl-2 text-right tabular-nums">{point.gmail}</td><td className="pl-2 text-right tabular-nums">{point.total}</td></tr>)}
                </tbody></table>
            </div>
        </details>
    </section>;
}

export function StatusDistribution({ data }: { data: Analytics["statusDistribution"] }) {
    const total = data.reduce((sum, row) => sum + row.count, 0);
    const values = data.filter(row => row.count > 0).map(row => ({ ...row, name: STATUS_LABELS[row.status], color: colors[row.status] }));
    return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="font-semibold text-slate-950">Current status</h2>
        <p className="mt-1 text-xs text-slate-500">Snapshot of the selected applications</p>
        <div className="relative mx-auto mt-2 h-[166px] w-full max-w-64" aria-label={`${total} applications in total`}>
            {total ? <ResponsiveContainer width="100%" height="100%">
                <PieChart accessibilityLayer>
                    <Pie data={values} dataKey="count" nameKey="name" innerRadius="62%" outerRadius="94%" paddingAngle={values.length > 1 ? 2 : 0} stroke="none" startAngle={90} endAngle={-270} isAnimationActive={false}>
                        {values.map(value => <Cell key={value.status} fill={value.color}/>)}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }}/>
                </PieChart>
            </ResponsiveContainer> : <div className="absolute inset-2 mx-auto aspect-square h-[150px] rounded-full border-[19px] border-slate-100"/>}
            <div className="pointer-events-none absolute inset-0 grid place-items-center"><div className="text-center"><p className="text-2xl font-semibold tabular-nums text-slate-950">{total}</p><p className="text-[11px] text-slate-500">Applications</p></div></div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
            {data.map(row => <div key={row.status} className="flex min-w-0 items-center justify-between gap-1 text-xs"><span className="flex min-w-0 items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colors[row.status] }}/><span className="text-slate-700">{STATUS_LABELS[row.status]}</span></span><span className="font-semibold tabular-nums text-slate-950">{row.count}</span></div>)}
        </div>
    </section>;
}

export function RecruitmentFunnel({ data, summary }: { data: Analytics["funnel"]; summary: Analytics["summary"] }) {
    const labels: Record<Analytics["funnel"][number]["stage"], string> = { TRACKED: "Applications tracked", SHORTLISTED: "Shortlisted", ASSESSMENT: "Assessment", INTERVIEW: "Interview", OFFER: "Offer received", ACCEPTED: "Accepted" };
    const styles = ["#334155", "#6366f1", "#8b5cf6", "#2563eb", "#0d9488", "#16a34a"];
    const percent = (value: number | null) => value === null ? "—" : `${value}%`;
    return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="font-semibold text-slate-950">Recruitment funnel</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">Unique applications with each milestone recorded, including history. Stages can be skipped.</p>
        <div className="mt-4 space-y-3.5">
            {data.map((item, i) => <div key={item.stage}>
                <div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="font-medium text-slate-700">{labels[item.stage]}</span><span className="tabular-nums text-slate-600"><b className="text-slate-950">{item.count}</b> · {percent(item.rate)}</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><div className="h-full rounded-full" style={{ width: `${item.rate ?? 0}%`, background: styles[i] }}/></div>
            </div>)}
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4">
            {[{ label:"Interview rate", value:summary.interviewRate },{ label:"Offer rate", value:summary.offerRate },{ label:"Offer acceptance", value:summary.acceptanceRate }].map(item => <div key={item.label} className="rounded-lg bg-slate-50 p-2 sm:p-3"><p className="text-lg font-semibold tabular-nums text-slate-950">{percent(item.value)}</p><p className="text-[11px] leading-4 text-slate-500">{item.label}</p></div>)}
        </div>
        <p className="mt-2 text-[11px] leading-4 text-slate-500">Interview and offer rates use tracked applications. Acceptance uses offer recipients, including accepted applications.</p>
    </section>;
}

export function CompanyStatistics({ data, companyCount }: { data: Analytics["companyStats"]; companyCount: number }) {
    return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-950">Company activity</h2><p className="mt-1 text-xs text-slate-500">Most applied-to companies</p></div><span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">{companyCount} {companyCount === 1 ? "company" : "companies"}</span></div>
        {data.length === 0 ? <div className="mt-5 rounded-lg border border-dashed border-slate-200 py-12 text-center text-sm text-slate-500">No company data yet.</div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="pb-2 pr-4 font-medium">Company</th><th className="pb-2 pl-2 text-right font-medium">Tracked</th><th className="pb-2 pl-2 text-right font-medium">Active</th><th className="pb-2 pl-2 text-right font-medium">Offers</th></tr></thead>
            <tbody>{data.map(company => <tr key={company.company} className="border-b border-slate-100 last:border-0"><th className="max-w-60 break-words py-3 pr-4 text-left text-sm font-medium text-slate-800">{company.company}</th><td className="py-3 pl-2 text-right tabular-nums">{company.total}</td><td className="py-3 pl-2 text-right tabular-nums text-slate-600">{company.active}</td><td className="py-3 pl-2 text-right tabular-nums text-teal-700">{company.offers}</td></tr>)}</tbody>
        </table>{companyCount > data.length && <p className="mt-3 text-xs text-slate-500">Showing the top {data.length} of {companyCount} companies.</p>}</div>}
    </section>;
}
