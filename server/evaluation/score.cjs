const {z}=require("zod");
const labels=["AVAILABLE","ASSESSMENT","INTERVIEW","ACCEPTED","REJECTED","REVIEW_REQUIRED","IGNORED"];
const sample=z.object({
 id:z.string().regex(/^[a-zA-Z0-9_-]+$/), split:z.enum(["dev","test"]),
 subject:z.string(),body:z.string(),sender:z.string().optional(),snippet:z.string().optional(),
 expected:z.object({stage:z.enum(labels),company:z.string().trim().min(1).nullable(),
 events:z.array(z.string().regex(/^(ASSESSMENT|INTERVIEW|DEADLINE)@\d{4}-\d{2}-\d{2}(T\d\d:\d\d:\d\d\.\d{3}Z)?$/))})
});
function validate(data){
 const rows=z.array(sample).min(1).parse(data);
 if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error("Duplicate ID");
 if(new Set(rows.map(x=>JSON.stringify([x.subject.trim(),x.body.trim()]))).size!==rows.length)throw Error("Duplicate email");
 return rows;
}
const ratio=(a,b)=>b?a/b:null;
function stats(tp,fp,fn){
 return {tp,fp,fn,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),f1:ratio(2*tp,2*tp+fp+fn)};
}
const norm=s=>s?.trim().toLowerCase().replace(/\s+/g," ")||null;
function score(rows){
 const count=fn=>rows.filter(fn).length;
 const columns=[...labels,"ERROR"];
 const matrix=Object.fromEntries(labels.map(l=>[l,Object.fromEntries(columns.map(c=>[c,count(r=>r.expected.stage===l&&r.stage===c)]))]));
 const binary=(a,b)=>stats(count(r=>a(r)&&b(r)),count(r=>!a(r)&&b(r)),count(r=>a(r)&&!b(r)));
 const byClass=Object.fromEntries(labels.map(l=>[l,binary(r=>r.expected.stage===l,r=>r.stage===l)]));
 const supported=Object.values(byClass).filter(x=>x.tp+x.fn);
 const relevant=r=>r.expected.stage!=="IGNORED";
 const active=r=>labels.slice(0,5).includes(r.expected.stage);
 const right=r=>r.stage===r.expected.stage;
 const company=r=>norm(r.company)===norm(r.expected.company);
 function events(prefix){
  let tp=0,fp=0,fn=0;
  for(const r of rows){
   const a=new Set(r.expected.events.filter(x=>x.startsWith(prefix)));
   const b=new Set(r.events.filter(x=>x.startsWith(prefix)));
   for(const e of a)b.has(e)?tp++:fn++;
   for(const e of b)if(!a.has(e))fp++;
  }
  return stats(tp,fp,fn);
 }
 return {n:rows.length,correct:count(right),accuracy:ratio(count(right),rows.length),
 macroF1:ratio(supported.reduce((n,x)=>n+x.f1,0),supported.length),
 errors:count(r=>r.stage==="ERROR"),missedAsIgnored:count(r=>relevant(r)&&r.stage==="IGNORED"),
 relevance:binary(relevant,r=>!["IGNORED","ERROR"].includes(r.stage)),
 filter:binary(relevant,r=>r.imported),
 companyCorrect:count(r=>r.expected.company&&company(r)),companyTotal:count(r=>r.expected.company),
 companyAccuracy:ratio(count(r=>r.expected.company&&company(r)),count(r=>r.expected.company)),
 falseCompanies:count(r=>!r.expected.company&&r.company),
 actionable:count(active),correctAfterFilter:count(r=>active(r)&&r.imported&&right(r)&&company(r)),
 falseActions:count(r=>!active(r)&&r.imported&&labels.slice(0,5).includes(r.stage)),
 events:events(""),deadlines:events("DEADLINE@"),meanMs:ratio(rows.reduce((s,r)=>s+r.ms,0),rows.length),
 byClass,matrix,issues:rows.filter(r=>!right(r)||!company(r)||r.imported!==relevant(r)||JSON.stringify([...new Set(r.events)].sort())!==JSON.stringify([...new Set(r.expected.events)].sort())).map(r=>r.id)};
}
module.exports={score,validate,labels};
