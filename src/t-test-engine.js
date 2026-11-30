import jStat from 'jstat';

const sum=x=>x.reduce((a,b)=>a+b,0),mean=x=>sum(x)/x.length;
const variance=x=>{const m=mean(x);return sum(x.map(v=>(v-m)**2))/(x.length-1);};
const median=x=>{const s=[...x].sort((a,b)=>a-b),h=s.length>>1;return s.length%2?s[h]:(s[h-1]+s[h])/2;};
const ALTERNATIVES=['two.sided','greater','less'];

// jStat's inverse CDFs are accurate to roughly 1e-8; a few Newton steps on the (more accurate) CDF tighten them.
function refine(p,start,cdf,pdf){
  let q=start;
  for(let i=0;i<4;i++){const density=pdf(q);if(!(density>0)||!Number.isFinite(q))break;const next=q-(cdf(q)-p)/density;if(!Number.isFinite(next))break;q=next;}
  return q;
}
const tQuantile=(p,df)=>refine(p,jStat.studentt.inv(p,df),q=>jStat.studentt.cdf(q,df),q=>jStat.studentt.pdf(q,df));
const fQuantile=(p,d1,d2)=>refine(p,jStat.centralF.inv(p,d1,d2),q=>jStat.centralF.cdf(q,d1,d2),q=>jStat.centralF.pdf(q,d1,d2));

function clean(values,name){
  if(!Array.isArray(values))throw Error(`${name}: data tidak valid.`);
  if(values.some(v=>!Number.isFinite(v)))throw Error(`${name}: semua nilai harus numerik.`);
  return values;
}
function describe(values){
  const n=values.length,m=mean(values),sd=n>1?Math.sqrt(variance(values)):null;
  return {n,mean:m,sd,se:sd===null?null:sd/Math.sqrt(n),min:Math.min(...values),max:Math.max(...values),median:median(values)};
}
function tTail(t,df,alternative){
  const lower=jStat.studentt.cdf(t,df),upper=jStat.studentt.cdf(-t,df);
  if(alternative==='greater')return upper;
  if(alternative==='less')return lower;
  return Math.min(1,2*Math.min(lower,upper));
}
function interval(estimate,se,df,alternative,confLevel){
  if(alternative==='two.sided'){const q=tQuantile(1-(1-confLevel)/2,df);return [estimate-q*se,estimate+q*se];}
  const q=tQuantile(confLevel,df);
  return alternative==='greater'?[estimate-q*se,Infinity]:[-Infinity,estimate+q*se];
}

// F test for equality of variances, same convention as R's var.test (two-sided, ratio = var(x)/var(y)).
export function varianceTest(x,y,confLevel=.95){
  clean(x,'Perlakuan 1');clean(y,'Perlakuan 2');
  if(x.length<2||y.length<2)throw Error('Setiap kelompok memerlukan minimal 2 pengamatan.');
  const vx=variance(x),vy=variance(y);
  if(!(vx>0)||!(vy>0))throw Error('Ragam nol: data pada salah satu kelompok konstan, uji F tidak dapat dihitung.');
  const df1=x.length-1,df2=y.length-1,f=vx/vy,lower=jStat.centralF.cdf(f,df1,df2),upper=jStat.centralF.cdf(1/f,df2,df1);
  const beta=(1-confLevel)/2;
  return {f,df1,df2,p:Math.min(1,2*Math.min(lower,upper)),ratio:f,ciLow:f/fQuantile(1-beta,df1,df2),ciHigh:f/fQuantile(beta,df1,df2),varX:vx,varY:vy};
}

/**
 * Two-treatment t test.
 * paired=false: independent samples, equalVar=true uses the pooled variance (as agh_uji_t), false uses Welch.
 * paired=true: x[i] and y[i] are the same unit; the test is on the differences.
 */
export function tTest(x,y,{paired=false,alternative='two.sided',equalVar=true,confLevel=.95}={}){
  if(!ALTERNATIVES.includes(alternative))throw Error('Hipotesis alternatif tidak valid.');
  if(!(confLevel>0&&confLevel<1))throw Error('Tingkat kepercayaan tidak valid.');
  clean(x,'Perlakuan 1');clean(y,'Perlakuan 2');
  const gx=describe(x),gy=describe(y);
  if(paired){
    if(x.length!==y.length)throw Error('Uji berpasangan memerlukan jumlah pengamatan yang sama pada kedua perlakuan.');
    if(x.length<2)throw Error('Uji berpasangan memerlukan minimal 2 pasang pengamatan.');
    const d=x.map((v,i)=>v-y[i]),md=mean(d),vd=variance(d);
    if(!(vd>0))throw Error('Selisih pasangan konstan (data hampir identik); uji t tidak dapat dihitung.');
    const se=Math.sqrt(vd/d.length),df=d.length-1,t=md/se,ci=interval(md,se,df,alternative,confLevel);
    return {method:'Uji t berpasangan',paired:true,alternative,confLevel,groups:[gx,gy],diff:md,se,t,df,p:tTail(t,df,alternative),ciLow:ci[0],ciHigh:ci[1],effectSize:md/Math.sqrt(vd),effectLabel:'d (selisih berpasangan)',pairs:d.length,varianceTest:null};
  }
  if(x.length<2||y.length<2)throw Error('Setiap kelompok memerlukan minimal 2 pengamatan.');
  const vx=variance(x),vy=variance(y),nx=x.length,ny=y.length,diff=gx.mean-gy.mean;
  if(!(vx>0)&&!(vy>0))throw Error('Kedua kelompok konstan; uji t tidak dapat dihitung.');
  let se,df,sp=null;
  if(equalVar){df=nx+ny-2;sp=Math.sqrt(((nx-1)*vx+(ny-1)*vy)/df);se=sp*Math.sqrt(1/nx+1/ny);}
  else{const a=vx/nx,b=vy/ny;se=Math.sqrt(a+b);df=(a+b)**2/(a*a/(nx-1)+b*b/(ny-1));}
  const t=diff/se,ci=interval(diff,se,df,alternative,confLevel);
  const pooled=Math.sqrt(((nx-1)*vx+(ny-1)*vy)/(nx+ny-2));
  let varTest=null;try{varTest=varianceTest(x,y,confLevel);}catch{varTest=null;}
  return {method:equalVar?'Uji t independen (ragam sama)':'Uji t Welch (ragam berbeda)',paired:false,equalVar,alternative,confLevel,groups:[gx,gy],diff,se,t,df,p:tTail(t,df,alternative),ciLow:ci[0],ciHigh:ci[1],effectSize:diff/pooled,effectLabel:'d Cohen',varianceTest:varTest};
}

// Box plot summary (Tukey: quartiles by linear interpolation, whiskers to the last point within 1.5 IQR).
export function boxSummary(values){
  const s=[...clean(values,'Data')].sort((a,b)=>a-b),q=p=>{const h=(s.length-1)*p,lo=Math.floor(h),hi=Math.ceil(h);return s[lo]+(s[hi]-s[lo])*(h-lo);};
  const q1=q(.25),med=q(.5),q3=q(.75),iqr=q3-q1,lowFence=q1-1.5*iqr,highFence=q3+1.5*iqr;
  const inside=s.filter(v=>v>=lowFence&&v<=highFence);
  return {q1,median:med,q3,whiskerLow:Math.min(...inside),whiskerHigh:Math.max(...inside),outliers:s.filter(v=>v<lowFence||v>highFence),mean:mean(s),n:s.length};
}
