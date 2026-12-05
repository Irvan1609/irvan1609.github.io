import jStat from 'jstat';
import {fTail,compareMeans} from './statistics-engine.js';

const sum=x=>x.reduce((a,b)=>a+b,0),mean=x=>sum(x)/x.length;
const label=v=>String(v??'').trim();
const levels=values=>[...new Set(values.map(label))];

function requireRows(rows,width,message){
  if(!Array.isArray(rows)||!rows.length||rows.some(r=>!Array.isArray(r)||r.length!==width))throw Error(message);
  if(rows.some(r=>!Number.isFinite(r[width-1])))throw Error('Nilai respon harus numerik pada semua baris.');
  if(rows.some(r=>r.slice(0,width-1).some(v=>label(v)==='')))throw Error('Label faktor, blok, atau ulangan tidak boleh kosong.');
}

// Sum of squares for balanced, complete data. R(T) = sum over cells of T of (cell sum)^2 / cell size;
// the effect of a factor subset S follows from inclusion-exclusion over its subsets.
function balancedKit(rows,factorCount){
  const y=rows.map(r=>r[factorCount]),n=rows.length,cache=new Map();
  const raw=subset=>{
    const id=subset.join(',');if(cache.has(id))return cache.get(id);
    const cells=new Map();
    for(const row of rows){const k=subset.map(i=>label(row[i])).join('\0');const c=cells.get(k)||{s:0,n:0};c.s+=row[factorCount];c.n+=1;cells.set(k,c);}
    const value=sum([...cells.values()].map(c=>c.s*c.s/c.n));cache.set(id,value);return value;
  };
  const effect=subset=>{
    let total=0;const size=subset.length;
    for(let mask=0;mask<(1<<size);mask++){
      const part=subset.filter((_,i)=>mask&(1<<i)),sign=(size-part.length)%2===0?1:-1;
      total+=sign*raw(part);
    }
    return total;
  };
  const totalSS=sum(y.map(v=>v*v))-raw([]);
  return {n,y,raw,effect,totalSS,grand:mean(y)};
}

function assertCompleteCrossing(rows,factorCount,names){
  const sets=Array.from({length:factorCount},(_,i)=>levels(rows.map(r=>r[i])));
  const expected=sets.reduce((p,s)=>p*s.length,1);
  if(sets.some(s=>s.length<2))throw Error(`Setiap faktor memerlukan minimal 2 taraf (${names.join(', ')}).`);
  if(rows.length!==expected)throw Error('Data tidak lengkap atau tidak seimbang: setiap kombinasi harus muncul tepat satu kali.');
  const seen=new Set();
  for(const row of rows){const k=JSON.stringify(row.slice(0,factorCount).map(label));if(seen.has(k))throw Error('Ada kombinasi faktor yang muncul lebih dari satu kali.');seen.add(k);}
  return sets;
}

function makeTerm(name,ss,df,denominator=null){
  const ms=df>0?ss/df:null;
  const ratio=denominator&&denominator.ms>0&&ms!==null?ms/denominator.ms:null;
  // An effect tested against an (almost) zero error mean square has no meaningful F: flag it instead of printing 1e13.
  const degenerate=Boolean(denominator)&&ms!==null&&ms>0&&(!(denominator.ms>0)||ratio>1e10);
  const f=degenerate?null:ratio;
  return {label:name,ss,df,ms,f,degenerate,
    p:f===null?null:fTail(f,df,denominator.df),
    f05:f===null?null:jStat.centralF.inv(.95,df,denominator.df),
    f01:f===null?null:jStat.centralF.inv(.99,df,denominator.df),
    error:denominator?denominator.label:null};
}
function errorStratum(name,ss,df){return {label:name,ss,df,ms:df>0?ss/df:null};}
function pool(name,parts){return errorStratum(name,sum(parts.map(p=>p.ss)),sum(parts.map(p=>p.df)));}
function cv(errorMs,grand){return grand!==0&&errorMs>=0?Math.sqrt(errorMs)/Math.abs(grand)*100:null;}

function marginMeans(rows,factorIndices,factorCount,n,denominator){
  const cells=new Map();
  for(const row of rows){
    const k=factorIndices.map(i=>label(row[i])).join('\0');
    const c=cells.get(k)||{values:[],parts:factorIndices.map(i=>label(row[i]))};c.values.push(row[factorCount]);cells.set(k,c);
  }
  return {items:[...cells.values()].map(c=>({label:c.parts.join(' × '),parts:c.parts,mean:mean(c.values),n:c.values.length})),error:denominator?{label:denominator.label,ms:denominator.ms,df:denominator.df}:null};
}

// Latin square: rows are [row, column, treatment, y].
export function latinSquareAnova(rows){
  requireRows(rows,4,'Bujur sangkar latin memerlukan Baris, Kolom, Perlakuan, dan Y numerik.');
  const R=levels(rows.map(r=>r[0])),C=levels(rows.map(r=>r[1])),T=levels(rows.map(r=>r[2]));
  const k=R.length;
  if(k<3)throw Error('Bujur sangkar latin memerlukan minimal 3 taraf.');
  if(C.length!==k||T.length!==k||rows.length!==k*k)throw Error('Bujur sangkar latin harus berukuran k × k dengan k baris, k kolom, dan k perlakuan.');
  const cellKeys=new Set(),rowTreat=new Set(),colTreat=new Set();
  for(const r of rows){
    const cell=`${label(r[0])}\0${label(r[1])}`,rt=`${label(r[0])}\0${label(r[2])}`,ct=`${label(r[1])}\0${label(r[2])}`;
    if(cellKeys.has(cell))throw Error('Ada sel baris × kolom ganda pada bujur sangkar latin.');
    if(rowTreat.has(rt)||colTreat.has(ct))throw Error('Susunan bukan bujur sangkar latin: setiap perlakuan harus muncul tepat satu kali pada setiap baris dan kolom.');
    cellKeys.add(cell);rowTreat.add(rt);colTreat.add(ct);
  }
  const kit=balancedKit(rows,3),ssR=kit.effect([0]),ssC=kit.effect([1]),ssT=kit.effect([2]);
  const dfE=(k-1)*(k-2),ssE=kit.totalSS-ssR-ssC-ssT;
  const error=errorStratum('Galat',Math.max(ssE,0),dfE);
  const terms=[makeTerm('Baris',ssR,k-1,error),makeTerm('Kolom',ssC,k-1,error),makeTerm('Perlakuan',ssT,k-1,error),{...error,f:null,p:null,f05:null,f01:null,error:null},{label:'Total',ss:kit.totalSS,df:k*k-1,ms:null,f:null,p:null,f05:null,f01:null,error:null}];
  return {design:'latin',n:rows.length,k,grand:kit.grand,cv:cv(error.ms,kit.grand),terms,means:{Perlakuan:marginMeans(rows,[2],3,kit.n,error)},errors:{Galat:error}};
}

// Three-factor factorial. rows are [A, B, C, replicate/block, y]. blocked=true treats the fourth column as complete blocks.
export function threeFactorAnova(rows,{blocked=false}={}){
  requireRows(rows,5,'Faktorial tiga faktor memerlukan Faktor A, B, C, Ulangan/Blok, dan Y numerik.');
  const A=levels(rows.map(r=>r[0])),B=levels(rows.map(r=>r[1])),C=levels(rows.map(r=>r[2])),R=levels(rows.map(r=>r[3]));
  if(A.length<2||B.length<2||C.length<2)throw Error('Setiap faktor memerlukan minimal 2 taraf.');
  if(R.length<2)throw Error('Diperlukan minimal 2 ulangan agar galat dapat diduga.');
  assertCompleteCrossing(rows,4,['A','B','C','Ulangan']);
  const kit=balancedKit(rows,4),a=A.length,b=B.length,c=C.length,r=R.length;
  const ss={A:kit.effect([0]),B:kit.effect([1]),C:kit.effect([2]),AB:kit.effect([0,1]),AC:kit.effect([0,2]),BC:kit.effect([1,2]),ABC:kit.effect([0,1,2])};
  const ssBlock=blocked?kit.effect([3]):0,ssTreat=kit.raw([0,1,2])-kit.raw([]);
  const ssE=kit.totalSS-ssTreat-ssBlock,dfE=blocked?(a*b*c-1)*(r-1):a*b*c*(r-1);
  const error=errorStratum('Galat',Math.max(ssE,0),dfE);
  const terms=[];
  if(blocked)terms.push({...makeTerm('Blok',ssBlock,r-1,error)});
  terms.push(makeTerm('A',ss.A,a-1,error),makeTerm('B',ss.B,b-1,error),makeTerm('C',ss.C,c-1,error),makeTerm('A × B',ss.AB,(a-1)*(b-1),error),makeTerm('A × C',ss.AC,(a-1)*(c-1),error),makeTerm('B × C',ss.BC,(b-1)*(c-1),error),makeTerm('A × B × C',ss.ABC,(a-1)*(b-1)*(c-1),error));
  terms.push({...error,f:null,p:null,f05:null,f01:null,error:null},{label:'Total',ss:kit.totalSS,df:rows.length-1,ms:null,f:null,p:null,f05:null,f01:null,error:null});
  const means={A:marginMeans(rows,[0],4,kit.n,error),B:marginMeans(rows,[1],4,kit.n,error),C:marginMeans(rows,[2],4,kit.n,error),'A × B':marginMeans(rows,[0,1],4,kit.n,error),'A × C':marginMeans(rows,[0,2],4,kit.n,error),'B × C':marginMeans(rows,[1,2],4,kit.n,error),'A × B × C':marginMeans(rows,[0,1,2],4,kit.n,error)};
  return {design:blocked?'three-factor-rcbd':'three-factor-crd',n:rows.length,levels:{A,B,C,replicates:R},grand:kit.grand,cv:cv(error.ms,kit.grand),terms,means,errors:{Galat:error}};
}

// Strip-plot in complete blocks. rows are [block, column factor A, row factor B, y].
export function stripPlotAnova(rows){
  requireRows(rows,4,'Strip-plot memerlukan Blok, Faktor Kolom, Faktor Baris, dan Y numerik.');
  const [Rk,A,B]=assertCompleteCrossing(rows,3,['Blok','Kolom','Baris']);
  const r=Rk.length,a=A.length,b=B.length,kit=balancedKit(rows,3);
  const ea=errorStratum('Galat (a) = Blok × Kolom',kit.effect([0,1]),(r-1)*(a-1));
  const eb=errorStratum('Galat (b) = Blok × Baris',kit.effect([0,2]),(r-1)*(b-1));
  const ec=errorStratum('Galat (c) = Blok × Kolom × Baris',kit.effect([0,1,2]),(r-1)*(a-1)*(b-1));
  const terms=[
    {...makeTerm('Blok',kit.effect([0]),r-1,null)},
    makeTerm('Kolom (A)',kit.effect([1]),a-1,ea),{...ea,f:null,p:null,f05:null,f01:null,error:null},
    makeTerm('Baris (B)',kit.effect([2]),b-1,eb),{...eb,f:null,p:null,f05:null,f01:null,error:null},
    makeTerm('Kolom × Baris',kit.effect([1,2]),(a-1)*(b-1),ec),{...ec,f:null,p:null,f05:null,f01:null,error:null},
    {label:'Total',ss:kit.totalSS,df:rows.length-1,ms:null,f:null,p:null,f05:null,f01:null,error:null}
  ];
  const means={'Kolom (A)':marginMeans(rows,[1],3,kit.n,ea),'Baris (B)':marginMeans(rows,[2],3,kit.n,eb),'Kolom × Baris':marginMeans(rows,[1,2],3,kit.n,ec)};
  return {design:'strip-plot',n:rows.length,levels:{blocks:Rk,A,B},grand:kit.grand,cvA:cv(ea.ms,kit.grand),cvB:cv(eb.ms,kit.grand),cvC:cv(ec.ms,kit.grand),terms,means,errors:{a:ea,b:eb,c:ec},lowErrorDf:[ea,eb,ec].filter(e=>e.df<6).map(e=>e.label)};
}

// Split-split-plot in complete blocks. rows are [block, A (main), B (sub), C (sub-sub), y].
export function splitSplitPlotAnova(rows){
  requireRows(rows,5,'Split-split-plot memerlukan Blok, Faktor A, B, C, dan Y numerik.');
  const [Rk,A,B,C]=assertCompleteCrossing(rows,4,['Blok','A','B','C']);
  const r=Rk.length,a=A.length,b=B.length,c=C.length,kit=balancedKit(rows,4);
  const ea=errorStratum('Galat (a) = Blok × A',kit.effect([0,1]),(r-1)*(a-1));
  const eb=pool('Galat (b) = Blok × B + Blok × A × B',[errorStratum('',kit.effect([0,2]),(r-1)*(b-1)),errorStratum('',kit.effect([0,1,2]),(r-1)*(a-1)*(b-1))]);eb.label='Galat (b) = Blok × B + Blok × A × B';
  const ec=pool('Galat (c)',[errorStratum('',kit.effect([0,3]),(r-1)*(c-1)),errorStratum('',kit.effect([0,1,3]),(r-1)*(a-1)*(c-1)),errorStratum('',kit.effect([0,2,3]),(r-1)*(b-1)*(c-1)),errorStratum('',kit.effect([0,1,2,3]),(r-1)*(a-1)*(b-1)*(c-1))]);ec.label='Galat (c) = interaksi Blok dengan C';
  const plain=e=>({...e,f:null,p:null,f05:null,f01:null,error:null});
  const terms=[
    makeTerm('Blok',kit.effect([0]),r-1,null),
    makeTerm('A (petak utama)',kit.effect([1]),a-1,ea),plain(ea),
    makeTerm('B (anak petak)',kit.effect([2]),b-1,eb),makeTerm('A × B',kit.effect([1,2]),(a-1)*(b-1),eb),plain(eb),
    makeTerm('C (anak-anak petak)',kit.effect([3]),c-1,ec),makeTerm('A × C',kit.effect([1,3]),(a-1)*(c-1),ec),makeTerm('B × C',kit.effect([2,3]),(b-1)*(c-1),ec),makeTerm('A × B × C',kit.effect([1,2,3]),(a-1)*(b-1)*(c-1),ec),plain(ec),
    {label:'Total',ss:kit.totalSS,df:rows.length-1,ms:null,f:null,p:null,f05:null,f01:null,error:null}
  ];
  const means={'A (petak utama)':marginMeans(rows,[1],4,kit.n,ea),'B (anak petak)':marginMeans(rows,[2],4,kit.n,eb),'A × B':marginMeans(rows,[1,2],4,kit.n,eb),'C (anak-anak petak)':marginMeans(rows,[3],4,kit.n,ec),'A × C':marginMeans(rows,[1,3],4,kit.n,ec),'B × C':marginMeans(rows,[2,3],4,kit.n,ec),'A × B × C':marginMeans(rows,[1,2,3],4,kit.n,ec)};
  return {design:'split-split-plot',n:rows.length,levels:{blocks:Rk,A,B,C},grand:kit.grand,cvA:cv(ea.ms,kit.grand),cvB:cv(eb.ms,kit.grand),cvC:cv(ec.ms,kit.grand),terms,means,errors:{a:ea,b:eb,c:ec},lowErrorDf:[ea,eb,ec].filter(e=>e.df<6).map(e=>e.label)};
}

// Post-hoc comparisons for every effect that has means. Each comparison uses the error stratum that is the
// denominator of that effect's F test, and runs only when that F test is significant at alpha.
export function advancedDesignPosthoc(result,method='none',alpha=.05){
  if(!result?.terms||!result?.means||!['none','bnt','bnj','dmrt'].includes(method)||![.05,.01].includes(alpha))throw Error('Pengaturan uji lanjut tidak valid.');
  const comparisons=[];
  for(const [effect,info] of Object.entries(result.means)){
    const term=result.terms.find(t=>t.label===effect),error=info.error;
    const items=info.items.map(item=>({label:item.label,mean:item.mean,n:item.n}));
    const significant=Boolean(term)&&Number.isFinite(term.p)&&term.p<alpha;
    const base={effect,error:error?.label||null,mse:error?.ms??null,df:error?.df??null,significant,method:'none',items:items.map(item=>({...item,letters:[]})),critical:[],pairs:[]};
    if(method==='none'||!significant||!error||!(error.ms>0)){comparisons.push(base);continue;}
    try{comparisons.push({...base,...compareMeans(items,method,alpha,error.ms,error.df),effect,error:error.label,mse:error.ms,df:error.df,significant});}
    catch(e){comparisons.push({...base,note:e.message});}
  }
  return {method,alpha,comparisons};
}
