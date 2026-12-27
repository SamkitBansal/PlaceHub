const fs=require("node:fs"),path=require("node:path");
const {performance}=require("node:perf_hooks");
const {validate,score}=require("./score.cjs");
const {extractEmail,sourceText}=require("../dist/services/ai.service");
const {campusFacts}=require("../dist/services/campus.service");
const {validateStatus,validateEvents,parseEventDate}=require("../dist/services/extraction.service");
const {filterEmails}=require("../dist/services/email.service");
const {getAIConfig}=require("../dist/config/ai");
const empty={relevant:false,company:null,role:null,status:null,statusEvidence:null,events:[]};
function eventKey(event){return event.type+"@"+event.startsAt.toISOString().slice(0,event.dateOnly?10:24)}
function predict(email,ai,mode){
 const text=sourceText(email), raw=mode==="ai";
 const facts=raw?ai:campusFacts(email,mode==="rules"?empty:ai,[]);
 const stage=!facts.relevant?"IGNORED":!facts.company?.trim()||!facts.status||(!raw&&!validateStatus(facts,text))?"REVIEW_REQUIRED":facts.status;
 const events=raw?facts.events.map(e=>{const date=parseEventDate(e.dateText);return date?eventKey({...date,type:e.type}):e.type+"@INVALID"}):validateEvents(facts,text).accepted.map(eventKey);
 return {stage,company:facts.company,events};
}
const pct=x=>x==null?"—":(100*x).toFixed(1)+"%";
async function run(args,provider=extractEmail){
 const {values}=require("node:util").parseArgs({args,options:{mode:{type:"string",default:"auto"},split:{type:"string",default:"all"},file:{type:"string"},limit:{type:"string"}}});
 if(!["rules","all","auto"].includes(values.mode)||!["dev","test","all"].includes(values.split))throw Error("Invalid mode or split");
 const limit=Number(values.limit??Number.MAX_SAFE_INTEGER);
 if(!Number.isSafeInteger(limit)||limit<=0)throw Error("Invalid limit");
 const data=validate(JSON.parse(fs.readFileSync(values.file||path.join(__dirname,"cases.json"),"utf8"))).filter(x=>values.split==="all"||x.split===values.split).slice(0,limit);
 if(!data.length)throw Error("No samples selected");
 const config=values.mode==="rules"?{enabled:false}:getAIConfig();
 let live=false;
 if(config.enabled){
  try{
   const response=await fetch("http://127.0.0.1:11434/api/tags",{redirect:"error",signal:AbortSignal.timeout(5000)});
   live=(await response.json()).models.some(m=>m.name===config.model);
  }catch{}
 }
 if(!live&&values.mode==="all")throw Error("Enable AI_ENABLED=true in server/.env and start Ollama with the configured Qwen model installed.");
 return evaluate(data,live?provider:null,live?config.model:null,values.file?"custom":"synthetic");
}
async function evaluate(data,provider,model,dataset,write=true){
 const modes=provider?["rules","ai","hybrid"]:["rules"];
 const results=Object.fromEntries(modes.map(m=>[m,[]]));
 for(const row of data){
  const email={subject:row.subject,body:row.body,sender:row.sender||"office@example.invalid",snippet:row.snippet||"",receivedAt:new Date("2026-12-01T00:00:00Z")};
  const imported=filterEmails(email);
  let ai,modelMs=0;
  for(const mode of modes){
   if(mode==="ai"){
    const start=performance.now();
    try{ai=await provider(email)}catch{ai=null}
    modelMs=performance.now()-start;
    if(write)console.log(row.id,ai?"evaluated":"model error");
   }
   const start=performance.now();
   const prediction=mode!=="rules"&&!ai?{stage:"ERROR",company:null,events:[]}:predict(email,ai,mode);
   results[mode].push({id:row.id,split:row.split,expected:row.expected,imported,...prediction,ms:performance.now()-start+(mode==="rules"?0:modelMs)});
  }
 }
 const report={dataset,model,generatedAt:new Date().toISOString(),metrics:{},results};
 const lines=["# PlaceHub extraction evaluation","",dataset+" · "+(model||"Rules only. No model was run."),"","|Split|Mode|Correct|Accuracy|Macro F1|Relevance P/R|Company|Events F1|Deadline F1|Stage + company after filter|Mean ms|Errors|","|---|---|---|---|---|---|---|---|---|---|---|---|"];
 for(const mode of modes){
  report.metrics[mode]={};
  for(const split of ["dev","test","all"]){
   const rows=results[mode].filter(r=>split==="all"||r.split===split);
   if(!rows.length)continue;
   const s=score(rows);
   report.metrics[mode][split]=s;
   lines.push("|"+[split,mode,s.correct+"/"+s.n,pct(s.accuracy),pct(s.macroF1),pct(s.relevance.precision)+" / "+pct(s.relevance.recall),pct(s.companyAccuracy),pct(s.events.f1),pct(s.deadlines.f1),s.correctAfterFilter+"/"+s.actionable,s.meanMs.toFixed(3),s.errors].join("|")+"|");
  }
 }
 const f=report.metrics.rules.all.filter;
 lines.push("","Local candidate filter passed "+f.tp+" of "+(f.tp+f.fn)+" relevant emails and "+f.fp+" unrelated emails. Gmail search itself was not tested.");
 for(const mode of modes){
  const s=report.metrics[mode].all;
  lines.push("","## "+mode,"",s.missedAsIgnored+" relevant messages marked ignored. "+s.falseActions+" unrelated or review cases assigned an actionable stage after filtering.","","|Stage|Precision|Recall|F1|","|---|---|---|---|");
  for(const [k,v] of Object.entries(s.byClass))lines.push("|"+[k,pct(v.precision),pct(v.recall),pct(v.f1)].join("|")+"|");
  const cols=Object.keys(s.matrix.AVAILABLE);
  lines.push("","Rows are expected stages. Columns are predictions.","","|Expected|"+cols.join("|")+"|","|---|"+"---|".repeat(cols.length));
  for(const [k,v] of Object.entries(s.matrix))lines.push("|"+[k,...Object.values(v)].join("|")+"|");
  lines.push("","Review these IDs for filter, stage, company or event mismatches.","",s.issues.join(", ")||"None");
 }
 if(write){
  const dir=path.join(__dirname,"reports",new Date().toISOString().replace(/[:.]/g,"-"));
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,"results.json"),JSON.stringify(report,null,2));
  fs.writeFileSync(path.join(dir,"report.md"),lines.join("\n"));
  console.log(lines.slice(0,6+modes.length*3).join("\n"),"\nSaved",dir);
  if(provider&&report.metrics.ai.all.errors)process.exitCode=1;
 }
 return report;
}
module.exports={evaluate,predict};
if(require.main===module){
 require("dotenv").config({quiet:true});
 run(process.argv.slice(2)).catch(err=>{console.error(err.message);process.exitCode=1});
}
