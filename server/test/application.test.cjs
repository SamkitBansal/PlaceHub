const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

Object.assign(process.env, {
    NODE_ENV: "test",
    CLIENT_URL: "http://localhost:5173",
    DATABASE_URL: "postgresql://test:test@127.0.0.1:5432/test",
    REDIS_URL: "redis://127.0.0.1:6379",
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_REDIRECT_URI: "http://localhost:5000/api/auth/google/callback",
    JWT_SECRET: "test-only-secret-" + "a".repeat(48),
    JWT_EXPIRES_IN: "1d",
});

// Test the real HTTP routes, middleware and services against an isolated mock
// database. Do not connect to the user's actual PostgreSQL database.
let applications = [], history = [], sequence = 0;
const matches = (item, where) => Object.entries(where).every(([key, value]) => item[key] === value);
function addHistory(data) {
    const row = { id: "history-" + ++sequence, previousStatus: null, changedAt: new Date(Date.now() + sequence), ...data };
    history.push(row);
    return row;
}
const prisma = {
    application: {
        async create({ data }) {
            const { history: initialHistory, ...fields } = data;
            const row = {
                id: "app-" + ++sequence, location: null, jobUrl: null, notes: null,
                appliedAt: new Date(), createdAt: new Date(), updatedAt: new Date(), ...fields,
            };
            applications.push(row);
            if (initialHistory) addHistory({ applicationId: row.id, ...initialHistory.create });
            return row;
        },
        async findMany({ where }) {
            return applications.filter(row => matches(row, where));
        },
        async findFirst({ where, include }) {
            const row = applications.find(row => matches(row, where));
            if (!row) return null;
            return include?.history
                ? { ...row, history: history.filter(item => item.applicationId === row.id).sort((a, b) => b.changedAt - a.changedAt) }
                : { ...row };
        },
        async updateMany({ where, data }) {
            const rows = applications.filter(row => matches(row, where));
            rows.forEach(row => Object.assign(row, data));
            return { count: rows.length };
        },
        async deleteMany({ where }) {
            const rows = applications.filter(row => matches(row, where));
            const ids = new Set(rows.map(row => row.id));
            applications = applications.filter(row => !ids.has(row.id));
            history = history.filter(row => !ids.has(row.applicationId));
            return { count: rows.length };
        }
    },
    statusHistory: { async create({ data }) { return addHistory(data); } },
    async $transaction(fn) {
        const snapshot = structuredClone({ applications, history });
        try {
            return await fn(this);
        } catch (error) {
            ({ applications, history } = snapshot);
            throw error;
        }
    }
};
require.cache[require.resolve("../dist/config/db")] = { exports: { __esModule: true, prisma } };

const { issueSession } = require("../dist/utils/session");
const app = require("../dist/app").default;
let server, base;
before(async () => {
    await new Promise(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
    base = "http://127.0.0.1:" + server.address().port + "/api/applications";
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });

function request(path = "", { user = "owner", method = "GET", body, origin = process.env.CLIENT_URL } = {}) {
    const headers = { origin };
    if (user) headers.cookie = "placehub_session=" + issueSession(user);
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function create(body = { company: "Example", role: "Engineer" }, user = "owner") {
    const response = await request("", { method: "POST", body, user });
    assert.equal(response.status, 201);
    return response.json();
}

test("all application routes require authentication", async () => {
    for (const [method, path, body] of [
        ["GET", ""], ["POST", "", {}], ["GET", "/app-1"],
        ["PATCH", "/app-1", {}], ["PATCH", "/app-1/status", {}], ["DELETE", "/app-1"]
    ]) {
        assert.equal((await request(path, { method, body, user: null })).status, 401);
    }
});

test("cookie-authenticated writes reject untrusted origins", async () => {
    const response = await request("", { method: "POST", body: { company: "Example", role: "Engineer" }, origin: "https://untrusted.example" });
    assert.equal(response.status, 403);
});

test("creation validates input and rejects unknown/server-controlled fields", async () => {
    for (const body of [
        { company: "   ", role: "Engineer" },
        { company: "Example", role: "" },
        { company: "Example", role: "Engineer", userId: "other-user" },
        { company: "Example", role: "Engineer", source: "GMAIL" },
        { company: "Example", role: "Engineer", jobUrl: "javascript:alert(1)" },
        { company: "Example", role: "Engineer", appliedAt: null },
        { company: "Example", role: "Engineer", appliedAt: "2026-02-30" },
        { company: "Example", role: "Engineer", status: "UNKNOWN" },
        { company: "Example", role: "Engineer", companyName: "Other" },
    ]) {
        const response = await request("", { method: "POST", body });
        assert.equal(response.status, 400, JSON.stringify(body));
    }
});

test("create, list and detail record initial status and enforce ownership", async () => {
    const row = await create({ company: "  Example Ltd  ", role: "Engineer", appliedAt: "2026-12-23" });
    assert.equal(row.company, "Example Ltd");
    assert.equal(row.status, "AVAILABLE");
    assert.equal(row.source, "MANUAL");
    assert.equal(row.userId, "owner");
    assert.equal(row.appliedAt, "2026-12-23T00:00:00.000Z");
    await create({ company: "Private", role: "Engineer", status: "ACCEPTED" }, "other");
    const list = await (await request()).json();
    assert.ok(list.some(item => item.id === row.id));
    assert.ok(list.every(item => item.userId === "owner"));
    const detail = await (await request("/" + row.id)).json();
    assert.equal(detail.history.length, 1);
    assert.equal(detail.history[0].previousStatus, null);
    assert.equal(detail.history[0].newStatus, "AVAILABLE");
    assert.equal((await request("/" + row.id, { user: "other" })).status, 404);
});

test("edit clears optional fields, rejects status bypass and limits editing to the owner", async () => {
    const row = await create({ company: "Editable", role: "Engineer", location: "Delhi", jobUrl: "https://example.com/job" });
    for (const body of [{}, { status: "ASSESSMENT" }, { userId: "other" }]) {
        assert.equal((await request("/" + row.id, { method: "PATCH", body })).status, 400);
    }
    assert.equal((await request("/" + row.id, { user: "other", method: "PATCH", body: { role: "Other" } })).status, 404);
    const response = await request("/" + row.id, { method: "PATCH", body: { role: "Developer", location: null, jobUrl: null, notes: "Updated" } });
    assert.equal(response.status, 200);
    const updated = await response.json();
    assert.equal(updated.role, "Developer");
    assert.equal(updated.location, null);
    assert.equal(updated.jobUrl, null);
    assert.equal(updated.history.length, 1);
});

test("status updates allow skipped stages, record history and ignore duplicate status updates", async () => {
    const row = await create();
    const path = "/" + row.id + "/status";
    assert.equal((await request(path, { method: "PATCH", user: "other", body: { status: "INTERVIEW" } })).status, 404);
    assert.equal((await request(path, { method: "PATCH", body: { status: "INVALID" } })).status, 400);
    for (const status of ["INTERVIEW", "INTERVIEW", "ASSESSMENT", "ACCEPTED"]) {
        assert.equal((await request(path, { method: "PATCH", body: { status } })).status, 200);
    }
    const detail = await (await request("/" + row.id)).json();
    assert.equal(detail.status, "ACCEPTED");
    assert.deepEqual(detail.history.map(item => [item.previousStatus, item.newStatus]), [
        ["ASSESSMENT", "ACCEPTED"], ["INTERVIEW", "ASSESSMENT"], ["AVAILABLE", "INTERVIEW"], [null, "AVAILABLE"]
    ]);
});

test("concurrent status conflicts return 409; history failure rolls back status", async t => {
    const row = await create();
    const path = "/" + row.id + "/status";
    const conflict = t.mock.method(prisma.application, "updateMany", async () => ({ count: 0 }));
    assert.equal((await request(path, { method: "PATCH", body: { status: "ASSESSMENT" } })).status, 409);
    conflict.mock.restore();
    const failedHistory = t.mock.method(prisma.statusHistory, "create", async () => { throw new Error("simulated failure"); });
    assert.equal((await request(path, { method: "PATCH", body: { status: "ASSESSMENT" } })).status, 500);
    failedHistory.mock.restore();
    const detail = await (await request("/" + row.id)).json();
    assert.equal(detail.status, "AVAILABLE");
    assert.equal(detail.history.length, 1);
});

test("delete refuses another user and removes the owner's application and history", async () => {
    const row = await create();
    const path = "/" + row.id;
    assert.equal((await request(path, { method: "DELETE", user: "other" })).status, 404);
    assert.equal((await request(path, { method: "DELETE" })).status, 200);
    assert.equal((await request(path)).status, 404);
    assert.equal(history.filter(item => item.applicationId === row.id).length, 0);
    assert.equal((await request(path, { method: "DELETE" })).status, 404);
});

test("malformed JSON returns 400 rather than a generic authentication error", async () => {
    const response = await fetch(base, {
        method: "POST",
        headers: { "content-type": "application/json", origin: process.env.CLIENT_URL, cookie: "placehub_session=" + issueSession("owner") },
        body: "{",
    });
    assert.equal(response.status, 400);
});

test("explicit repeat creates an additional round without a stage change",async()=>{
    const row=await create({company:"Test rounds",status:"INTERVIEW"});
    const result=await request("/"+row.id+"/status",{method:"PATCH",body:{status:"INTERVIEW",repeat:true}});
    assert.equal(result.status,200);
    const detail=await (await request("/"+row.id)).json();
    assert.equal(detail.history.length,2);
    assert.equal(detail.history[0].previousStatus,"INTERVIEW");
    assert.equal(detail.history[0].newStatus,"INTERVIEW");
});
