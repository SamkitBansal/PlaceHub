const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
Object.assign(process.env, {
    NODE_ENV: "test", CLIENT_URL: "http://localhost:5173", DATABASE_URL: "postgresql://test:test@localhost:5432/test",
    REDIS_URL: "redis://localhost:6379", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_REDIRECT_URI: "http://localhost:5000/api/auth/google/callback", JWT_SECRET: "test-only-"+"a".repeat(48),
    GMAIL_REDIRECT_URI: "http://localhost:5000/api/gmail/callback", GMAIL_TOKEN_KEY: "ab".repeat(32)
});
const connections = new Map(), emails = [];
const users = { u1: {email: "first@example.com", googleId: "g1"}, u2: {email: "other@example.com", googleId: "g2"} };
const prisma = {
    user: { findUnique: async ({where}) => users[where.id] || null },
    gmailConnection: {
        findUnique: async ({where}) => connections.has(where.userId) ? {...connections.get(where.userId)} : null,
        upsert: async ({where,create,update}) => {const row = {...(connections.get(where.userId) || {userId:where.userId,lastSyncedAt:null}), ...(connections.has(where.userId)?update:create)}; connections.set(where.userId,row); return {...row};},
        update: async ({where,data}) => {assert.ok(connections.has(where.userId)); Object.assign(connections.get(where.userId),data); return {...connections.get(where.userId)};},
        deleteMany: async ({where}) => {connections.delete(where.userId); for (let i=emails.length-1;i>=0;i--) if(emails[i].userId===where.userId)emails.splice(i,1); return {count:1};}
    },
    email: {
        findMany: async ({where,skip=0,take=100}) => emails.filter(e=>e.userId===where.userId && (!where.gmailMessageId || where.gmailMessageId.in.includes(e.gmailMessageId))).slice(skip,skip+take),
        count: async ({where}) => emails.filter(e=>e.userId===where.userId).length,
        createMany: async ({data,skipDuplicates}) => {assert.equal(skipDuplicates,true);let count=0;for(const row of data)if(!emails.some(e=>e.userId===row.userId&&e.gmailMessageId===row.gmailMessageId)){emails.push({...row,id:String(emails.length+1)});count++;}return {count};}
    },
    $transaction: ops => Promise.all(ops)
};
require.cache[require.resolve("../dist/config/db")] = {exports:{__esModule:true,prisma}};
const { encryptToken, decryptToken } = require("../dist/utils/encryption");
const { parseEmail, filterEmails } = require("../dist/services/email.service");
const { issueSession } = require("../dist/utils/session");
const { OAuth2Client } = require("google-auth-library");
const { GMAIL_SCOPE } = require("../dist/config/google");
const app = require("../dist/app").default;
let identity = "g1", grantedScope = GMAIL_SCOPE;
OAuth2Client.prototype.getToken = async () => ({tokens:{id_token:"id", access_token:"access-original", refresh_token:"refresh-original", expiry_date:Date.now()+3600000, scope:grantedScope}});
OAuth2Client.prototype.verifyIdToken = async () => ({getPayload:()=>({sub:identity,email:"first@example.com",email_verified:true})});
const realFetch = global.fetch;
let refreshCount = 0, revokeCount = 0, mode = "normal", listCount=0;
function message(id, subject, body) {
    return {id,threadId:"thread-"+id, internalDate:String(Date.now()),snippet:body.slice(0,100),payload:{mimeType:"multipart/mixed",headers:[{name:"Subject",value:subject},{name:"From",value:"Careers <jobs@example.com>"}],parts:[{mimeType:"text/plain",body:{data:Buffer.from(body).toString("base64url")}},{mimeType:"text/plain",filename:"attachment.txt",body:{data:Buffer.from("private attachment").toString("base64url")}}]}};
}
const json = (data,status=200) => Response.json(data,{status});
global.fetch = async (input,init) => {
    const url = new URL(input);
    if(url.hostname==="oauth2.googleapis.com"){
        if(url.pathname==="/token"){refreshCount++;return mode==="revoked"?json({error:"invalid_grant"},400):json({access_token:"new-access",expires_in:3600,refresh_token:"rotated-refresh"});}
        if(url.pathname==="/revoke"){revokeCount++;return mode==="revocation-fails"?json({},503):json({});}
    }
    if(url.hostname==="gmail.googleapis.com"){
        assert.match(init.headers.Authorization,/^Bearer /);
        const id=url.pathname.split("/").pop();
        if(id==="messages"){listCount++;return url.searchParams.has("pageToken")?json({messages:[{id:"m1"},{id:"m3"}]}):json({messages:[{id:"m1"},{id:"m2"}],nextPageToken:"next"});}
        if(id==="m1")return json(message(id,"Interview invitation","Your technical interview is scheduled."));
        if(id==="m2")return json(message(id,"Newsletter","Weekly job newsletter."));
        if(id==="m3")return json(message(id,"Online assessment","Complete the coding assessment."));
    }
    return realFetch(input,init);
};
let server, base;
before(async()=>{await new Promise(resolve=>{server=app.listen(0,"127.0.0.1",resolve)});base="http://127.0.0.1:"+server.address().port+"/api/gmail";});
after(async()=>{global.fetch=realFetch;await new Promise(resolve=>server.close(resolve));});
function request(path,method="GET",user="u1",extra={}) {
    return realFetch(base+path,{method,redirect:"manual",headers:{...(user?{cookie:"placehub_session="+issueSession(user)}:{}),origin:process.env.CLIENT_URL,...extra}});
}
async function begin(user="u1"){
    const response=await request("/connect","POST",user);
    assert.equal(response.status,200);
    const url=new URL((await response.json()).url);
    const cookie=response.headers.getSetCookie()[0].split(";")[0];
    return {url,cookie};
}
async function callback(attempt,user="u1",state=attempt.url.searchParams.get("state"),additional=""){
    return request("/callback?code=code&state="+state+additional,"GET",user,{cookie:"placehub_session="+issueSession(user)+"; "+attempt.cookie});
}
test("AES-GCM random IV, authentication and account binding",()=>{
    const key=Buffer.from(process.env.GMAIL_TOKEN_KEY,"hex");
    const a=encryptToken("secret",key,"u1:refresh"),b=encryptToken("secret",key,"u1:refresh");
    assert.notEqual(a,b);assert.ok(!a.includes("secret"));assert.equal(decryptToken(a,key,"u1:refresh"),"secret");
    assert.throws(()=>decryptToken(a,key,"u2:refresh")); const parts=a.split(".");parts[2]=Buffer.alloc(16).toString("base64url");assert.throws(()=>decryptToken(parts.join("."),key,"u1:refresh"));
});
test("parse multipart plain text and filter candidates without attachments",()=>{
    const parsed=parseEmail(message("x","Interview invitation","Your interview is scheduled."));
    assert.equal(parsed.body,"Your interview is scheduled.");assert.equal(filterEmails(parsed),true);
    assert.equal(filterEmails(parseEmail(message("x","Newsletter","Job newsletter"))),false);
    assert.equal(parseEmail({id:"x"}),null);
});
test("protected routes and trusted origins",async()=>{
    assert.equal((await request("/status","GET",null)).status,401);
    for(const [path,method] of [["/connect","POST"],["/sync","POST"],["/disconnect","DELETE"]])assert.equal((await request(path,method,"u1",{origin:"https://evil.example"})).status,403);
    assert.equal((await request("/emails?page=0")).status,400);
});
test("Gmail OAuth state, PKCE, offline scope, cancellation and session binding",async()=>{
    const a=await begin();
    assert.equal(a.url.searchParams.get("access_type"),"offline");assert.equal(a.url.searchParams.get("code_challenge_method"),"S256");
    assert.ok(a.url.searchParams.get("scope").includes(GMAIL_SCOPE));
    assert.match((await callback(a,"u2")).headers.get("location"),/invalid_state/);
    assert.match((await callback(a,"u1","f".repeat(64))).headers.get("location"),/invalid_state/);
    assert.match((await callback(a,"u1",a.url.searchParams.get("state"),"&error=access_denied")).headers.get("location"),/cancelled/);
    assert.equal(connections.size,0);
});
test("reject wrong Google identity or missing Gmail permission; encrypt valid connection",async()=>{
    identity="g2";assert.match((await callback(await begin())).headers.get("location"),/permission_or_account/);
    identity="g1";grantedScope="openid email";assert.match((await callback(await begin())).headers.get("location"),/permission_or_account/);
    grantedScope=GMAIL_SCOPE;assert.match((await callback(await begin())).headers.get("location"),/connected/);
    const row=connections.get("u1");
    assert.notEqual(row.accessToken,"access-original");assert.notEqual(row.refreshToken,"refresh-original");
    const status=await (await request("/status")).json();assert.equal(status.connected,true);assert.equal(status.email,"first@example.com");assert.equal(status.refreshToken,undefined);assert.equal(status.accessToken,undefined);
    assert.equal((await (await request("/status","GET","u2")).json()).connected,false);
});
test("sync filters, checkpoints, deduplicates, and scopes stored emails",async()=>{
    let r=await (await request("/sync","POST")).json();assert.equal(r.scanned,2);assert.equal(r.inserted,1);assert.equal(r.hasMore,true);assert.equal(connections.get("u1").syncPageToken,"next");
    r=await (await request("/sync","POST")).json();assert.equal(r.inserted,1);assert.equal(r.skipped,1);assert.equal(r.hasMore,false);
    r=await (await request("/sync","POST")).json();assert.equal(r.inserted,0);assert.equal(emails.length,2);
    assert.equal((await (await request("/emails")).json()).total,2);assert.equal((await (await request("/emails","GET","u2")).json()).total,0);
    assert.equal((await request("/sync","POST","u2")).status,409);assert.ok(listCount>=3);
});
test("refresh rotates encrypted tokens and invalid grant requires reconnect",async()=>{
    connections.get("u1").expiresAt=new Date(0);await request("/sync","POST");assert.equal(refreshCount,1);
    assert.equal(decryptToken(connections.get("u1").refreshToken,Buffer.from(process.env.GMAIL_TOKEN_KEY,"hex"),"placehub:gmail:u1:refresh"),"rotated-refresh");
    connections.get("u1").expiresAt=new Date(0);mode="revoked";assert.equal((await request("/sync","POST")).status,409);
    assert.equal((await (await request("/status")).json()).needsReconnect,true);
    mode="normal";assert.match((await callback(await begin())).headers.get("location"),/connected/);
});
test("disconnect fails safely, then revokes and removes only that user's imported emails",async()=>{
    emails.push({id:"other",userId:"u2",gmailMessageId:"X"});mode="revocation-fails";
    assert.equal((await request("/disconnect","DELETE")).status,502);assert.ok(connections.has("u1"));assert.equal(emails.length,3);
    mode="normal";assert.equal((await request("/disconnect","DELETE")).status,200);assert.equal(revokeCount,2);
    assert.equal(connections.has("u1"),false);assert.equal(emails.length,1);assert.equal(emails[0].userId,"u2");
});
test("campus HTML body qualifies even with an empty snippet",()=>{
 const parsed=parseEmail({id:"html",internalDate:"10000",payload:{mimeType:"text/html",body:{data:Buffer.from("<p>Company: Nimbus</p><div>Applications open</div>").toString("base64url")}}});
 assert.match(parsed.body,/Company: Nimbus/);assert.equal(filterEmails(parsed),true);
});
