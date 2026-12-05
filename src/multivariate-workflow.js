import {readDataset,openTool} from './data-tools.js';
import {resultActions} from './result-export.js';
import {analyzeClusters,aggregateMeans,LINKAGES,MAX_ENTITIES} from './cluster-engine.js';
import {$,esc,fmt,blank,activeRows,isNumeric,options,variableField,syncVariables,selectedVariables,chartBox,parseNumber} from './workflow-common.js';

const PALETTE=['#00AFBB','#FC4E07','#b07d00','#4e5ba6','#2f9e44','#9c36b5','#c2255c','#495057'];
const clusterColor=g=>PALETTE[(g-1)%PALETTE.length];
const LINKAGE_LABEL={'ward.D2':'Ward (ward.D2)','complete':'Complete','average':'Average (UPGMA)','single':'Single'};
const short=(text,max=16)=>text.length>max?text.slice(0,max-1)+'…':text;
let svgCounter=0;

// Tree segments in (position, height) space; position is the index along the leaf order.
function treeSegments(tree,cutIndex=null,groups=null){
  const n=tree.n,pos=new Array(n-1),segments=[],leafPos=new Map(tree.order.map((o,i)=>[o,i]));
  const place=c=>c<0?leafPos.get(-c-1):pos[c-1],level=c=>c<0?0:tree.height[c-1];
  tree.merge.forEach(([a,b],s)=>{
    const pa=place(a),pb=place(b),h=tree.height[s];pos[s]=(pa+pb)/2;
    let color=null;
    const leaf=c=>c<0?-c-1:leaf(tree.merge[c-1][0]),single=c=>c<0&&groups.filter(g=>g===groups[-c-1]).length===1;
    if(cutIndex!==null&&s<cutIndex)color=clusterColor(groups[leaf(a)]);
    const colorOf=c=>color||(cutIndex!==null&&single(c)?clusterColor(groups[-c-1]):null);
    segments.push({p1:pa,h1:level(a),p2:pa,h2:h,color:colorOf(a)},{p1:pb,h1:level(b),p2:pb,h2:h,color:colorOf(b)},{p1:pa,h1:h,p2:pb,h2:h,color});
  });
  return segments;
}
function dendrogramSvg(result){
  const {tree,labels,groups,k}=result,n=tree.n,slot=Math.max(26,Math.min(48,640/n)),l=58,r=20,t=24,b=Math.min(130,40+Math.max(...labels.map(x=>Math.min(x.length,16)))*7),w=l+r+slot*n,h=300+b-40,plotH=h-t-b,maxH=Math.max(...tree.height)*1.04;
  const sy=v=>h-b-v/maxH*plotH,sx=p=>l+slot*(p+.5),cutIndex=n-k,cutH=cutIndex<=0?0:k===1?maxH:(tree.height[cutIndex-1]+tree.height[cutIndex])/2;
  const lines=treeSegments(tree,cutIndex,groups).map(s=>`<line x1="${sx(s.p1)}" y1="${sy(s.h1)}" x2="${sx(s.p2)}" y2="${sy(s.h2)}" stroke="${s.color||'#6b7785'}" stroke-width="${s.color?2:1.4}"/>`).join('');
  const ticks=Array.from({length:5},(_,i)=>maxH*i/4).map(v=>`<line x1="${l-4}" x2="${l}" y1="${sy(v)}" y2="${sy(v)}" stroke="#555"/><text x="${l-8}" y="${sy(v)+4}" text-anchor="end" font-size="11">${esc(fmt(v,2))}</text>`).join('');
  const leaves=tree.order.map((o,i)=>`<text transform="translate(${sx(i)+4} ${h-b+10}) rotate(-90)" text-anchor="end" font-size="12" fill="${clusterColor(groups[o])}" font-weight="600"><title>${esc(labels[o])}</title>${esc(short(labels[o]))}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="max-width:${w}px;height:auto" role="img" aria-label="Dendrogram ${n} objek dipotong menjadi ${k} kelompok"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" fill="#172536">${ticks}<path d="M${l},${t}V${h-b}" stroke="#555" fill="none"/>${lines}<line x1="${l}" x2="${w-r}" y1="${sy(cutH)}" y2="${sy(cutH)}" stroke="#b23b3b" stroke-dasharray="5 4"/><text x="${w-r}" y="${sy(cutH)-5}" text-anchor="end" font-size="11" fill="#b23b3b">potong: k = ${k}</text>${leaves}<text transform="translate(14 ${t+plotH/2}) rotate(-90)" text-anchor="middle" font-size="12">Jarak penggabungan, ${esc(LINKAGE_LABEL[tree.method])}</text></g></svg>`;
}
function heat(z,zmax){
  const t=Math.max(-1,Math.min(1,z/zmax)),lo=[44,123,182],mid=[255,255,255],hi=[215,25,28],from=t<0?mid:mid,to=t<0?lo:hi,u=Math.abs(t);
  const c=from.map((v,i)=>Math.round(v+(to[i]-v)*u));
  return {fill:`rgb(${c[0]},${c[1]},${c[2]})`,dark:(0.299*c[0]+0.587*c[1]+0.114*c[2])<140};
}
function heatmapSvg(result){
  const {labels,names,z,heatmap}=result,rows=heatmap.rowOrder,cols=heatmap.colOrder,nr=rows.length,nc=cols.length;
  const cw=Math.max(26,Math.min(64,560/nc)),ch=Math.max(16,Math.min(32,440/nr)),leftTree=heatmap.rowTree?72:0,topTree=heatmap.colTree?64:0;
  const rowLabelW=Math.min(140,8+Math.max(...labels.map(x=>Math.min(x.length,16)))*7.2),colLabelH=Math.min(130,10+Math.max(...names.map(x=>Math.min(x.length,16)))*6.8);
  const l=12+leftTree,t=14+topTree,gridW=cw*nc,gridH=ch*nr,legendW=70,w=l+gridW+rowLabelW+legendW,h=t+gridH+colLabelH+10;
  const zmax=Math.max(...z.flat().map(Math.abs))||1,id='hm'+(++svgCounter);
  const cells=rows.map((ri,i)=>cols.map((cj,j)=>{const v=z[ri][cj],c=heat(v,zmax);return `<rect x="${l+j*cw}" y="${t+i*ch}" width="${cw}" height="${ch}" fill="${c.fill}" stroke="#fff" stroke-width=".6"><title>${esc(labels[ri])} · ${esc(names[cj])}: z = ${esc(fmt(v,2))}</title></rect>${cw>=30&&ch>=15?`<text x="${l+j*cw+cw/2}" y="${t+i*ch+ch/2+3.5}" text-anchor="middle" font-size="9.5" fill="${c.dark?'#fff':'#172536'}">${esc(fmt(v,1))}</text>`:''}`;}).join('')).join('');
  let rowTree='',colTree='';
  if(heatmap.rowTree){
    const maxH=Math.max(...heatmap.rowTree.height)||1,sx=v=>l-6-v/maxH*(leftTree-10),sy=p=>t+ch*(p+.5);
    rowTree=treeSegments(heatmap.rowTree).map(s=>`<line x1="${sx(s.h1)}" y1="${sy(s.p1)}" x2="${sx(s.h2)}" y2="${sy(s.p2)}" stroke="#6b7785"/>`).join('');
  }
  if(heatmap.colTree){
    const maxH=Math.max(...heatmap.colTree.height)||1,sy=v=>t-6-v/maxH*(topTree-10),sx=p=>l+cw*(p+.5);
    colTree=treeSegments(heatmap.colTree).map(s=>`<line x1="${sx(s.p1)}" y1="${sy(s.h1)}" x2="${sx(s.p2)}" y2="${sy(s.h2)}" stroke="#6b7785"/>`).join('');
  }
  const rowLabels=rows.map((ri,i)=>`<text x="${l+gridW+8}" y="${t+i*ch+ch/2+4}" font-size="12"><title>${esc(labels[ri])}</title>${esc(short(labels[ri]))}</text>`).join('');
  const colLabels=cols.map((cj,j)=>`<text transform="translate(${l+j*cw+cw/2+4} ${t+gridH+8}) rotate(-90)" text-anchor="end" font-size="12"><title>${esc(names[cj])}</title>${esc(short(names[cj]))}</text>`).join('');
  const lx=l+gridW+rowLabelW+8,ly=t,lh=Math.min(180,gridH);
  const legend=`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(215,25,28)"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="rgb(44,123,182)"/></linearGradient></defs><rect x="${lx}" y="${ly}" width="14" height="${lh}" fill="url(#${id})" stroke="#999"/><text x="${lx+19}" y="${ly+10}" font-size="11">${esc(fmt(zmax,1))}</text><text x="${lx+19}" y="${ly+lh/2+4}" font-size="11">0</text><text x="${lx+19}" y="${ly+lh}" font-size="11">${esc(fmt(-zmax,1))}</text><text x="${lx}" y="${ly-4}" font-size="11">z</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="max-width:${w}px;height:auto" role="img" aria-label="Heatmap z-score ${nr} objek dan ${nc} variabel"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" fill="#172536">${rowTree}${colTree}${cells}${rowLabels}${colLabels}${legend}</g></svg>`;
}

function meansTable(agg,names){
  return `<h4>Rata-rata per perlakuan</h4><div class="table-scroll"><table class="result-table"><thead><tr><th>Perlakuan</th><th>n</th>${names.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${agg.labels.map((label,i)=>`<tr><td>${esc(label)}</td><td>${agg.counts[i]}</td>${agg.means[i].map(v=>`<td>${fmt(v,3)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function clusterTable(result){
  return `<h4>Anggota dan profil kelompok (k = ${result.k})</h4><div class="table-scroll"><table class="result-table"><thead><tr><th>Kelompok</th><th>n</th><th style="text-align:left">Anggota</th>${result.names.map(x=>`<th>Rataan ${esc(x)}</th>`).join('')}</tr></thead><tbody>${result.profile.map(c=>`<tr><td><span style="color:${clusterColor(c.cluster)};font-weight:700">${c.cluster}</span></td><td>${c.n}</td><td style="text-align:left">${c.members.map(esc).join(', ')}</td>${c.means.map(v=>`<td>${fmt(v,3)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function scheduleTable(result){
  const {tree,k,n}=result,from=Math.max(0,tree.height.length-10),rows=[];
  const describe=c=>c<0?result.labels[-c-1]:`gerombol langkah ${c}`;
  for(let s=tree.height.length-1;s>=from;s--)rows.push(`<tr><td>${s+1}</td><td>${fmt(tree.height[s],3)}</td><td style="text-align:left">${esc(describe(tree.merge[s][0]))} + ${esc(describe(tree.merge[s][1]))}</td><td style="text-align:left">${s>=n-k?'Di atas potongan':'Di bawah potongan'}</td></tr>`);
  return `<h4>Tabel penggabungan (10 langkah terakhir)</h4><div class="table-scroll"><table class="result-table"><thead><tr><th>Langkah</th><th>Jarak</th><th style="text-align:left">Digabung</th><th style="text-align:left">Posisi</th></tr></thead><tbody>${rows.join('')}</tbody></table></div><div class="analysis-note">Lonjakan jarak yang besar pada langkah terakhir menandakan gabungan kelompok yang berbeda jauh. Pilih k sebelum lonjakan itu sebagai titik awal, lalu periksa maknanya secara agronomis.</div>`;
}
function render(result,agg,dataName,vars,dropped){
  const notes=[`Variabel distandarisasi (z-score per kolom, SD dengan pembagi n − 1) sebelum menghitung jarak Euclid.`,`Korelasi kofenetik ${fmt(result.cophenetic,3)} mengukur seberapa baik dendrogram mempertahankan jarak asli; nilai mendekati 1 berarti lebih baik, di bawah sekitar 0,6 berarti pohon kurang mewakili data.`,`Jumlah kelompok ditentukan oleh pengguna dan hasilnya bergantung pada metode linkage; ini analisis eksploratori dan bukan uji hipotesis.`];
  if(result.heatmap.linkage!==result.tree.method)notes.push(`Dendrogram memakai ${LINKAGE_LABEL[result.tree.method]} sedangkan urutan baris dan kolom heatmap memakai ${LINKAGE_LABEL[result.heatmap.linkage]}.`);
  if(dropped)notes.push(`${dropped} sel kosong diabaikan saat menghitung rataan (na.rm).`);
  return `<section class="analysis-result" data-export-scope data-dataset-name="${esc(dataName)}" data-parameter="Heatmap dan cluster"><h3>Heatmap dan analisis gerombol</h3>${resultActions('heatmap-cluster')}<div class="analysis-lead">${result.n} perlakuan; ${result.p} variabel; metode dendrogram: ${esc(LINKAGE_LABEL[result.tree.method])}; k = ${result.k}; korelasi kofenetik = ${fmt(result.cophenetic,3)}</div>${meansTable(agg,vars)}${chartBox(heatmapSvg(result),'Heatmap nilai terstandarisasi (z-score per variabel). Merah di atas rataan variabel, biru di bawah rataan.')}${chartBox(dendrogramSvg(result),'Dendrogram gerombol hirarki. Warna cabang dan nama menunjukkan kelompok pada potongan k yang dipilih.')}${clusterTable(result)}${scheduleTable(result)}${notes.map(n=>`<div class="analysis-note">${esc(n)}</div>`).join('')}</section>`;
}

function openHeatCluster(){
  const data=readDataset();
  if(!data.headers.length)return openTool('Heatmap dan Cluster','<p>Dataset belum berisi data.</p>');
  const linkageOptions=selected=>LINKAGES.map(m=>`<option value="${m}"${m===selected?' selected':''}>${esc(LINKAGE_LABEL[m])}</option>`).join('');
  openTool('Heatmap & Cluster',`<p>Satu baris = satu pengamatan. Data diringkas menjadi rataan per perlakuan/genotipe (seperti <code>agh_rata_rata</code>), distandarisasi, lalu ditampilkan sebagai heatmap dan dikelompokkan secara hirarki (seperti <code>pheatmap</code> dan <code>hcut</code>). Diperlukan minimal 3 perlakuan dan 2 variabel.</p><div class="form-grid"><label>Kolom perlakuan / genotipe<select id="mvId">${options(data)}</select></label><label>Linkage dendrogram dan kelompok<select id="mvLinkage">${linkageOptions('ward.D2')}</select></label><label>Linkage urutan heatmap<select id="mvHeatLinkage">${linkageOptions('complete')}</select></label><label>Jumlah kelompok (k)<input id="mvK" type="number" min="2" step="1" value="2"></label><label class="ral-check"><input type="checkbox" id="mvRows" checked><span>Kelompokkan baris heatmap</span></label><label class="ral-check"><input type="checkbox" id="mvCols" checked><span>Kelompokkan kolom heatmap</span></label></div>${variableField(data,'mv','Variabel (karakter)','Semua kolom numerik dicentang otomatis. Hilangkan centang pada kolom yang bukan karakter, misalnya ulangan atau blok.')}<button id="mvRun" class="primary">Jalankan analisis</button><div id="mvError" role="alert"></div><div id="mvResult" data-all-results></div>`,'parallel-analysis');
  const idGuess=data.headers.findIndex((h,i)=>!isNumeric(data,i)&&/(genotip|varietas|perlakuan|galur|klon|aksesi|nama|id)/i.test(String(h)));
  const fallback=data.headers.findIndex((_,i)=>!isNumeric(data,i));
  const chosen=idGuess>=0?idGuess:fallback;
  if(chosen>=0)$('#mvId').value=String(chosen);
  syncVariables('mv',['mvId'],true);
  document.querySelectorAll('[data-mv-param]').forEach(input=>{if(/^(ulangan|replikasi|rep|blok|block|kelompok|no|nomor|id)$/i.test(String(data.headers[Number(input.value)]).trim()))input.checked=false;});
  $('#mvId').addEventListener('change',()=>syncVariables('mv',['mvId']));
  $('#mvRun').onclick=()=>{
    const result=$('#mvResult'),error=$('#mvError');result.innerHTML='';error.textContent='';
    try{
      const idIndex=$('#mvId').value===''?null:Number($('#mvId').value);if(idIndex===null)throw Error('Pilih kolom perlakuan / genotipe.');
      const columns=selectedVariables('mv').filter(i=>i!==idIndex);if(columns.length<2)throw Error('Pilih minimal dua variabel numerik.');
      const k=Number($('#mvK').value);if(!Number.isInteger(k)||k<2)throw Error('Jumlah kelompok (k) harus bilangan bulat minimal 2.');
      const rows=activeRows(data);let dropped=0;
      const matrix=rows.map((row,i)=>columns.map(j=>{if(blank(row[j])){dropped++;return null;}const v=parseNumber(row[j]);if(!Number.isFinite(v))throw Error(`${data.headers[j]}: nilai bukan angka pada baris ${i+1}.`);return v;}));
      const names=columns.map(j=>data.headers[j]);
      const agg=aggregateMeans(rows.map(r=>r[idIndex]),matrix,names);
      if(agg.labels.length>MAX_ENTITIES)throw Error(`Jumlah perlakuan (${agg.labels.length}) melebihi batas ${MAX_ENTITIES}.`);
      const analysis=analyzeClusters(agg.labels,agg.means,names,{linkage:$('#mvLinkage').value,k,heatmapLinkage:$('#mvHeatLinkage').value,clusterRows:$('#mvRows').checked,clusterColumns:$('#mvCols').checked});
      result.innerHTML=render(analysis,agg,data.name,names,dropped);
    }catch(e){error.innerHTML=`<div class="error-box">${esc(e.message)}</div>`;}
  };
}

export function openMultivariate(type){
  if(type==='heatcluster')return openHeatCluster();
  throw Error('Analisis tidak dikenal.');
}
