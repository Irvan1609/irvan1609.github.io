import assert from 'node:assert/strict';
import fs from 'node:fs';
import {aggregateMeans,standardizeColumns,euclideanDistances,hclust,cutTree,copheneticCorrelation,clusterProfile,analyzeClusters,MAX_ENTITIES} from '../src/cluster-engine.js';

const ref=JSON.parse(fs.readFileSync(new URL('./cluster-reference.json',import.meta.url),'utf8'));
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),`${a} != ${b}`);

// Aggregation: sorted labels, blank cells ignored (na.rm), counts per identity
const agg=aggregateMeans(ref.raw.ids,ref.raw.rows,ref.variables);
assert.deepEqual(agg.labels,ref.aggregate.labels);assert.deepEqual(agg.counts,ref.aggregate.counts);
agg.means.forEach((row,i)=>row.forEach((v,j)=>near(v,ref.aggregate.means[i][j])));

// Standardization
const {z}=standardizeColumns(agg.means,ref.variables);
z.forEach((row,i)=>row.forEach((v,j)=>near(v,ref.z[i][j])));

// Linkage heights, cophenetic correlation and cuts against SciPy for four methods
const D=euclideanDistances(z);
for(const [method,exp] of Object.entries(ref.methods)){
  const tree=hclust(D,method);
  assert.equal(tree.height.length,11);tree.height.forEach((h,i)=>near(h,exp.heights[i],1e-9));
  near(copheneticCorrelation(D,tree),exp.cophenetic,1e-9);
  for(const [k,labels] of Object.entries(exp.cuts))assert.deepEqual(cutTree(tree,Number(k)),labels,`${method} k=${k}`);
  // R conventions: singletons first, heights non-decreasing, order is a permutation with contiguous clusters
  tree.merge.forEach(([a,b],s)=>{assert.ok(a<0||b>0);if(a<0&&b<0)assert.ok(-a<-b);if(a>0&&b>0)assert.ok(a<b);if(a>0)assert.ok(a<=s);if(b>0)assert.ok(b<=s);});
  tree.height.forEach((h,i)=>{if(i)assert.ok(h>=tree.height[i-1]-1e-12);});
  assert.deepEqual([...tree.order].sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i));
  for(const k of [2,3,4,6]){const groups=cutTree(tree,k),positions=tree.order.map(o=>groups[o]);const runs=positions.filter((g,i)=>i===0||g!==positions[i-1]).length;assert.equal(runs,k,`${method} k=${k} clusters contiguous in order`);}
}
// Column clustering for the heatmap
{
  const cols=ref.variables.map((_,j)=>z.map(r=>r[j])),tree=hclust(euclideanDistances(cols),'complete');
  tree.height.forEach((h,i)=>near(h,ref.columnComplete.heights[i],1e-9));
}
// cutTree edge cases
{
  const tree=hclust(D,'ward.D2');assert.deepEqual(cutTree(tree,1),new Array(12).fill(1));assert.deepEqual(cutTree(tree,12),Array.from({length:12},(_,i)=>i+1));
  assert.throws(()=>cutTree(tree,0),/bilangan bulat/i);assert.throws(()=>cutTree(tree,13),/bilangan bulat/i);assert.throws(()=>cutTree(tree,2.5),/bilangan bulat/i);
}
// Profile and the full pipeline
{
  const result=analyzeClusters(agg.labels,agg.means,ref.variables,{linkage:'ward.D2',k:3,heatmapLinkage:'complete'});
  assert.deepEqual(result.groups,ref.methods['ward.D2'].cuts['3']);near(result.cophenetic,ref.methods['ward.D2'].cophenetic);
  assert.equal(result.profile.reduce((s,c)=>s+c.n,0),12);assert.deepEqual(result.profile.flatMap(c=>c.members).sort(),[...agg.labels].sort());
  result.profile.forEach(c=>c.means.forEach((m,j)=>{const idx=c.members.map(l=>agg.labels.indexOf(l));near(m,idx.reduce((s,i)=>s+agg.means[i][j],0)/idx.length);}));
  assert.equal(result.heatmap.rowTree.method,'complete');assert.equal(result.heatmap.rowOrder.length,12);assert.equal(result.heatmap.colOrder.length,5);
  const noCluster=analyzeClusters(agg.labels,agg.means,ref.variables,{k:2,clusterRows:false,clusterColumns:false});
  assert.deepEqual(noCluster.heatmap.rowOrder,Array.from({length:12},(_,i)=>i));assert.equal(noCluster.heatmap.rowTree,null);
}
// Validation
assert.throws(()=>aggregateMeans(['A','','B'],[[1],[2],[3]]),/kosong/i);
assert.throws(()=>aggregateMeans(['A','A','B'],[[null],[null],[3]],['x']),/tidak memiliki data pada A/i);
assert.throws(()=>aggregateMeans(['A','B'],[[1,2],[3]]),/jumlah variabel/i);
assert.throws(()=>aggregateMeans(['A'],[[1],[2]]),/tidak konsisten/i);
assert.throws(()=>standardizeColumns([[1,5],[2,5],[3,5]],['a','tetap']),/tetap.*konstan/i);
assert.throws(()=>hclust([[0]],'ward.D2'),/minimal 2/i);
assert.throws(()=>hclust(D,'centroid'),/tidak dikenal/i);
assert.throws(()=>hclust([[0,1],[2,0]],'complete'),/tidak simetris/i);
assert.throws(()=>hclust([[1,1],[1,0]],'complete'),/diagonal/i);
assert.throws(()=>analyzeClusters(['A','B'],[[1,2],[3,4]],['x','y'],{k:2}),/minimal 3/i);
assert.throws(()=>analyzeClusters(agg.labels,agg.means.map(r=>[r[0]]),['x'],{k:2}),/minimal dua variabel/i);
assert.throws(()=>analyzeClusters(agg.labels,agg.means,ref.variables,{k:1}),/k\) harus/i);
assert.throws(()=>analyzeClusters(agg.labels,agg.means,ref.variables,{k:12}),/k\) harus/i);
assert.throws(()=>hclust(Array.from({length:MAX_ENTITIES+1},()=>new Array(MAX_ENTITIES+1).fill(1)),'complete'),/melebihi batas/i);
// UI contract
{
  const workflow=fs.readFileSync(new URL('../src/multivariate-workflow.js',import.meta.url),'utf8');
  const flow=fs.readFileSync(new URL('../src/analysis-flow.js',import.meta.url),'utf8');
  for(const marker of ["'parallel-analysis'",'resultActions','data-export-scope','chartBox','variableField(data,\'mv\'','analyzeClusters','heatmapSvg','dendrogramSvg'])assert.ok(workflow.includes(marker),`workflow missing ${marker}`);
  assert.ok(flow.includes("['multivariate','heatcluster'")&&flow.includes("type==='multivariate'"),'menu/dispatcher missing multivariate');
}
console.log('cluster checks passed');
