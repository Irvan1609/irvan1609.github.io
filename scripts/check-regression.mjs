import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fitLinear,stepwiseRegression} from '../src/multiple-regression-engine.js';

const ref=JSON.parse(fs.readFileSync(new URL('./regression-reference.json',import.meta.url),'utf8'));
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),`${a} != ${b}`);
function compareFit(fit,exp,{vif=true}={}){
  near(fit.r2,exp.r2);near(fit.adjustedR2,exp.adjustedR2);near(fit.F,exp.F,1e-6);near(fit.pF,exp.pF,1e-6);near(fit.rss,exp.rss);near(fit.sigma,exp.sigma);assert.equal(fit.df,exp.df);
  assert.equal(fit.coefficients.length,exp.coefficients.length);
  exp.coefficients.forEach((c,i)=>{const got=fit.coefficients[i];assert.equal(got.name,c.name);near(got.b,c.b);near(got.se,c.se);near(got.t,c.t,1e-6);near(got.p,c.p,1e-6);
    if(c.standardized!==undefined)near(got.standardized,c.standardized);
    if(vif&&c.vif!==undefined)near(got.vif,c.vif,1e-6);});
}
function comparePath(result,exp){
  assert.deepEqual(result.steps.map(s=>s.label),exp.steps.map(s=>s.label));
  assert.deepEqual(result.finalTerms,exp.finalTerms);
  result.steps.forEach((s,i)=>{const e=exp.steps[i];near(s.aic,e.aic);near(s.residDev,e.residDev);assert.equal(s.residDf,e.residDf);assert.deepEqual(s.terms,e.terms);
    if(i>0){assert.equal(s.df,e.df);near(s.deviance,e.deviance);}});
  if(exp.final)compareFit(result.final,exp.final);else assert.equal(result.final,null);
}

for(const key of ['A','B']){
  const data=ref[key];
  for(const [start,field] of [['full','stepFull'],['null','stepNull']])comparePath(stepwiseRegression(data.y,data.predictors,{start}),data[field]);
}
// Full multiple regression against statsmodels, including VIF and standardized coefficients
compareFit(fitLinear(ref.A.y,ref.A.predictors),ref.A.full);
// A reduced model returned by the stepwise search equals a direct fit
{
  const r=stepwiseRegression(ref.A.y,ref.A.predictors,{start:'full'}),direct=fitLinear(ref.A.y,ref.A.predictors.filter(p=>r.finalTerms.includes(p.name)));
  near(r.final.r2,direct.r2);near(r.final.rss,direct.rss);near(r.full.r2,ref.A.full.r2);
}
// Simple regression: one predictor has no VIF
{
  const fit=fitLinear(ref.A.y,[ref.A.predictors[0]]);assert.equal(fit.coefficients[1].vif,null);assert.equal(fit.k,1);assert.equal(fit.df,38);
}
// Validation and edge cases
{
  const A=ref.A;
  assert.throws(()=>fitLinear(A.y.slice(0,3),A.predictors.map(p=>({...p,values:p.values.slice(0,3)}))),/harus lebih besar/i);
  assert.throws(()=>fitLinear(A.y,[{name:'x1',values:A.predictors[0].values.slice(1)}]),/panjang data/i);
  assert.throws(()=>fitLinear(A.y.map((v,i)=>i===2?Number.NaN:v),A.predictors),/numerik/i);
  assert.throws(()=>fitLinear(A.y,[{name:'x1',values:A.predictors[0].values.map((v,i)=>i===0?Number.NaN:v)}]),/numerik/i);
  assert.throws(()=>fitLinear(A.y.map(()=>5),A.predictors),/konstan/i);
  assert.throws(()=>fitLinear(A.y,[]),/minimal satu prediktor/i);
  assert.throws(()=>fitLinear(A.y,[A.predictors[0],{...A.predictors[1],name:'x1'}]),/ganda/i);
  const collinear=[A.predictors[0],A.predictors[1],{name:'jumlah',values:A.predictors[0].values.map((v,i)=>v+A.predictors[1].values[i])}];
  assert.throws(()=>fitLinear(A.y,collinear),/Multikolinearitas sempurna: jumlah/i);
  assert.throws(()=>stepwiseRegression(A.y,collinear,{start:'full'}),/multikolinearitas/i);
  assert.throws(()=>stepwiseRegression(A.y,A.predictors,{start:'acak'}),/tidak valid/i);
  // a constant predictor is singular with the intercept
  assert.throws(()=>fitLinear(A.y,[{name:'tetap',values:A.y.map(()=>3)}]),/Multikolinearitas/i);
  // collinear pair with start from the null model still runs (singular candidates are skipped)
  const fromNull=stepwiseRegression(A.y,collinear,{start:'null'});assert.ok(fromNull.finalTerms.length>=1&&fromNull.full===null);
  // exact fit does not crash
  const x=Array.from({length:10},(_,i)=>i+1),exact=fitLinear(x.map(v=>2*v+1),[{name:'x',values:x}]);assert.equal(exact.perfectFit,true);assert.equal(exact.coefficients[1].p,null);
}
// UI contract
{
  const workflow=fs.readFileSync(new URL('../src/basic-stats-workflow.js',import.meta.url),'utf8');
  const flow=fs.readFileSync(new URL('../src/analysis-flow.js',import.meta.url),'utf8');
  for(const marker of ['stepwiseRegression','fitLinear','Stepwise','data-sw-param','resultActions','data-export-scope'])assert.ok(workflow.includes(marker),`workflow missing ${marker}`);
  assert.ok(flow.includes("['basicStats','stepwise'"),'menu missing stepwise');
}
console.log('regression checks passed');
