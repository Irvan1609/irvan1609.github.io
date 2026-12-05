import assert from 'node:assert/strict';
import fs from 'node:fs';
import {latinSquareAnova,threeFactorAnova,stripPlotAnova,splitSplitPlotAnova,advancedDesignPosthoc} from '../src/advanced-design-engine.js';

const reference=JSON.parse(fs.readFileSync(new URL('./advanced-design-reference.json',import.meta.url),'utf8'));
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),`${a} != ${b}`);
const byLabel=(result,name)=>result.terms.find(t=>t.label===name);
const sumSS=(expected,...indexes)=>indexes.reduce((s,i)=>s+expected[i].ss,0);
const sumDf=(expected,...indexes)=>indexes.reduce((s,i)=>s+expected[i].df,0);
function compare(term,ss,df){near(term.ss,ss);assert.equal(term.df,df,`${term.label} df`);}

// Latin square
{
  const ref=reference.latin,result=latinSquareAnova(ref.rows),e=ref.expected;
  ['Baris','Kolom','Perlakuan'].forEach((name,i)=>compare(byLabel(result,name),e[i].ss,e[i].df));
  compare(byLabel(result,'Galat'),e[3].ss,e[3].df);near(byLabel(result,'Total').ss,ref.total);
  near(byLabel(result,'Perlakuan').f,(e[2].ss/e[2].df)/(e[3].ss/e[3].df));
  assert.equal(result.errors.Galat.df,12);
  const bad=ref.rows.map(r=>[...r]);bad[1][2]=bad[0][2];
  assert.throws(()=>latinSquareAnova(bad),/bukan bujur sangkar latin|ganda/i);
  assert.throws(()=>latinSquareAnova(ref.rows.slice(1)),/k × k/i);
}

// Three-factor RAL and RAK
for(const [key,blocked] of [['three_crd',false],['three_rcbd',true]]){
  const ref=reference[key],result=threeFactorAnova(ref.rows,{blocked}),e=ref.expected,shift=blocked?1:0;
  if(blocked)compare(byLabel(result,'Blok'),e[0].ss,e[0].df);
  ['A','B','C','A × B','A × C','B × C','A × B × C'].forEach((name,i)=>compare(byLabel(result,name),e[i+shift].ss,e[i+shift].df));
  compare(byLabel(result,'Galat'),e[7+shift].ss,e[7+shift].df);near(byLabel(result,'Total').ss,ref.total);
  assert.equal(result.means['A × B × C'].items.length,12);assert.equal(result.means.A.items[0].n,18);
  assert.throws(()=>threeFactorAnova(ref.rows.slice(1),{blocked}),/tidak lengkap|seimbang/i);
}

// Strip-plot: block, A, Ea, B, Eb, A×B, Ec
{
  const ref=reference.strip,result=strip(ref),e=ref.expected;
  function strip(r){return stripPlotAnova(r.rows);}
  compare(byLabel(result,'Blok'),e[0].ss,e[0].df);
  compare(byLabel(result,'Kolom (A)'),e[1].ss,e[1].df);
  compare(byLabel(result,'Galat (a) = Blok × Kolom'),e[2].ss,e[2].df);
  compare(byLabel(result,'Baris (B)'),e[3].ss,e[3].df);
  compare(byLabel(result,'Galat (b) = Blok × Baris'),e[4].ss,e[4].df);
  compare(byLabel(result,'Kolom × Baris'),e[5].ss,e[5].df);
  compare(byLabel(result,'Galat (c) = Blok × Kolom × Baris'),e[6].ss,e[6].df);
  near(e[7].ss,0,1e-9);near(byLabel(result,'Total').ss,ref.total);
  assert.equal(byLabel(result,'Kolom (A)').error,'Galat (a) = Blok × Kolom');
  assert.equal(byLabel(result,'Baris (B)').error,'Galat (b) = Blok × Baris');
  assert.equal(byLabel(result,'Kolom × Baris').error,'Galat (c) = Blok × Kolom × Baris');
  assert.deepEqual(result.lowErrorDf,[]);
  assert.equal(result.means['Kolom × Baris'].items.length,12);
}

// Split-split-plot with pooled error strata
{
  const ref=reference.split_split,result=splitSplitPlotAnova(ref.rows),e=ref.expected;
  compare(byLabel(result,'Blok'),e[0].ss,e[0].df);
  compare(byLabel(result,'A (petak utama)'),e[1].ss,e[1].df);
  compare(byLabel(result,'Galat (a) = Blok × A'),e[2].ss,e[2].df);
  compare(byLabel(result,'B (anak petak)'),e[3].ss,e[3].df);
  compare(byLabel(result,'A × B'),e[4].ss,e[4].df);
  compare(byLabel(result,'Galat (b) = Blok × B + Blok × A × B'),sumSS(e,5,6),sumDf(e,5,6));
  compare(byLabel(result,'C (anak-anak petak)'),e[7].ss,e[7].df);
  compare(byLabel(result,'A × C'),e[8].ss,e[8].df);
  compare(byLabel(result,'B × C'),e[9].ss,e[9].df);
  compare(byLabel(result,'A × B × C'),e[10].ss,e[10].df);
  compare(byLabel(result,'Galat (c) = interaksi Blok dengan C'),sumSS(e,11,12,13,14),sumDf(e,11,12,13,14));
  near(e[15].ss,0,1e-9);near(byLabel(result,'Total').ss,ref.total);
  assert.equal(byLabel(result,'A × B').error,'Galat (b) = Blok × B + Blok × A × B');
  assert.equal(byLabel(result,'A × B × C').error,'Galat (c) = interaksi Blok dengan C');
  assert.equal(result.errors.c.df,sumDf(e,11,12,13,14));
  assert.deepEqual(result.lowErrorDf,['Galat (a) = Blok × A']);
  for(const term of result.terms)if(term.f!==null){assert.ok(term.p>=0&&term.p<=1);assert.ok(term.f05>0&&term.f01>term.f05);}
}

// Shared validation
{
  const bad=reference.strip.rows.map(r=>[...r]);bad[0][1]='';
  assert.throws(()=>stripPlotAnova(bad),/tidak boleh kosong/i);
  const nan=reference.strip.rows.map(r=>[...r]);nan[0][3]=Number.NaN;
  assert.throws(()=>stripPlotAnova(nan),/numerik/i);
  const duplicate=reference.strip.rows.map(r=>[...r]);duplicate[1]=[...duplicate[0]];
  assert.throws(()=>stripPlotAnova(duplicate),/lebih dari satu|tidak lengkap/i);
}
// Post-hoc: error stratum selection, significance gating, and error handling
{
  const result=stripPlotAnova(reference.strip.rows),post=advancedDesignPosthoc(result,'bnt',.05);
  assert.equal(post.comparisons.length,3);
  for(const comparison of post.comparisons){
    const term=byLabel(result,comparison.effect),stratum=result.terms.find(t=>t.label===term.error);
    assert.equal(comparison.error,term.error);near(comparison.mse,stratum.ms);assert.equal(comparison.df,stratum.df);
    assert.equal(comparison.significant,term.p<.05);
    assert.equal(comparison.method,comparison.significant?'bnt':'none');
    assert.equal(comparison.items.every(item=>Array.isArray(item.letters)),true);
    if(comparison.significant)assert.ok(comparison.items.every(item=>item.letters.length>0));
  }
  const none=advancedDesignPosthoc(result,'none',.05);
  assert.ok(none.comparisons.every(c=>c.method==='none'&&c.items.every(item=>item.letters.length===0)));
  const split=splitSplitPlotAnova(reference.split_split.rows);
  const tukey=advancedDesignPosthoc(split,'bnj',.05);
  assert.equal(tukey.comparisons.length,7);
  assert.ok(tukey.comparisons.every(c=>c.note===undefined||/db|galat|Galat/i.test(c.note)));
  assert.throws(()=>advancedDesignPosthoc(result,'invalid',.05),/tidak valid/i);
  assert.throws(()=>advancedDesignPosthoc(result,'bnt',.1),/tidak valid/i);
  // unequal dispersion check: LSD critical value for the first significant effect
  const first=post.comparisons.find(c=>c.significant);
  if(first){const n=first.items[0].n,t=first.critical[0].value,lsd=t*Math.sqrt(first.mse*2/n);
    for(const pair of first.pairs)near(pair.threshold,lsd,1e-9);}
}
// Degenerate error: an exactly additive data set has (almost) zero error mean squares, so F must not be reported as 1e13
{
  const rows=[];for(let r=0;r<3;r++)for(let a=0;a<2;a++)for(let b=0;b<3;b++)rows.push([`U${r+1}`,`A${a+1}`,`B${b+1}`,0.1*a+0.3*b]);
  const result=stripPlotAnova(rows),flagged=result.terms.filter(t=>t.degenerate);
  assert.ok(flagged.length>=1,'degenerate terms flagged');
  for(const term of flagged){assert.equal(term.f,null);assert.equal(term.p,null);}
  assert.ok(result.terms.every(t=>t.f===null||t.f<1e10),'no absurd F values');
  const normal=stripPlotAnova(reference.strip.rows);assert.ok(normal.terms.every(t=>!t.degenerate),'random data is never degenerate');
}
// UI contract: workflow markers and menu registration
{
  const workflow=fs.readFileSync(new URL('../src/advanced-design-workflow.js',import.meta.url),'utf8');
  const flow=fs.readFileSync(new URL('../src/analysis-flow.js',import.meta.url),'utf8');
  for(const marker of ["'parallel-analysis'",'parameterField(data,P)','data-${prefix}-param','resultActions','advancedDesignPosthoc','data-export-scope','Semua kolom numerik dicentang otomatis','degenerateNote'])assert.ok(workflow.includes(marker),`workflow missing ${marker}`);
  for(const key of ['strip','splitsplit','three','latin'])assert.ok(flow.includes(`['advancedDesign','${key}'`),`menu missing ${key}`);
  assert.ok(flow.includes("type==='advancedDesign'")&&flow.includes('openAdvancedDesign'),'analysis-flow dispatcher missing advancedDesign');
}
console.log('advanced design checks passed');
