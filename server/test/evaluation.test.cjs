const {test}=require("node:test");
const assert=require("node:assert/strict");
const {validate,score,labels}=require("../evaluation/score.cjs");
const {evaluate}=require("../evaluation/run.cjs");
const samples=validate(require("../evaluation/cases.json"));
test("seven balanced classes and separate development/test companies",()=>{
 assert.equal(samples.length,105);
 for(const label of labels){
  const group=samples.filter(r=>r.expected.stage===label);
  assert.equal(group.filter(r=>r.split==="test").length,5);
  assert.equal(group.filter(r=>r.split==="dev").length,10);
 }
 const dev=new Set(samples.filter(r=>r.split==="dev").map(r=>r.expected.company));
 assert.ok(samples.filter(r=>r.split==="test"&&r.expected.company).every(r=>!dev.has(r.expected.company)));
 assert.throws(()=>validate([samples[0],samples[0]]));
});
test("relevance recall, macro F1 and company denominator",()=>{
 const row=(expected,stage,company)=>({expected:{stage:expected,company,events:[]},stage,company,ms:2,events:[],imported:true});
 const s=score([row("AVAILABLE","AVAILABLE","A"),row("AVAILABLE","IGNORED","B"),row("IGNORED","IGNORED",null)]);
 assert.equal(s.accuracy,2/3);assert.equal(s.macroF1,2/3);
 assert.equal(s.relevance.recall,0.5);assert.equal(s.missedAsIgnored,1);
 assert.equal(s.matrix.AVAILABLE.IGNORED,1);assert.equal(s.companyTotal,2);assert.equal(s.deadlines.f1,null);
});
test("one shared model call per sample and no expected labels sent",async()=>{
 let calls=0;
 const item=samples[3];
 const r=await evaluate([item],async email=>{
  calls++;assert.equal(email.expected,undefined);assert.equal(email.id,undefined);
  return {company:"Firetree",role:null,relevant:true,status:"AVAILABLE",statusEvidence:"Applications are invited.",events:[{type:"DEADLINE",dateText:"2027-02-03",evidence:"Deadline: 2027-02-03"}]};
 },"mock","unit",false);
 assert.equal(calls,1);
 for(const mode of ["ai","hybrid"])assert.equal(r.metrics[mode].all.deadlines.f1,1);
 assert.equal(r.metrics.rules.all.deadlines.fn,1);
});
test("model failures count as errors instead of ignored emails or silent successes",async()=>{
 const r=await evaluate([samples[0]],async()=>{throw Error("timeout")},"mock","unit",false);
 assert.equal(r.metrics.ai.all.errors,1);assert.equal(r.metrics.hybrid.all.accuracy,0);
 assert.equal(r.metrics.rules.all.accuracy,1);assert.equal(r.metrics.ai.all.missedAsIgnored,0);
});
test("rules-only evaluation reads no external services",async()=>{
 const r=await evaluate(samples,null,null,"synthetic",false);
 assert.deepEqual(Object.keys(r.metrics),["rules"]);assert.equal(r.metrics.rules.all.n,105);
 assert.equal(r.metrics.rules.test.n,35);
});
