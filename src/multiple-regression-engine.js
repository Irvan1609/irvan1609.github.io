import jStat from 'jstat';
import {fTail} from './statistics-engine.js';

const sum=x=>x.reduce((a,b)=>a+b,0),mean=x=>sum(x)/x.length;
const INTERCEPT='(Intersep)';

function validate(y,predictors){
  if(!Array.isArray(y)||y.some(v=>!Number.isFinite(v)))throw Error('Respon harus numerik pada semua pengamatan.');
  if(!Array.isArray(predictors)||!predictors.length)throw Error('Pilih minimal satu prediktor.');
  const names=new Set();
  for(const p of predictors){
    if(!p||typeof p.name!=='string'||!Array.isArray(p.values)||p.values.length!==y.length)throw Error('Panjang data prediktor harus sama dengan respon.');
    if(p.values.some(v=>!Number.isFinite(v)))throw Error(`Prediktor ${p.name}: semua nilai harus numerik.`);
    if(names.has(p.name))throw Error(`Nama prediktor ganda: ${p.name}.`);names.add(p.name);
  }
}

// Least squares by Householder QR on [1, x1, ..., xk]. Returns coefficients, residual SS and diag((X'X)^-1).
function olsCore(y,cols){
  const n=y.length,p=cols.length+1,R=Array.from({length:n},(_,i)=>[1,...cols.map(c=>c[i])]),qty=[...y];
  const scale=Array.from({length:p},(_,j)=>Math.sqrt(sum(R.map(r=>r[j]**2)))||1);
  for(let k=0;k<p;k++){
    let norm=0;for(let i=k;i<n;i++)norm+=R[i][k]**2;norm=Math.sqrt(norm);
    if(norm<=1e-10*scale[k])return {singular:k};
    const alpha=R[k][k]>0?-norm:norm,v=new Array(n).fill(0);
    for(let i=k;i<n;i++)v[i]=R[i][k];v[k]-=alpha;
    let vv=0;for(let i=k;i<n;i++)vv+=v[i]*v[i];
    if(vv>0){
      for(let j=k;j<p;j++){let dot=0;for(let i=k;i<n;i++)dot+=v[i]*R[i][j];const f=2*dot/vv;for(let i=k;i<n;i++)R[i][j]-=f*v[i];}
      let dot=0;for(let i=k;i<n;i++)dot+=v[i]*qty[i];const f=2*dot/vv;for(let i=k;i<n;i++)qty[i]-=f*v[i];
    }
    if(Math.abs(R[k][k])<=1e-10*scale[k])return {singular:k};
  }
  const beta=new Array(p).fill(0);
  for(let k=p-1;k>=0;k--){let s=qty[k];for(let j=k+1;j<p;j++)s-=R[k][j]*beta[j];beta[k]=s/R[k][k];}
  let rss=0;for(let i=p;i<n;i++)rss+=qty[i]*qty[i];
  // R^-1 by back substitution; diag((X'X)^-1) = row sums of squares of R^-1.
  const inv=Array.from({length:p},()=>new Array(p).fill(0));
  for(let c=0;c<p;c++){inv[c][c]=1/R[c][c];for(let i=c-1;i>=0;i--){let s=0;for(let j=i+1;j<=c;j++)s+=R[i][j]*inv[j][c];inv[i][c]=-s/R[i][i];}}
  const diag=Array.from({length:p},(_,i)=>{let s=0;for(let j=i;j<p;j++)s+=inv[i][j]**2;return s;});
  return {beta,rss,diag,df:n-p};
}

function collinearMessage(predictors,index){
  const name=index===0?'intersep':predictors[index-1]?.name;
  return `Multikolinearitas sempurna: ${name} merupakan kombinasi linear prediktor lain. Keluarkan salah satu prediktor yang redundan.`;
}

function r2Of(y,cols){
  const core=olsCore(y,cols);if(core.singular!==undefined)return 1;
  const m=mean(y),tss=sum(y.map(v=>(v-m)**2));return tss>0?1-core.rss/tss:0;
}

/** Multiple linear regression with intercept. predictors: [{name, values}]. */
export function fitLinear(y,predictors){
  validate(y,predictors);
  const n=y.length,k=predictors.length,p=k+1;
  if(n<=p)throw Error(`Jumlah pengamatan (${n}) harus lebih besar dari jumlah parameter model (${p}).`);
  const m=mean(y),tss=sum(y.map(v=>(v-m)**2));
  if(!(tss>0))throw Error('Respon konstan; regresi tidak dapat dihitung.');
  const core=olsCore(y,predictors.map(q=>q.values));
  if(core.singular!==undefined)throw Error(collinearMessage(predictors,core.singular));
  const df=n-p,perfect=core.rss<=1e-12*tss,sigma2=core.rss/df,sdY=Math.sqrt(tss/(n-1));
  const r2=1-core.rss/tss,adjustedR2=1-(1-r2)*(n-1)/df;
  const F=!perfect&&sigma2>0?((tss-core.rss)/k)/sigma2:null;
  const vifs=k>=2?predictors.map((q,j)=>{const others=predictors.filter((_,i)=>i!==j).map(o=>o.values),r=r2Of(q.values,others);return r>=1-1e-12?Infinity:1/(1-r);}):predictors.map(()=>null);
  const coefficients=[INTERCEPT,...predictors.map(q=>q.name)].map((name,i)=>{
    const b=core.beta[i],se=Math.sqrt(sigma2*core.diag[i]),t=!perfect&&se>0?b/se:null;
    const sd=i===0?null:Math.sqrt(sum(predictors[i-1].values.map(v=>(v-mean(predictors[i-1].values))**2))/(n-1));
    return {name,b,se,t,p:t===null?null:Math.min(1,2*jStat.studentt.cdf(-Math.abs(t),df)),standardized:i===0?null:b*sd/sdY,vif:i===0?null:vifs[i-1]};
  });
  return {n,k,df,rss:core.rss,tss,r2,adjustedR2,sigma:Math.sqrt(sigma2),F,pF:F===null?null:fTail(F,k,df),coefficients,perfectFit:perfect,terms:predictors.map(q=>q.name)};
}

const aicOf=(n,rss,params)=>n*Math.log(Math.max(rss,Number.MIN_VALUE)/n)+2*params;

/**
 * Two-direction stepwise selection following R's step(): AIC = n*log(RSS/n) + 2*(number of parameters),
 * candidates are dropping each term in the model and adding each term outside it, ties keep the current model,
 * and the search stops when no move lowers the AIC. A move must beat the current AIC by a tiny relative margin
 * (1e-9) so that floating-point noise cannot make the search add and drop the same term repeatedly.
 */
export function stepwiseRegression(y,predictors,{start='full'}={}){
  validate(y,predictors);
  if(!['full','null'].includes(start))throw Error('Titik awal stepwise tidak valid.');
  const n=y.length,k=predictors.length;
  if(n<=k+1&&start==='full')throw Error(`Jumlah pengamatan (${n}) harus lebih besar dari jumlah parameter model penuh (${k+1}).`);
  if(n<4)throw Error('Stepwise memerlukan minimal 4 pengamatan.');
  const m=mean(y);if(!(sum(y.map(v=>(v-m)**2))>0))throw Error('Respon konstan; regresi tidak dapat dihitung.');
  const evaluate=set=>{
    const idx=[...set].sort((a,b)=>a-b),core=olsCore(y,idx.map(i=>predictors[i].values));
    if(core.singular!==undefined)return null;
    if(n-idx.length-1<1)return null;
    return {idx,rss:core.rss,df:core.df,aic:aicOf(n,core.rss,idx.length+1)};
  };
  let current=new Set(start==='full'?predictors.map((_,i)=>i):[]),state=evaluate(current);
  if(!state)throw Error('Model awal tidak dapat dihitung (kemungkinan multikolinearitas sempurna antar prediktor).');
  const steps=[{label:'Awal',change:null,term:null,df:null,deviance:null,residDf:state.df,residDev:state.rss,aic:state.aic,terms:predictors.filter((_,i)=>current.has(i)).map(q=>q.name)}];
  for(let guard=0;guard<2*k+2;guard++){
    const candidates=[];
    for(const i of [...current].sort((a,b)=>a-b)){const next=new Set(current);next.delete(i);const fit=evaluate(next);if(fit)candidates.push({kind:'-',i,set:next,fit});}
    for(let i=0;i<k;i++){if(current.has(i))continue;const next=new Set(current);next.add(i);const fit=evaluate(next);if(fit)candidates.push({kind:'+',i,set:next,fit});}
    const threshold=state.aic-1e-9*Math.max(1,Math.abs(state.aic));
    let best=null;for(const c of candidates)if(c.fit.aic<(best?best.fit.aic:threshold))best=c;
    if(!best)break;
    steps.push({label:`${best.kind} ${predictors[best.i].name}`,change:best.kind,term:predictors[best.i].name,df:best.fit.df-state.df,deviance:Math.abs(best.fit.rss-state.rss),residDf:best.fit.df,residDev:best.fit.rss,aic:best.fit.aic,terms:predictors.filter((_,i)=>best.set.has(i)).map(q=>q.name)});
    current=best.set;state=best.fit;
  }
  const finalPredictors=predictors.filter((_,i)=>current.has(i));
  const final=finalPredictors.length?fitLinear(y,finalPredictors):null;
  return {start,n,steps,finalTerms:finalPredictors.map(q=>q.name),final,full:(()=>{try{return k+1<n?fitLinear(y,predictors):null;}catch{return null;}})()};
}
