const { test, before, after } = require("node:test");
const assert=require("node:assert/strict");
Object.assign(process.env,{NODE_ENV:"test",CLIENT_URL:"http://localhost:5173",DATABASE_URL:"postgresql://test:test@localhost:5432/test",REDIS_URL:"redis://localhost:6379",GOOGLE_CLIENT_ID:"test-client",GOOGLE_CLIENT_SECRET:"test-secret",GOOGLE_REDIRECT_URI:"http://localhost:5000/api/auth/google/callback",JWT_SECRET:"test-only-"+"a".repeat(48),AI_ENABLED:"true",OLLAMA_MODEL:"qwen2.5:7b"});
let emails=[],applications=[],history=[],events=[],counter=0;
const matches=(row,where)=>Object.entries(where).every(([k,v])=>row[k] instanceof Date && v instanceof Date?+row[k]===+v:row[k]===v);
const prisma={
 email:{
  findFirst:async({where})=>emails.find(r=>matches(r,where))||null,
  findMany:async({where,take=100})=>emails.filter(r=>matches(r,where)).sort((a,b)=>a.receivedAt-b.receivedAt).slice(0,take),
  count:async({where})=>emails.filter(r=>matches(r,where)).length,
  update:async({where,data})=>{const row=emails.find(r=>matches(r,where));Object.assign(row,data);return row;}
 },
 application:{
  findMany:async({where})=>applications.filter(r=>matches(r,where)),
  create:async({data})=>{const {history:h,...values}=data;const row={id:"a"+(++counter),createdAt:new Date(),updatedAt:new Date(),...values};applications.push(row);history.push({applicationId:row.id,previousStatus:null,...h.create});return row;},
  updateMany:async({where,data})=>{const row=applications.find(r=>matches(r,where));if(!row)return {count:0};Object.assign(row,data,{updatedAt:new Date()});return {count:1};}
 },
 statusHistory:{findFirst:async({where})=>history.filter(r=>matches(r,where)).sort((a,b)=>b.changedAt-a.changedAt)[0]||null,create:async({data})=>{history.push(data);return data;}},
 event:{
  createMany:async({data,skipDuplicates})=>{assert.equal(skipDuplicates,true);let count=0;for(const row of data){if(!events.some(e=>e.applicationId===row.applicationId&&e.type===row.type&&+e.startsAt===+row.startsAt&&e.dateOnly===row.dateOnly)){events.push({...row,id:"ev"+(++counter)});count++;}}return {count};},
  findMany:async({where})=>events.filter(e=>applications.some(a=>a.id===e.applicationId&&a.userId===where.application.userId)).map(e=>({...e,application:applications.find(a=>a.id===e.applicationId)}))
 },
 $transaction:async(fn,options)=>{assert.equal(options.isolationLevel,"Serializable");const snapshot=structuredClone({emails,applications,history,events});try{return await fn(prisma);}catch(e){({emails,applications,history,events}=snapshot);throw e;}}
};
require.cache[require.resolve("../dist/config/db")]={exports:{__esModule:true,prisma}};
const {extractionSchema}=require("../dist/validators/extraction.validator");
const {matchApplication,canUpdateStatus,parseEventDate,validateStatus,validateEvents}=require("../dist/services/extraction.service");
const {issueSession}=require("../dist/utils/session");
const app=require("../dist/app").default;
const realFetch=global.fetch;
let response, calls=0;
global.fetch=async(input,init)=>{
 if(String(input)==="http://127.0.0.1:11434/api/chat"){
  calls++;const request=JSON.parse(init.body);assert.equal(request.model,"qwen2.5:7b");assert.equal(request.stream,false);assert.ok(request.format.properties.status);
  assert.equal(init.redirect,"error");
  return Response.json({message:{content:typeof response==="string"?response:JSON.stringify(response)}});
 }
 return realFetch(input,init);
};
let server,base;
before(async()=>{await new Promise(resolve=>{server=app.listen(0,"127.0.0.1",resolve)});base="http://127.0.0.1:"+server.address().port+"/api/extraction";});
after(async()=>{global.fetch=realFetch;await new Promise(resolve=>server.close(resolve));});
const req=(path,method="GET",user="u1",origin=process.env.CLIENT_URL)=>realFetch(base+path,{method,headers:{origin,...(user?{cookie:"placehub_session="+issueSession(user)}:{})}});
function email(id,body,receivedAt,userId="u1"){const row={id,userId,sender:"careers@example.com",subject:"Recruitment update",body,snippet:"",receivedAt:new Date(receivedAt),processingStatus:"PENDING",processingMessage:null,applicationId:null};emails.push(row);return row;}
function output(company,role,status,statusEvidence,events=[]){return {relevant:true,company,role,status,statusEvidence,events};}
const t0=Date.now()-100000,t1=t0+1000,t2=t1+1000,t3=t2+1000;
test("Zod rejects missing fields, invented status and unsafe keys",()=>{
 assert.equal(extractionSchema.safeParse({relevant:true}).success,false);
 assert.equal(extractionSchema.safeParse({...output("Acme","Engineer","HIRED","offer"),userId:"other"}).success,false);
 assert.equal(extractionSchema.safeParse(output("Acme","Engineer","AVAILABLE","application received")).success,true);
});
test("matching groups distinct roles by company",()=>{
 assert.equal(matchApplication([{company:"ACME",role:"Engineer"}]," acme ","engineer").kind,"match");
 assert.equal(matchApplication([{company:"ACME",role:"Engineer"}],"Acme","Developer").kind,"match");
 assert.equal(matchApplication([{company:"A",role:"R"},{company:"A",role:"R"}],"A","R").kind,"ambiguous");
});
test("chronology prevents backwards, equal-time and terminal transitions",()=>{
 assert.equal(canUpdateStatus("AVAILABLE","INTERVIEW",new Date(t0),new Date(t1)),true);
 assert.equal(canUpdateStatus("INTERVIEW","AVAILABLE",new Date(t0),new Date(t1)),false);
 assert.equal(canUpdateStatus("REJECTED","ACCEPTED",new Date(t0),new Date(t1)),false);
 assert.equal(canUpdateStatus("AVAILABLE","ACCEPTED",new Date(t1),new Date(t1)),false);
});
test("dates require explicit valid year and timezone for times; evidence must be verbatim",()=>{
 assert.equal(parseEventDate("2027-02-30"),null);
 assert.equal(parseEventDate("tomorrow at 10"),null);
 assert.equal(parseEventDate("10 January 2027 at 10:00 AM"),null);
 assert.equal(parseEventDate("10 January 2027 at 10:00 AM India Standard Time").startsAt.toISOString(),"2027-01-10T04:30:00.000Z");
 assert.equal(parseEventDate("January 10, 2027").dateOnly,true);
 assert.equal(validateStatus(output("Acme","Engineer","INTERVIEW","not shortlisted"),"not shortlisted"),false);
 const evt={type:"INTERVIEW",dateText:"2027-01-10",evidence:"Interview on 2027-01-10"};
 assert.equal(validateEvents(output("A","R","INTERVIEW","Interview on 2027-01-10",[evt]),"other text").rejected,1);
});
test("authenticated routes and ownership, no model call on foreign email",async()=>{
 email("foreign","private",t0,"u2");
 assert.equal((await req("/status","GET",null)).status,401);
 assert.equal((await req("/process","POST","u1","https://bad.example")).status,403);
 assert.equal((await req("/emails/foreign/process","POST")).status,404);
 assert.equal(calls,0);
});
test("local extraction creates application and is idempotent",async()=>{
 email("one","Acme Engineer: application received",t0);
 response=output("Acme","Engineer","AVAILABLE","application received");
 let r=await req("/emails/one/process","POST");assert.equal(r.status,200);assert.equal((await r.json()).processingStatus,"PROCESSED");
 assert.equal(applications.length,1);assert.equal(applications[0].source,"GMAIL");assert.equal(history.length,1);
 const count=calls;
 r=await req("/emails/one/process","POST");assert.equal(r.status,200);assert.equal(calls,count);assert.equal(applications.length,1);
});
test("match existing application, history and event dedup across emails",async()=>{
 const phrase="Interview on 2027-01-10";
 email("two","Acme Engineer: "+phrase,t1);
 response=output("Acme","Engineer","INTERVIEW",phrase,[{type:"INTERVIEW",dateText:"2027-01-10",evidence:phrase}]);
 assert.equal((await req("/emails/two/process","POST")).status,200);assert.equal(applications[0].status,"INTERVIEW");assert.equal(history.length,2);assert.equal(events.length,1);
 email("three","Acme Engineer: "+phrase,t2);
 assert.equal((await req("/emails/three/process","POST")).status,200);assert.equal(history.length,2);assert.equal(events.length,1);
 assert.equal((await (await req("/events")).json()).length,1);
 assert.equal((await (await req("/events","GET","u2")).json()).length,0);
});
test("older email preserves latest status; newer backwards or ambiguous matches need review",async()=>{
 email("old","Acme Engineer: application received",t0);response=output("Acme","Engineer","AVAILABLE","application received");
 assert.equal((await req("/emails/old/process","POST")).status,200);assert.equal(applications[0].status,"INTERVIEW");
 email("backward","Acme Engineer: application received",t3);
 assert.equal((await (await req("/emails/backward/process","POST")).json()).processingStatus,"REVIEW_REQUIRED");
 email("ambiguous","Acme Developer: application received",t3);response=output("Acme","Developer","AVAILABLE","application received");
 assert.equal((await (await req("/emails/ambiguous/process","POST")).json()).processingStatus,"REVIEW_REQUIRED");assert.equal(applications.length,1);
});
test("hallucinated evidence and invalid JSON cannot mutate applications",async()=>{
 email("unsupported","Other Engineer: thanks for your interest",t3);
 response=output("Other","Engineer","ACCEPTED","offer letter");assert.equal((await (await req("/emails/unsupported/process","POST")).json()).processingStatus,"REVIEW_REQUIRED");
 email("bad","Other Engineer: application received",t3);response="not json";
 assert.equal((await req("/emails/bad/process","POST")).status,422);assert.equal(emails.find(e=>e.id==="bad").processingStatus,"PENDING");assert.equal(applications.length,1);
});
test("batch handles pending email only; disabled local AI rejects processing",async()=>{
 response=output("Other","Engineer","AVAILABLE","application received");
 process.env.AI_ENABLED="false";assert.equal((await req("/emails/bad/process","POST")).status,503);
 process.env.AI_ENABLED="true";const r=await (await req("/process","POST")).json();assert.equal(r.results.length,1);assert.equal(r.remaining,0);assert.equal(applications.length,2);
});

const missed={relevant:false,company:null,role:null,status:null,statusEvidence:null,events:[]};
test("campus invitation overrides false negative and links successive rounds to one card",async()=>{
 response=missed;
 const messages=[
 ["Placement Drive - Nimbus","Applications are open. Interested students may apply by Friday.","AVAILABLE"],
 ["Nimbus - Online Assessment Round 1","Please attend the online test.","ASSESSMENT"],
 ["Nimbus - Online Assessment Round 2","Please attend the online test.","ASSESSMENT"],
 ["Nimbus - Online Assessment Round 2","Reminder: online test.","ASSESSMENT"],
 ["Nimbus - Interview schedule","Interview on Friday","INTERVIEW"],
 ["Nimbus - Results","You have been selected for the role of Engineer.","ACCEPTED"]
 ];
 for(const [i,[subject,body,stage]] of messages.entries()){
  const mail=email("campus"+i,body,t0+i*1000);mail.subject=subject;
  const r=await (await req("/emails/"+mail.id+"/process","POST")).json();
  const cards=applications.filter(a=>a.company==="Nimbus");
  assert.equal(cards.length,1,JSON.stringify(r));
  assert.equal(cards[0].status,stage,subject);
  assert.equal(mail.applicationId,cards[0].id);
 }
 const card=applications.find(a=>a.company==="Nimbus");
 assert.equal(history.filter(h=>h.applicationId===card.id).length,5);
});
test("uncertain group outcomes link without changing a personal stage",async()=>{
 response=missed;
 const mail=email("list","Attached list of selected students. You have been hired.",t0+7000);
 mail.subject="Nimbus - final results";
 const r=await (await req("/emails/list/process","POST")).json();
 assert.equal(r.processingStatus,"REVIEW_REQUIRED");
 assert.equal(mail.applicationId,applications.find(a=>a.company==="Nimbus").id);
});
test("unrelated messages stay ignored, unconfirmed campus notices go to review",async()=>{
 response=missed;
 const mail=email("news","Picnic this weekend",t0);mail.subject="Weekly news";
 assert.equal((await (await req("/emails/news/process","POST")).json()).processingStatus,"IGNORED");
 email("unclear","Placement drive: eligible candidates only.",t0);
 assert.equal((await (await req("/emails/unclear/process","POST")).json()).processingStatus,"REVIEW_REQUIRED");
});
test("manual linking requires ownership of both email and card",async t=>{
 const card=applications.find(a=>a.company==="Nimbus");
 const own=email("own-link","Other news",t0);
 t.mock.method(prisma.application,"findMany",async()=>applications);
 prisma.application.findFirst=async({where})=>applications.find(a=>matches(a,where));
 prisma.email.updateMany=async({where,data})=>{
    const m=emails.find(e=>e.id===where.id && e.userId===where.userId && e.processingStatus!==where.processingStatus.not);
    if(!m)return {count:0};
    Object.assign(m,data);return {count:1};
 };
 const link=(id,user)=>realFetch(base+"/emails/"+id+"/link",{method:"POST",headers:{origin:process.env.CLIENT_URL,cookie:"placehub_session="+issueSession(user),"content-type":"application/json"},body:JSON.stringify({applicationId:card.id})});
 assert.equal((await link("foreign","u1")).status,404);
 assert.equal((await link("foreign","u2")).status,404);
 assert.equal((await link(own.id,"u1")).status,200);
 assert.equal(own.applicationId,card.id);
 assert.equal((await link(own.id,"u1")).status,404);
});
test("known thread attaches a role-less update without changing stage",async()=>{
 const card=applications.find(a=>a.company==="Nimbus");
 emails.find(e=>e.id==="campus0").gmailThreadId="thread-x";
 const row=email("followup","Venue moved to auditorium",t0+8000);
 row.gmailThreadId="thread-x";row.subject="Venue change";response=missed;
 await req("/emails/followup/process","POST");
 assert.equal(row.applicationId,card.id);
 assert.equal(card.status,"ACCEPTED");
});
test("on-campus placement office subject identifies the employer, not the office",()=>{
 const {campusFacts}=require("../dist/services/campus.service");
 const sample={subject:"On Campus Placement Drive | Vertex Labs | Batch 2027",body:"Registration link below. Apply by Friday.",snippet:""};
 const result=campusFacts(sample,missed,[]);
 assert.equal(result.company,"Vertex Labs");assert.equal(result.status,"AVAILABLE");
 const reply=campusFacts({...sample,subject:"Re: Vertex Labs - Applications open",body:"Your technical interview is scheduled."},missed,["Vertex Labs"]);
 assert.equal(reply.status,"INTERVIEW");
});
