const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");

// Isolated test configuration. No real credentials or network dependencies.
Object.assign(process.env, {
    NODE_ENV: "test", CLIENT_URL: "http://localhost:5173",
    DATABASE_URL: "postgresql://test:test@127.0.0.1:5432/test",
    REDIS_URL: "redis://127.0.0.1:6379",
    GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_REDIRECT_URI: "http://localhost:5000/api/auth/google/callback",
    JWT_SECRET: "test-only-secret-" + "a".repeat(48), JWT_EXPIRES_IN: "1d"
});
// Replace only the database module for HTTP integration tests. No live DB calls.
const mockUsers = {
    async findUnique() { throw new Error("Unexpected database call"); },
    async create() { throw new Error("Unexpected database call"); },
    async update() { throw new Error("Unexpected database call"); }
};
require.cache[require.resolve("../dist/config/db")] = {
    exports: { __esModule: true, default: { user: mockUsers } }
};
const { issueSession, verifySession } = require("../dist/utils/session");
const { createOAuthAttempt, matchesState } = require("../dist/utils/oauth");
const { saveGoogleUser } = require("../dist/services/auth.service");
const app = require("../dist/app").default;

test("PKCE challenge and state validation", () => {
    const a = createOAuthAttempt();
    assert.equal(a.challenge, crypto.createHash("sha256").update(a.verifier).digest("base64url"));
    assert.equal(a.verifier.length, 43);
    assert.equal(matchesState(a.state, a.state), true);
    assert.equal(matchesState(a.state, createOAuthAttempt().state), false);
    assert.equal(matchesState(a.state, "é".repeat(64)), false);
    assert.equal(matchesState(undefined, a.state), false);
});

test("JWT valid, expired, tampered, wrong issuer/audience, missing expiry", () => {
    const token = issueSession("user-1");
    assert.equal(verifySession(token), "user-1");
    const payload = jwt.decode(token);
    assert.equal(payload.exp - payload.iat, 86400);
    assert.throws(() => verifySession(token + "x"));
    const sign = (options) => jwt.sign({}, process.env.JWT_SECRET, {
        subject: "user-1", issuer: "placehub", audience: "placehub-web", ...options
    });
    assert.throws(() => verifySession(sign({expiresIn: -1})));
    assert.throws(() => verifySession(sign({issuer: "other", expiresIn: 60})));
    assert.throws(() => verifySession(sign({audience: "other", expiresIn: 60})));
    assert.throws(() => verifySession(sign({})));
});

test("first user created, repeated login reuses account; different identity rejected", async () => {
    const rows = [];
    const users = {
        findUnique: async ({where}) => rows.find(u => Object.entries(where).every(([key, value]) => u[key] === value)) || null,
        create: async ({data}) => { const row = {id: String(rows.length + 1), ...data}; rows.push(row); return row; },
        update: async ({where, data}) => Object.assign(rows.find(u => u.id === where.id), data)
    };
    const profile = {googleId: "g1", email: "test@example.com", name: "Test", avatar: null};
    const user = await saveGoogleUser(profile, users);
    assert.equal((await saveGoogleUser({...profile, name: "New name"}, users)).id, user.id);
    assert.equal(rows.length, 1);
    await assert.rejects(saveGoogleUser({...profile, googleId: "g2"}, users), /different account/);
});

let server, base;
before(async () => {
    await new Promise(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
    base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });

test("protected API rejects missing and invalid cookies", async () => {
    assert.equal((await fetch(base + "/api/auth/me")).status, 401);
    const res = await fetch(base + "/api/auth/me", {headers: {cookie: "placehub_session=bad"}});
    assert.equal(res.status, 401);
    assert.match(res.headers.get("set-cookie"), /HttpOnly/i);
});

test("OAuth start includes PKCE; callback rejects invalid state and handles cancellation", async () => {
    const start = await fetch(base + "/api/auth/google", {redirect: "manual"});
    assert.equal(start.status, 302);
    const google = new URL(start.headers.get("location"));
    assert.equal(google.searchParams.get("code_challenge_method"), "S256");
    assert.equal(google.searchParams.get("redirect_uri"), process.env.GOOGLE_REDIRECT_URI);
    const cookies = start.headers.getSetCookie();
    const cookie = cookies.map(v => v.split(";")[0]).join("; ");
    const bad = await fetch(base + "/api/auth/google/callback?state=bad", {redirect: "manual", headers: {cookie}});
    assert.match(bad.headers.get("location"), /error=invalid_state/);
    const cancel = await fetch(base + "/api/auth/google/callback?error=access_denied&state=" + google.searchParams.get("state"), {redirect: "manual", headers: {cookie}});
    assert.match(cancel.headers.get("location"), /error=cancelled/);
});

test("logout rejects untrusted origin and clears session for frontend origin", async () => {
    assert.equal((await fetch(base + "/api/auth/logout", {method: "POST", headers: {origin: "http://evil.example"}})).status, 403);
    const res = await fetch(base + "/api/auth/logout", {method: "POST", headers: {origin: process.env.CLIENT_URL}});
    assert.equal(res.status, 200);
    assert.match(res.headers.get("set-cookie"), /placehub_session=;/);
});

test("successful OAuth callback sets a one-day cookie and permits the protected profile (mocked Google and database)", async (t) => {
    const { oauthClient } = require("../dist/services/auth.service");
    const prisma = require("../dist/config/db").default;
    const user = { id: "mock-user", name: "Test User", email: "test@example.com", avatar: null, googleId: "google-123" };
    const start = await fetch(base + "/api/auth/google", {redirect: "manual"});
    const google = new URL(start.headers.get("location"));
    const cookie = start.headers.getSetCookie().map(v => v.split(";")[0]).join("; ");
    const verifier = /oauth_verifier=([^;]+)/.exec(cookie)[1];
    t.mock.method(oauthClient, "getToken", async ({code, codeVerifier}) => {
        assert.equal(code, "fake-code");
        assert.equal(codeVerifier, verifier);
        return {tokens: {id_token: "fake-id-token"}};
    });
    t.mock.method(oauthClient, "verifyIdToken", async ({audience}) => {
        assert.equal(audience, process.env.GOOGLE_CLIENT_ID);
        return {getPayload: () => ({sub: user.googleId, email: user.email, email_verified: true, name: user.name})};
    });
    t.mock.method(prisma.user, "findUnique", async ({where}) => where.id === user.id ? {id: user.id, name: user.name, email: user.email, avatar: user.avatar} : null);
    t.mock.method(prisma.user, "create", async () => user);
    const callback = await fetch(base + "/api/auth/google/callback?code=fake-code&state=" + google.searchParams.get("state"), {redirect: "manual", headers: {cookie}});
    assert.equal(callback.headers.get("location"), process.env.CLIENT_URL + "/dashboard");
    const session = callback.headers.getSetCookie().find(v => v.startsWith("placehub_session="));
    assert.ok(session);
    assert.match(session, /Max-Age=86400/);
    assert.match(session, /HttpOnly/i);
    const me = await fetch(base + "/api/auth/me", {headers: {cookie: session.split(";")[0]}});
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.email, user.email);
});
