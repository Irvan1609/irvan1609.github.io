import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tTest,varianceTest,boxSummary} from '../src/t-test-engine.js';

const ref=JSON.parse(fs.readFileSync(new URL('./basic-stats-reference.json',import.meta.url),'utf8'));
const near=(a,b,t=1e-7)=>{b=Number(b);if(Math.abs(b)===Infinity)return assert.equal(a,b);assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),`${a} != ${b}`);};

// Independent samples: pooled and Welch, three alternatives
for(const c of ref.independent.cases){
  const r=tTest(ref.independent.x,ref.independent.y,{equalVar:c.equalVar,alternative:c.alternative});
  near(r.t,c.t);near(r.df,c.df);near(r.p,c.p,1e-6);near(r.ciLow,c.ciLow);near(r.ciHigh,c.ciHigh);
  assert.equal(r.paired,false);assert.match(r.method,c.equalVar?/ragam sama/:/Welch/);
}
{
  const r=tTest(ref.independent.x,ref.independent.y,{}),v=ref.independent.varTest;
  assert.equal(r.equalVar,true);near(r.effectSize,ref.independent.cohenD);
  near(r.varianceTest.f,v.f);assert.equal(r.varianceTest.df1,v.df1);assert.equal(r.varianceTest.df2,v.df2);near(r.varianceTest.p,v.p,1e-6);near(r.varianceTest.ciLow,v.ciLow);near(r.varianceTest.ciHigh,v.ciHigh);
  const direct=varianceTest(ref.independent.x,ref.independent.y);near(direct.p,v.p,1e-6);
  assert.equal(r.groups[0].n,8);assert.equal(r.groups[1].n,10);
}

// Paired
for(const c of ref.paired.cases){
  const r=tTest(ref.paired.x,ref.paired.y,{paired:true,alternative:c.alternative});
  near(r.t,c.t);near(r.df,c.df);near(r.p,c.p,1e-6);near(r.ciLow,c.ciLow);near(r.ciHigh,c.ciHigh);
  assert.equal(r.paired,true);assert.equal(r.pairs,9);near(r.effectSize,ref.paired.dz);assert.equal(r.varianceTest,null);
}

// Box summary
{
  const b=boxSummary(ref.box.values);
  near(b.q1,ref.box.q1);near(b.median,ref.box.median);near(b.q3,ref.box.q3);near(b.whiskerLow,ref.box.whiskerLow);near(b.whiskerHigh,ref.box.whiskerHigh);
  assert.deepEqual(b.outliers,ref.box.outliers);
}

// Validation
assert.throws(()=>tTest([1,2,3],[1,2],{paired:true}),/jumlah pengamatan yang sama/i);
assert.throws(()=>tTest([1],[1,2,3]),/minimal 2/i);
assert.throws(()=>tTest([1,2,Number.NaN],[1,2,3]),/numerik/i);
assert.throws(()=>tTest([5,5,5],[5,5,5]),/konstan/i);
assert.throws(()=>tTest([5,5,5],[5,5,5],{paired:true}),/konstan|identik/i);
assert.throws(()=>tTest([1,2,3],[2,3,4],{alternative:'bukan'}),/alternatif/i);
assert.throws(()=>varianceTest([1,1,1],[1,2,3]),/ragam nol|konstan/i);
// One constant group is still testable (Welch/pooled), variance test is simply unavailable
{const r=tTest([5,5,5],[4,6,8],{equalVar:false});assert.equal(r.varianceTest,null);assert.ok(Number.isFinite(r.p));}
// UI contract
{
  const workflow=fs.readFileSync(new URL('../src/basic-stats-workflow.js',import.meta.url),'utf8');
  const flow=fs.readFileSync(new URL('../src/analysis-flow.js',import.meta.url),'utf8');
  for(const marker of ["'parallel-analysis'",'resultActions','data-export-scope','parameterField(data,\'tt\')','data-chart-download','Berpasangan','Welch'])assert.ok(workflow.includes(marker),`workflow missing ${marker}`);
  assert.ok(flow.includes("['basicStats','ttest'")&&flow.includes("type==='basicStats'"),'menu/dispatcher missing basicStats');
}
console.log('basic stats checks passed');
