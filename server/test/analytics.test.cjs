const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
Object.assign(process.env, {
    NODE_ENV: "test", CLIENT_URL: "http://localhost:5173",
    DATABASE_URL: "postgresql://test:test@127.0.0.1:5432/test", REDIS_URL: "redis://127.0.0.1:6379",
    GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_REDIRECT_URI: "http://localhost:5000/api/auth/google/callback",
    JWT_SECRET: "test-only-secret-" + "a".repeat(48), JWT_EXPIRES_IN: "1d",
});
const now = new Date("2027-01-15T12:00:00Z");
const all = { range: "all", source: "ALL" };
const application = (id, status, extra = {}) => ({
    id, userId: "owner", company: "Example", role: "Engineer", status, source: "MANUAL",
    appliedAt: new Date("2027-01-15"), history: [], ...extra,
});
const calls = [];
let applications = [], events = [], activity = [];
function matches(row, where) {
    return row && Object.entries(where).every(([key, value]) => {
        if (key === "appliedAt") return row.appliedAt >= value.gte && row.appliedAt < value.lt;
        if (key === "status" && value.in) return value.in.includes(row.status);
        return row[key] === value;
    });
}
function upcomingWhere(event, where) {
    return matches(applications.find(a => a.id === event.application.id), where.application) &&
        where.OR.some(rule => event.dateOnly === rule.dateOnly && event.startsAt >= rule.startsAt.gte);
}
const prisma = {
    application: { async findMany(query) {
        calls.push(["apps", query]);
        return applications.filter(a => matches(a, query.where));
    } },
    event: {
        async findMany(query) {
            calls.push(["events", query]);
            return events.filter(e => upcomingWhere(e, query.where)).sort((a,b) => a.startsAt-b.startsAt).slice(0, query.take);
        },
        async count(query) { calls.push(["count", query]); return events.filter(e => upcomingWhere(e, query.where)).length; },
    },
    statusHistory: { async findMany(query) {
        calls.push(["history", query]);
        return activity.filter(h => matches(applications.find(a => a.id === h.application.id), query.where.application))
            .sort((a,b) => b.changedAt-a.changedAt).slice(0, query.take);
    } },
    async $transaction(fn, options) { calls.push(["transaction", options]); return fn(this); },
};
require.cache[require.resolve("../dist/config/db")] = { exports: { __esModule: true, prisma } };
const { buildTrend, getCohortFilter, summarizeApplications, getAnalytics } = require("../dist/services/analytics.service");
const { analyticsQuerySchema } = require("../dist/validators/analytics.validator");
const { issueSession } = require("../dist/utils/session");
const app = require("../dist/app").default;
let server, base;
before(async () => {
    await new Promise(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
    base = "http://127.0.0.1:" + server.address().port + "/api/analytics";
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });

test("validates filters strictly and defaults to all dates and sources", () => {
    assert.deepEqual(analyticsQuerySchema.parse({}), all);
    for (const query of [{range:"1"}, {source:"other"}, {userId:"victim"}, {range:["7","30"]}])
        assert.equal(analyticsQuerySchema.safeParse(query).success, false);
});
test("date cohort includes seven UTC days and uses authenticated owner", () => {
    assert.deepEqual(getCohortFilter("owner", {range:"7", source:"GMAIL"}, now), {
        userId:"owner", appliedAt:{gte:new Date("2027-01-09"),lt:new Date("2027-01-16")},source:"GMAIL",
    });
    assert.deepEqual(getCohortFilter("owner", all, now), {userId:"owner"});
});
test("milestones count distinct applications, current statuses and skipped stages", () => {
    const rows = [
        application("1","REJECTED",{company:"  Example  Ltd ", history:[
            {previousStatus:"AVAILABLE",newStatus:"INTERVIEW"}, {previousStatus:"INTERVIEW",newStatus:"INTERVIEW"},
            {previousStatus:"INTERVIEW",newStatus:"INTERVIEW"}, {previousStatus:"INTERVIEW",newStatus:"REJECTED"},
        ]}),
        application("2","ACCEPTED",{company:"example ltd",source:"GMAIL"}),
        application("3","ASSESSMENT",{company:"Another",history:[{previousStatus:"AVAILABLE",newStatus:"ASSESSMENT"}]}),
        application("4","AVAILABLE",{company:"Another"}),
    ];
    const result = summarizeApplications(rows, all, now);
    assert.deepEqual(result.summary,{total:4, active:2, companies:2, interviews:1, rejected:1, accepted:1, interviewRate:25, rejectionRate:25, acceptanceRate:25});
    assert.deepEqual(result.funnel.map(x=>[x.stage,x.count]), [["TRACKED",4],["AVAILABLE",3],["ASSESSMENT",1],["INTERVIEW",1],["REJECTED",1],["ACCEPTED",1]]);
    assert.equal(result.statusDistribution.length,5);
    assert.equal(result.statusDistribution.find(x=>x.status==="INTERVIEW").count,0);
    assert.equal(result.statusDistribution.reduce((n,x)=>n+x.count,0),4);
    assert.equal(result.sourceDistribution.find(x=>x.source==="GMAIL").count,1);
    assert.equal(result.companyStats.find(x=>x.company==="Example Ltd").accepted,1);
});
test("empty analytics has zero counts and null rather than misleading rates", () => {
    const result = summarizeApplications([],all,now);
    assert.equal(result.summary.total,0);
    assert.equal(result.summary.acceptanceRate,null);
    assert.equal(result.summary.rejectionRate,null);
    assert.ok(result.funnel.every(x=>x.count===0 && x.rate===null));
    assert.ok(result.trend.points.every(x=>x.total===0));
    assert.deepEqual(result.companyStats,[]);
});
test("company table is limited to ten while distinct count includes all", () => {
    const rows = Array.from({length:12},(_,i)=>application(String(i),"AVAILABLE",{company:"Company "+i}));
    rows.push(application("13","INTERVIEW",{company:" COMPANY  11 "}));
    const result = summarizeApplications(rows,all,now);
    assert.equal(result.summary.companies,12);
    assert.equal(result.companyStats.length,10);
    assert.equal(result.companyStats[0].total,2);
});
test("daily trend zero fills, separates sources and honors boundary dates", () => {
    const rows = [
        application("a","AVAILABLE",{appliedAt:new Date("2027-01-09T00:00:00Z")}),
        application("b","AVAILABLE",{appliedAt:new Date("2027-01-15T23:59:59Z"),source:"GMAIL"}),
        application("c","AVAILABLE",{appliedAt:new Date("2027-01-08T23:59:59Z")}),
        application("d","AVAILABLE",{appliedAt:new Date("2027-01-16T00:00:00Z")}),
    ];
    const trend = buildTrend(rows,"7",now);
    assert.equal(trend.points.length,7);
    assert.equal(trend.points[0].manual,1);
    assert.equal(trend.points[6].gmail,1);
    assert.equal(trend.points[3].total,0);
    assert.equal(trend.points.reduce((n,x)=>n+x.total,0),2);
});
test("all-time chart spans twelve months; 90-day buckets are contiguous", () => {
    const monthly = buildTrend([],"all",now);
    assert.equal(monthly.points.length,12);
    assert.equal(monthly.startDate,"2026-02-01");
    assert.equal(monthly.endDate,"2027-01-15");
    const weekly = buildTrend([],"90",now);
    assert.equal(weekly.points.length,13);
    assert.equal(weekly.startDate,"2026-10-18");
    assert.equal(weekly.points.at(-1).endDate,"2027-01-15");
    for(let i=1;i<weekly.points.length;i++) assert.equal(new Date(weekly.points[i].date)-new Date(weekly.points[i-1].endDate),86400000);
});
test("snapshot scopes upcoming active dates and history to selected owner and source", async () => {
    applications = [
        application("a","INTERVIEW",{source:"GMAIL"}), application("b","REJECTED",{source:"GMAIL"}),
        application("c","INTERVIEW",{userId:"other",source:"GMAIL"}),
        application("d","AVAILABLE"), application("e","AVAILABLE",{source:"GMAIL",appliedAt:new Date("2026-09-01")}),
    ];
    const event = (id,appId,startsAt,dateOnly=false) => ({id, type:"INTERVIEW", application:{id:appId},startsAt:new Date(startsAt),dateOnly});
    events = [
        event("date-only","a","2027-01-15",true), event("future","a","2027-01-16"),
        event("past","a","2027-01-15T11:59:00Z"), event("terminal","b","2027-01-17"),
        event("other","c","2027-01-17"), event("manual","d","2027-01-17"), event("outside","e","2027-01-17"),
        ...Array.from({length:7},(_,i)=>event("later-"+i,"a","2027-02-01")),
    ];
    activity=applications.map(a=>({id:"history-"+a.id,application:{id:a.id},changedAt:now,newStatus:a.status,previousStatus:null}));
    calls.length=0;
    const result=await getAnalytics("owner",{range:"7",source:"GMAIL"},now);
    assert.equal(result.summary.total,2);
    assert.equal(result.upcomingCount,9);
    assert.equal(result.upcoming.length,6);
    assert.deepEqual(result.upcoming.slice(0,2).map(e=>e.id),["date-only","future"]);
    assert.deepEqual(result.activity.map(h=>h.application.id),["a","b"]);
    assert.equal(calls[0][1].isolationLevel,"RepeatableRead");
    assert.deepEqual(Object.keys(calls.find(c=>c[0]==="apps")[1].select).sort(),["appliedAt","company","history","id","source","status"]);
    assert.equal(calls.find(c=>c[0]==="history")[1].take,8);
});
test("HTTP endpoint rejects missing and invalid session and unsafe query parameters",async () => {
    assert.equal((await fetch(base)).status,401);
    assert.equal((await fetch(base,{headers:{cookie:"placehub_session=invalid"}})).status,401);
    const headers={cookie:"placehub_session="+issueSession("owner")};
    for(const query of ["?userId=other","?range=7&range=30","?source=ALL%20","?range=999"])
        assert.equal((await fetch(base+query,{headers})).status,400);
});
test("HTTP endpoint separates users and supports filtered and empty results",async () => {
    applications=[application("own","INTERVIEW",{source:"GMAIL",appliedAt:new Date()}),application("other","INTERVIEW",{userId:"other",company:"Private"}),application("manual","AVAILABLE")];
    events=[]; activity=[];
    const get = async (who,query="") => {
        const response=await fetch(base+query,{headers:{cookie:"placehub_session="+issueSession(who)}});
        assert.equal(response.status,200);
        return response.json();
    };
    const result=await get("owner","?range=7&source=GMAIL");
    assert.equal(result.summary.total,1);
    assert.equal(result.companyStats[0].company,"Example");
    assert.equal((await get("other")).summary.interviews,1);
    assert.equal((await get("empty")).summary.total,0);
    assert.equal((await get("owner")).summary.total,2);
    assert.ok(!JSON.stringify(result).includes("Private"));
});
