const sum=x=>x.reduce((a,b)=>a+b,0),mean=x=>sum(x)/x.length;
export const LINKAGES=['ward.D2','complete','average','single'];
export const MAX_ENTITIES=400;

/**
 * Mean of every variable per identity (as agh_rata_rata: aggregate(..., mean, na.rm = TRUE)).
 * ids: label per row; matrix: rows of numbers, with null/undefined for blank cells. Labels are sorted like R's aggregate.
 */
export function aggregateMeans(ids,matrix,variableNames=[]){
  if(!Array.isArray(ids)||!Array.isArray(matrix)||ids.length!==matrix.length||!ids.length)throw Error('Data identitas dan variabel tidak konsisten.');
  const width=matrix[0].length;
  if(matrix.some(r=>!Array.isArray(r)||r.length!==width))throw Error('Setiap baris harus memiliki jumlah variabel yang sama.');
  const groups=new Map();
  ids.forEach((id,i)=>{
    const key=String(id??'').trim();if(!key)throw Error(`Baris ${i+1}: identitas (perlakuan/genotipe) kosong.`);
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(matrix[i]);
  });
  const labels=[...groups.keys()].sort((a,b)=>a.localeCompare(b,'en'));
  const means=labels.map(label=>{
    const rows=groups.get(label);
    return Array.from({length:width},(_,j)=>{
      const values=rows.map(r=>r[j]).filter(v=>v!==null&&v!==undefined);
      if(values.some(v=>!Number.isFinite(v)))throw Error(`Nilai variabel ${variableNames[j]??j+1} pada ${label} bukan angka.`);
      if(!values.length)throw Error(`Variabel ${variableNames[j]??j+1} tidak memiliki data pada ${label}.`);
      return mean(values);
    });
  });
  return {labels,means,counts:labels.map(l=>groups.get(l).length)};
}

/** z-score by column (sd with n-1), the scaling of scale() / pheatmap(scale = "column"). */
export function standardizeColumns(matrix,names=[]){
  const n=matrix.length,p=matrix[0]?.length||0;
  if(n<2||p<1)throw Error('Standardisasi memerlukan minimal 2 baris dan 1 variabel.');
  const mu=Array.from({length:p},(_,j)=>mean(matrix.map(r=>r[j]))),sd=Array.from({length:p},(_,j)=>Math.sqrt(sum(matrix.map(r=>(r[j]-mu[j])**2))/(n-1)));
  sd.forEach((s,j)=>{if(!(s>0))throw Error(`Variabel ${names[j]??j+1} bernilai konstan setelah dirata-ratakan; tidak dapat distandarisasi.`);});
  return {z:matrix.map(r=>r.map((v,j)=>(v-mu[j])/sd[j])),mean:mu,sd};
}

export function euclideanDistances(rows){
  const n=rows.length,D=Array.from({length:n},()=>new Array(n).fill(0));
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){let s=0;for(let k=0;k<rows[i].length;k++)s+=(rows[i][k]-rows[j][k])**2;D[i][j]=D[j][i]=Math.sqrt(s);}
  return D;
}

/**
 * Agglomerative clustering through Lance-Williams updates. Output follows R's hclust conventions:
 * merge rows hold negative observation numbers for singletons and positive step numbers for clusters (singleton first,
 * then ascending), heights are on the original distance scale (ward.D2 uses squared distances internally and reports sqrt).
 */
export function hclust(D,method='ward.D2'){
  if(!LINKAGES.includes(method))throw Error('Metode linkage tidak dikenal.');
  const n=D.length;
  if(n<2)throw Error('Gerombol memerlukan minimal 2 objek.');
  if(n>MAX_ENTITIES)throw Error(`Jumlah objek (${n}) melebihi batas ${MAX_ENTITIES} untuk gerombol di browser.`);
  if(D.some(r=>r.length!==n||r.some(v=>!Number.isFinite(v)||v<0)))throw Error('Matriks jarak tidak valid.');
  for(let i=0;i<n;i++){if(D[i][i]!==0)throw Error('Matriks jarak tidak valid: diagonal harus nol.');for(let j=i+1;j<n;j++)if(Math.abs(D[i][j]-D[j][i])>1e-12*Math.max(1,D[i][j]))throw Error('Matriks jarak tidak valid: tidak simetris.');}
  const ward=method==='ward.D2',d=D.map(r=>r.map(v=>ward?v*v:v));
  const active=Array.from({length:n},(_,i)=>i),label=Array.from({length:n},(_,i)=>-(i+1)),size=new Array(n).fill(1),members=Array.from({length:n},(_,i)=>[i]);
  const merge=[],height=[],coph=Array.from({length:n},()=>new Array(n).fill(0));
  for(let step=1;step<n;step++){
    let bi=-1,bj=-1,best=Infinity;
    for(let a=0;a<active.length;a++)for(let b=a+1;b<active.length;b++){const v=d[active[a]][active[b]];if(v<best){best=v;bi=active[a];bj=active[b];}}
    const h=ward?Math.sqrt(best):best;
    const pair=[label[bi],label[bj]].sort((x,y)=>(x<0&&y<0)?y-x:(x<0)?-1:(y<0)?1:x-y);
    merge.push(pair);height.push(h);
    for(const a of members[bi])for(const b of members[bj])coph[a][b]=coph[b][a]=h;
    for(const k of active){
      if(k===bi||k===bj)continue;
      const dik=d[bi][k],djk=d[bj][k],ni=size[bi],nj=size[bj],nk=size[k];
      let v;
      if(method==='single')v=Math.min(dik,djk);
      else if(method==='complete')v=Math.max(dik,djk);
      else if(method==='average')v=(ni*dik+nj*djk)/(ni+nj);
      else v=((ni+nk)*dik+(nj+nk)*djk-nk*best)/(ni+nj+nk);
      d[bi][k]=d[k][bi]=v;
    }
    size[bi]=size[bi]+size[bj];members[bi]=members[bi].concat(members[bj]);label[bi]=step;
    active.splice(active.indexOf(bj),1);
  }
  const leaves=node=>node<0?[-node-1]:[...leaves(merge[node-1][0]),...leaves(merge[node-1][1])];
  const order=leaves(n-1);
  return {n,method,merge,height,order,cophenetic:coph};
}

/** Cut the tree into k groups; group numbers follow the order of first appearance among observations (as cutree). */
export function cutTree(tree,k){
  const n=tree.n;
  if(!Number.isInteger(k)||k<1||k>n)throw Error(`Jumlah kelompok harus bilangan bulat 1 sampai ${n}.`);
  const parent=Array.from({length:n},(_,i)=>i),find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
  const rep=new Array(n); // representative observation for each merge step
  for(let s=0;s<n-k;s++){
    const [a,b]=tree.merge[s],ra=a<0?-a-1:rep[a-1],rb=b<0?-b-1:rep[b-1];
    parent[find(ra)]=find(rb);rep[s]=find(rb);
  }
  const ids=new Map();
  return Array.from({length:n},(_,i)=>{const r=find(i);if(!ids.has(r))ids.set(r,ids.size+1);return ids.get(r);});
}

/** Pearson correlation between the original distances and the cophenetic distances. */
export function copheneticCorrelation(D,tree){
  const a=[],b=[];for(let i=0;i<tree.n;i++)for(let j=i+1;j<tree.n;j++){a.push(D[i][j]);b.push(tree.cophenetic[i][j]);}
  const ma=mean(a),mb=mean(b),sa=Math.sqrt(sum(a.map(v=>(v-ma)**2))),sb=Math.sqrt(sum(b.map(v=>(v-mb)**2)));
  return sa>0&&sb>0?sum(a.map((v,i)=>(v-ma)*(b[i]-mb)))/(sa*sb):null;
}

/** Cluster profile: size, members and the mean of every original variable per cluster. */
export function clusterProfile(labels,means,groups,names){
  const k=Math.max(...groups);
  return Array.from({length:k},(_,c)=>{
    const idx=groups.map((g,i)=>g===c+1?i:-1).filter(i=>i>=0);
    return {cluster:c+1,n:idx.length,members:idx.map(i=>labels[i]),means:names.map((_,j)=>mean(idx.map(i=>means[i][j])))};
  });
}

/** Full analysis for a matrix of treatment means: scale, cluster rows for the dendrogram and cut, plus heatmap orderings. */
export function analyzeClusters(labels,means,names,{linkage='ward.D2',k=2,heatmapLinkage='complete',clusterRows=true,clusterColumns=true}={}){
  const n=labels.length,p=names.length;
  if(n<3)throw Error('Gerombol memerlukan minimal 3 perlakuan atau genotipe.');
  if(p<2)throw Error('Pilih minimal dua variabel.');
  if(!Number.isInteger(k)||k<2||k>n-1)throw Error(`Jumlah kelompok (k) harus bilangan bulat 2 sampai ${n-1}.`);
  const {z}=standardizeColumns(means,names),D=euclideanDistances(z),tree=hclust(D,linkage),groups=cutTree(tree,k);
  const heatRows=clusterRows?hclust(D,heatmapLinkage):null;
  const columnsAsRows=names.map((_,j)=>z.map(r=>r[j])),heatCols=clusterColumns&&p>=2?hclust(euclideanDistances(columnsAsRows),heatmapLinkage):null;
  return {n,p,labels,names,z,distances:D,tree,groups,k,cophenetic:copheneticCorrelation(D,tree),profile:clusterProfile(labels,means,groups,names),
    heatmap:{rowTree:heatRows,colTree:heatCols,rowOrder:heatRows?heatRows.order:labels.map((_,i)=>i),colOrder:heatCols?heatCols.order:names.map((_,j)=>j),linkage:heatmapLinkage}};
}
