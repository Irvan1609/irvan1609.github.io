import {readDataset,openTool} from './data-tools.js';
import {parseNumber,formatNumber} from './number-format.js';
import {tTest,varianceTest,boxSummary} from './t-test-engine.js';
import {fitLinear,stepwiseRegression} from './multiple-regression-engine.js';
import {resultActions} from './result-export.js';

const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,d=3)=>Number.isFinite(x)?formatNumber(x,d):(x===Infinity?'+∞':x===-Infinity?'−∞':'—');
const fmtP=p=>!Number.isFinite(p)?'—':p<0.0001?`< ${formatNumber(0.0001,4)}`:formatNumber(p,4);
const pText=p=>Number.isFinite(p)&&p<0.0001?`p ${fmtP(p)}`:`p = ${fmtP(p)}`;

function activeRows(data){return data.rows.filter(r=>r.some(v=>String(v??'').trim()!==''));}
function blank(v){return String(v??'').trim()==='';}
function isNumeric(data,i){const rows=activeRows(data).filter(r=>!blank(r[i]));return rows.length>0&&rows.every(r=>Number.isFinite(parseNumber(r[i])));}
function options(data,filter=()=>true){return '<option value="">Pilih kolom</option>'+data.headers.map((h,i)=>filter(i)?`<option value="${i}">${esc(h)}</option>`:'').join('');}
function skippedNote(data){
  const skipped=data.headers.filter((_,i)=>!isNumeric(data,i));
  return skipped.length?`<p class="form-help" data-skipped-columns>Kolom tidak ditawarkan karena tidak seluruhnya numerik: ${skipped.map(esc).join(', ')}. Satu sel berisi teks sudah cukup untuk mengeluarkan kolom, jadi periksa selnya bila kolom itu seharusnya angka.</p>`:'';
}
function parameterField(data,prefix){return `<fieldset><legend>Parameter terpilih</legend><p class="form-help">Semua kolom numerik dicentang otomatis. Hilangkan centang pada parameter yang tidak ingin dianalisis.</p><div class="ral-list">${data.headers.map((h,i)=>isNumeric(data,i)?`<label class="ral-check"><input type="checkbox" data-${prefix}-param value="${i}" checked><span>${esc(h)}</span></label>`:'').join('')}</div>${skippedNote(data)}</fieldset>`;}
function syncParameters(prefix,roleIds,initial=false){
  const roles=new Set(roleIds.map(id=>$('#'+id)?.value).filter(v=>v!==''&&v!==undefined).map(Number));
  document.querySelectorAll(`[data-${prefix}-param]`).forEach(input=>{
    const used=roles.has(Number(input.value));
    if(used){if(input.checked)input.dataset.roleExcluded='1';input.checked=false;input.disabled=true;}
    else{input.disabled=false;if(initial||input.dataset.roleExcluded==='1'){input.checked=true;delete input.dataset.roleExcluded;}}
  });
}
const selectedParameters=prefix=>[...document.querySelectorAll(`[data-${prefix}-param]:checked`)].map(input=>Number(input.value));
function chartBox(svg,caption){return `<div class="scientific-chart">${svg}<button data-chart-download>Unduh grafik SVG</button><div class="figure-caption">${esc(caption)}</div></div>`;}

function boxplotSvg(groups,yName){
  const summaries=groups.map(g=>({name:g.name,box:boxSummary(g.values),values:g.values}));
  const all=groups.flatMap(g=>g.values),lo=Math.min(...all),hi=Math.max(...all),pad=(hi-lo||Math.abs(hi)||1)*.08;
  const ymin=lo-pad,ymax=hi+pad,w=520,h=330,l=64,r=20,t=28,b=56,plotW=w-l-r,slot=plotW/groups.length,boxW=Math.min(80,slot*.5);
  const sy=v=>h-b-(v-ymin)/(ymax-ymin)*(h-t-b);
  const ticks=Array.from({length:6},(_,i)=>ymin+(ymax-ymin)*i/5).map(v=>`<line x1="${l}" x2="${w-r}" y1="${sy(v)}" y2="${sy(v)}" stroke="#e3e8ee"/><text x="${l-8}" y="${sy(v)+4}" text-anchor="end" font-size="11">${esc(fmt(v,2))}</text>`).join('');
  const fills=['#cfe3f7','#f7dccf'];
  const body=summaries.map((s,i)=>{
    const cx=l+slot*(i+.5),b0=s.box,x0=cx-boxW/2;
    const outliers=b0.outliers.map(v=>`<circle cx="${cx}" cy="${sy(v)}" r="3.5" fill="none" stroke="#172536"/>`).join('');
    return `<g><line x1="${cx}" x2="${cx}" y1="${sy(b0.whiskerHigh)}" y2="${sy(b0.q3)}" stroke="#172536"/><line x1="${cx}" x2="${cx}" y1="${sy(b0.q1)}" y2="${sy(b0.whiskerLow)}" stroke="#172536"/><line x1="${cx-boxW/4}" x2="${cx+boxW/4}" y1="${sy(b0.whiskerHigh)}" y2="${sy(b0.whiskerHigh)}" stroke="#172536"/><line x1="${cx-boxW/4}" x2="${cx+boxW/4}" y1="${sy(b0.whiskerLow)}" y2="${sy(b0.whiskerLow)}" stroke="#172536"/><rect x="${x0}" y="${sy(b0.q3)}" width="${boxW}" height="${Math.max(1,sy(b0.q1)-sy(b0.q3))}" fill="${fills[i%2]}" stroke="#172536"/><line x1="${x0}" x2="${x0+boxW}" y1="${sy(b0.median)}" y2="${sy(b0.median)}" stroke="#172536" stroke-width="2.5"/><path d="M${cx},${sy(b0.mean)-5}L${cx+5},${sy(b0.mean)}L${cx},${sy(b0.mean)+5}L${cx-5},${sy(b0.mean)}Z" fill="#b23b3b"/>${outliers}<text x="${cx}" y="${h-b+22}" text-anchor="middle" font-size="13">${esc(s.name)}</text></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="max-width:${w}px;height:auto" role="img" aria-label="Boxplot ${esc(yName)} untuk ${esc(groups.map(g=>g.name).join(' dan '))}"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" fill="#172536">${ticks}<path d="M${l},${t}V${h-b}H${w-r}" stroke="#555" fill="none"/>${body}<text transform="translate(16 ${h/2}) rotate(-90)" text-anchor="middle" font-size="13">${esc(yName)}</text></g></svg>`;
}

function describeTable(groups,names){
  return `<div class="table-scroll"><table class="result-table"><thead><tr><th>Perlakuan</th><th>n</th><th>Rataan</th><th>SD</th><th>SE</th><th>Min</th><th>Median</th><th>Maks</th></tr></thead><tbody>${groups.map((g,i)=>`<tr><td>${esc(names[i])}</td><td>${g.n}</td><td>${fmt(g.mean)}</td><td>${fmt(g.sd)}</td><td>${fmt(g.se)}</td><td>${fmt(g.min)}</td><td>${fmt(g.median)}</td><td>${fmt(g.max)}</td></tr>`).join('')}</tbody></table></div>`;
}
function varianceTable(v,alpha){
  if(!v)return '<p class="form-help">Uji F ragam tidak dapat dihitung karena ragam salah satu kelompok nol.</p>';
  return `<h4>Uji kehomogenan ragam (uji F)</h4><div class="table-scroll"><table class="result-table"><thead><tr><th>F (ragam 1 / ragam 2)</th><th>db 1</th><th>db 2</th><th>Nilai-p</th><th>Selang 95% rasio ragam</th><th>Ket.</th></tr></thead><tbody><tr><td>${fmt(v.f)}</td><td>${v.df1}</td><td>${v.df2}</td><td>${fmtP(v.p)}</td><td>${fmt(v.ciLow)} – ${fmt(v.ciHigh)}</td><td>${v.p<alpha?'Ragam berbeda':'Ragam homogen'}</td></tr></tbody></table></div><div class="analysis-note">H0: ragam kedua perlakuan sama. Uji F sensitif terhadap data yang tidak normal.</div>`;
}
const ALT_TEXT={'two.sided':'tidak sama','greater':'lebih besar','less':'lebih kecil'};
function decision(r,names,alpha){
  const sig=r.p<alpha,pct=fmt(alpha,2);
  if(r.alternative==='two.sided')return sig?`Pada α = ${pct}, rataan ${esc(names[0])} dan ${esc(names[1])} berbeda nyata (${pText(r.p)}).`:`Pada α = ${pct}, rataan ${esc(names[0])} dan ${esc(names[1])} tidak berbeda nyata (${pText(r.p)}).`;
  const word=ALT_TEXT[r.alternative];
  return sig?`Pada α = ${pct}, rataan ${esc(names[0])} nyata ${word} daripada ${esc(names[1])} (${pText(r.p)}).`:`Pada α = ${pct}, tidak cukup bukti bahwa rataan ${esc(names[0])} ${word} daripada ${esc(names[1])} (${pText(r.p)}).`;
}
function renderTTest(r,names,alpha,title,dataName,groupsRaw,notes){
  const ciText=`${fmt(r.ciLow)} – ${fmt(r.ciHigh)}`,altLabel={'two.sided':'H1: selisih ≠ 0','greater':`H1: ${names[0]} > ${names[1]}`,'less':`H1: ${names[0]} < ${names[1]}`}[r.alternative];
  return `<section class="analysis-result" data-export-scope data-dataset-name="${esc(dataName)}" data-parameter="${esc(title)}"><h3>Uji t dua perlakuan — ${esc(title)}</h3>${resultActions(`uji-t-${title}`)}<div class="analysis-lead">${esc(r.method)}; ${esc(altLabel)}; selisih rataan = ${esc(names[0])} − ${esc(names[1])}</div>${describeTable(r.groups,names)}${r.paired?'':varianceTable(r.varianceTest,alpha)}<h4>${esc(r.method)}</h4><div class="table-scroll"><table class="result-table"><thead><tr><th>Selisih rataan</th><th>SE</th><th>t hitung</th><th>db</th><th>Nilai-p</th><th>Selang ${fmt(r.confLevel*100,0)}% selisih</th><th>${esc(r.effectLabel)}</th></tr></thead><tbody><tr><td>${fmt(r.diff)}</td><td>${fmt(r.se)}</td><td>${fmt(r.t)}</td><td>${fmt(r.df,r.equalVar===false?2:0)}</td><td>${fmtP(r.p)}</td><td>${ciText}</td><td>${fmt(r.effectSize,2)}</td></tr></tbody></table></div><div class="analysis-lead">${decision(r,names,alpha)}</div>${notes.map(n=>`<div class="analysis-note">${esc(n)}</div>`).join('')}${chartBox(boxplotSvg(groupsRaw,title),'Boxplot: garis tebal = median, belah ketupat merah = rataan, lingkaran = pencilan (di luar 1,5 × rentang antarkuartil).')}</section>`;
}

function collectColumn(data,index,label){
  const values=[];
  activeRows(data).forEach((row,i)=>{if(blank(row[index]))return;const v=parseNumber(row[index]);if(!Number.isFinite(v))throw Error(`${label}: nilai bukan angka pada baris ${i+1}.`);values.push(v);});
  return values;
}
function collectPairs(data,i,j){
  const x=[],y=[];let dropped=0;
  activeRows(data).forEach((row,k)=>{
    const bx=blank(row[i]),by=blank(row[j]);
    if(bx&&by)return;if(bx||by){dropped++;return;}
    const vx=parseNumber(row[i]),vy=parseNumber(row[j]);
    if(!Number.isFinite(vx)||!Number.isFinite(vy))throw Error(`Nilai bukan angka pada baris ${k+1}.`);
    x.push(vx);y.push(vy);
  });
  return {x,y,dropped};
}
function resolveEqualVar(mode,x,y,alpha,paired){
  if(paired)return {equalVar:true,note:null};
  if(mode==='equal')return {equalVar:true,note:null};
  if(mode==='welch')return {equalVar:false,note:null};
  let p=null;try{p=varianceTest(x,y).p;}catch{p=null;}
  if(p!==null&&p<alpha)return {equalVar:false,note:`Mode otomatis: uji F ragam nyata (p = ${formatNumber(p,4)}), sehingga digunakan uji t Welch.`};
  return {equalVar:true,note:'Mode otomatis: ragam homogen, sehingga digunakan uji t dengan ragam gabungan.'};
}

function openTTest(){
  const data=readDataset();
  if(!data.headers.length)return openTool('Uji t dua perlakuan','<p>Dataset belum berisi data.</p>');
  openTool('Uji t (2 Perlakuan)',`<p>Membandingkan rataan dua perlakuan. Pilih format <b>dua kolom</b> bila setiap perlakuan punya kolom sendiri (boleh berpasangan), atau <b>satu kolom respons + kolom kelompok</b> bila perlakuan ditandai pada satu kolom.</p><div class="form-grid"><label>Format data<select id="ttFormat"><option value="wide">Dua kolom numerik</option><option value="long">Respons + kolom kelompok</option></select></label><label data-tt-wide>Perlakuan 1<select id="ttX">${options(data)}</select></label><label data-tt-wide>Perlakuan 2<select id="ttY">${options(data)}</select></label><label data-tt-wide class="ral-check"><input type="checkbox" id="ttPaired"><span>Berpasangan (subjek yang sama)</span></label><label data-tt-long hidden>Kelompok (2 taraf)<select id="ttGroup">${options(data)}</select></label><label>Ragam<select id="ttVar"><option value="equal">Sama (ragam gabungan)</option><option value="welch">Berbeda (Welch)</option><option value="auto">Otomatis dari uji F ragam</option></select></label><label>Hipotesis alternatif<select id="ttAlt"><option value="two.sided">Dua sisi (berbeda)</option><option value="greater">Perlakuan 1 lebih besar</option><option value="less">Perlakuan 1 lebih kecil</option></select></label><label>Taraf nyata<select id="ttAlpha"><option value="0.05">0.05 (5%)</option><option value="0.01">0.01 (1%)</option></select></label></div><div data-tt-long hidden>${parameterField(data,'tt')}</div><button id="ttRun" class="primary">Jalankan analisis</button><div id="ttError" role="alert"></div><div id="ttResult" data-all-results></div>`,'parallel-analysis');
  const numeric=data.headers.map((_,i)=>i).filter(i=>isNumeric(data,i));
  if(numeric.length>=2){$('#ttX').value=String(numeric[0]);$('#ttY').value=String(numeric[1]);}
  const categorical=data.headers.map((_,i)=>i).find(i=>!isNumeric(data,i));
  if(categorical!==undefined)$('#ttGroup').value=String(categorical);
  const applyFormat=()=>{const long=$('#ttFormat').value==='long';document.querySelectorAll('[data-tt-wide]').forEach(el=>el.hidden=long);document.querySelectorAll('[data-tt-long]').forEach(el=>el.hidden=!long);if(long)syncParameters('tt',['ttGroup'],true);};
  $('#ttFormat').addEventListener('change',applyFormat);$('#ttGroup').addEventListener('change',()=>syncParameters('tt',['ttGroup']));
  $('#ttPaired').addEventListener('change',()=>{$('#ttVar').disabled=$('#ttPaired').checked;});
  applyFormat();
  $('#ttRun').onclick=()=>{
    const result=$('#ttResult'),error=$('#ttError');result.innerHTML='';error.textContent='';
    try{
      const alpha=Number($('#ttAlpha').value),alternative=$('#ttAlt').value,mode=$('#ttVar').value,long=$('#ttFormat').value==='long',reports=[];
      const run=(x,y,names,title,paired,extraNotes)=>{
        const choice=resolveEqualVar(mode,x,y,alpha,paired),notes=[...extraNotes];
        if(choice.note)notes.push(choice.note);
        if(paired)notes.push('Uji berpasangan dihitung dari selisih tiap pasangan; ragam antar perlakuan tidak diuji.');
        const out=tTest(x,y,{paired,alternative,equalVar:choice.equalVar,confLevel:1-alpha});
        reports.push(renderTTest(out,names,alpha,title,data.name,[{name:names[0],values:x},{name:names[1],values:y}],notes));
      };
      if(!long){
        const i=$('#ttX').value===''?null:Number($('#ttX').value),j=$('#ttY').value===''?null:Number($('#ttY').value);
        if(i===null||j===null||i===j)throw Error('Pilih dua kolom perlakuan yang berbeda.');
        const paired=$('#ttPaired').checked,names=[data.headers[i],data.headers[j]],title=`${names[0]} vs ${names[1]}`;
        if(paired){const pairs=collectPairs(data,i,j);run(pairs.x,pairs.y,names,title,true,pairs.dropped?[`${pairs.dropped} baris dengan sel kosong pada salah satu perlakuan tidak diikutkan.`]:[]);}
        else run(collectColumn(data,i,names[0]),collectColumn(data,j,names[1]),names,title,false,[]);
      }else{
        const g=$('#ttGroup').value===''?null:Number($('#ttGroup').value);if(g===null)throw Error('Pilih kolom kelompok.');
        const parameters=selectedParameters('tt');if(!parameters.length)throw Error('Pilih minimal satu parameter numerik.');
        const rows=activeRows(data),levels=[...new Set(rows.map(r=>String(r[g]??'').trim()))];
        if(levels.some(l=>l===''))throw Error('Kolom kelompok memiliki sel kosong.');
        if(levels.length!==2)throw Error(`Kolom kelompok harus tepat 2 taraf; ditemukan ${levels.length}. Untuk lebih dari 2 perlakuan gunakan RAL atau RAK.`);
        for(const parameter of parameters){
          if(parameter===g)throw Error(`${data.headers[parameter]} sedang digunakan sebagai kolom kelompok.`);
          const groups=levels.map(level=>{const values=[];rows.forEach((row,k)=>{if(String(row[g]).trim()!==level||blank(row[parameter]))return;const v=parseNumber(row[parameter]);if(!Number.isFinite(v))throw Error(`${data.headers[parameter]}: nilai bukan angka pada baris ${k+1}.`);values.push(v);});return values;});
          run(groups[0],groups[1],levels,data.headers[parameter],false,[]);
        }
      }
      result.innerHTML=reports.join('');
    }catch(e){error.innerHTML=`<div class="error-box">${esc(e.message)}</div>`;}
  };
}


// ---------------------------------------------------------------- Regresi berganda & stepwise
function pMark(p){return !Number.isFinite(p)?'':p<0.01?'**':p<0.05?'*':'tn';}
function coefTable(fit){
  const multi=fit.k>=2;
  return `<div class="table-scroll"><table class="result-table"><thead><tr><th>Peubah</th><th>B</th><th>SE</th><th>β baku</th><th>t</th><th>Nilai-p</th><th>Ket.</th>${multi?'<th>VIF</th>':''}</tr></thead><tbody>${fit.coefficients.map(c=>`<tr><td>${esc(c.name)}</td><td>${fmt(c.b,4)}</td><td>${fmt(c.se,4)}</td><td>${fmt(c.standardized,3)}</td><td>${fmt(c.t)}</td><td>${fmtP(c.p)}</td><td>${pMark(c.p)}</td>${multi?`<td>${c.vif===null?'—':c.vif===Infinity?'∞':fmt(c.vif,2)}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
}
function modelSummary(fit,title){
  return `<h4>${esc(title)}</h4><div class="table-scroll"><table class="result-table"><thead><tr><th>n</th><th>Prediktor</th><th>R²</th><th>R² terkoreksi</th><th>F hitung</th><th>db</th><th>Nilai-p (F)</th><th>Galat baku</th></tr></thead><tbody><tr><td>${fit.n}</td><td>${fit.k}</td><td>${fmt(fit.r2,4)}</td><td>${fmt(fit.adjustedR2,4)}</td><td>${fmt(fit.F)}</td><td>${fit.k}; ${fit.df}</td><td>${fmtP(fit.pF)}</td><td>${fmt(fit.sigma,4)}</td></tr></tbody></table></div>`;
}
function equationLine(fit,yName){
  const terms=fit.coefficients.slice(1).map(c=>`${c.b<0?'−':'+'} ${fmt(Math.abs(c.b),4)}·${esc(c.name)}`).join(' ');
  return `<div class="analysis-lead">ŷ (${esc(yName)}) = ${fmt(fit.coefficients[0].b,4)} ${terms}</div>`;
}
function fitNotes(fit){
  const notes=[];
  if(fit.perfectFit)notes.push('Model hampir sempurna (JK sisa ≈ 0): uji t dan uji F tidak bermakna.');
  const high=fit.coefficients.filter(c=>c.vif!==null&&c.vif>10).map(c=>c.name);
  if(high.length)notes.push(`VIF > 10 pada ${high.join(', ')}: indikasi multikolinearitas, koefisien tidak stabil dan sulit ditafsirkan satu per satu.`);
  if(fit.n<10*fit.k)notes.push(`Jumlah pengamatan (${fit.n}) kurang dari 10 kali jumlah prediktor (${fit.k}); model rawan overfitting.`);
  return notes;
}
function scatterSvg(x,y,fit,xName,yName){
  const w=520,h=330,l=64,r=20,t=24,b=52,xmin=Math.min(...x),xmax=Math.max(...x),ypts=[...y,fit.coefficients[0].b+fit.coefficients[1].b*xmin,fit.coefficients[0].b+fit.coefficients[1].b*xmax],ymin0=Math.min(...ypts),ymax0=Math.max(...ypts),pad=(ymax0-ymin0||1)*.08,ymin=ymin0-pad,ymax=ymax0+pad;
  const sx=v=>l+(v-xmin)/(xmax-xmin||1)*(w-l-r),sy=v=>h-b-(v-ymin)/(ymax-ymin)*(h-t-b),line=v=>fit.coefficients[0].b+fit.coefficients[1].b*v;
  const ticksY=Array.from({length:6},(_,i)=>ymin+(ymax-ymin)*i/5).map(v=>`<line x1="${l}" x2="${w-r}" y1="${sy(v)}" y2="${sy(v)}" stroke="#e3e8ee"/><text x="${l-8}" y="${sy(v)+4}" text-anchor="end" font-size="11">${esc(fmt(v,2))}</text>`).join('');
  const ticksX=Array.from({length:6},(_,i)=>xmin+(xmax-xmin)*i/5).map(v=>`<text x="${sx(v)}" y="${h-b+16}" text-anchor="middle" font-size="11">${esc(fmt(v,2))}</text>`).join('');
  const points=x.map((v,i)=>`<circle cx="${sx(v)}" cy="${sy(y[i])}" r="3.8" fill="none" stroke="#235b9f" stroke-width="1.5"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="max-width:${w}px;height:auto" role="img" aria-label="Diagram pencar ${esc(yName)} terhadap ${esc(xName)} dengan garis regresi"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" fill="#172536">${ticksY}${ticksX}<path d="M${l},${t}V${h-b}H${w-r}" stroke="#555" fill="none"/>${points}<line x1="${sx(xmin)}" y1="${sy(line(xmin))}" x2="${sx(xmax)}" y2="${sy(line(xmax))}" stroke="#b23b3b" stroke-width="2.5"/><text x="${(l+w-r)/2}" y="${h-10}" text-anchor="middle" font-size="13">${esc(xName)}</text><text transform="translate(16 ${h/2}) rotate(-90)" text-anchor="middle" font-size="13">${esc(yName)}</text></g></svg>`;
}
function stepTable(result){
  return `<h4>Langkah seleksi stepwise (dua arah)</h4><div class="table-scroll"><table class="result-table"><thead><tr><th>Langkah</th><th>db</th><th>JK perubahan</th><th>db sisa</th><th>JK sisa</th><th>AIC</th></tr></thead><tbody>${result.steps.map(s=>`<tr><td>${esc(s.label)}</td><td>${s.df===null?'—':fmt(s.df,0)}</td><td>${fmt(s.deviance,3)}</td><td>${fmt(s.residDf,0)}</td><td>${fmt(s.residDev,3)}</td><td>${fmt(s.aic,3)}</td></tr>`).join('')}</tbody></table></div>`;
}
function renderRegression(info){
  const {yName,dataName,mode,fit,step,xValues,yValues,dropped}=info;
  const notes=[];
  if(dropped)notes.push(`${dropped} baris dengan sel kosong pada respon atau prediktor tidak diikutkan.`);
  let body='';
  if(mode==='multiple'){
    body+=modelSummary(fit,fit.k===1?'Regresi linier sederhana':'Regresi linier berganda')+coefTable(fit)+equationLine(fit,yName);
    notes.push(...fitNotes(fit));
    if(fit.k===1)body+=chartBox(scatterSvg(xValues,yValues,fit,fit.terms[0],yName),'Titik pengamatan dan garis regresi kuadrat terkecil.');
  }else{
    body+=stepTable(step);
    if(step.final){
      body+=modelSummary(step.final,`Model akhir (${step.finalTerms.join(', ')})`)+coefTable(step.final)+equationLine(step.final,yName);
      notes.push(...fitNotes(step.final));
    }else notes.push('Tidak ada prediktor yang dipertahankan: model tanpa prediktor memiliki AIC terendah.');
    if(step.full)body+=`<p class="form-help">Pembanding, model penuh dengan seluruh ${step.full.k} prediktor: R² = ${fmt(step.full.r2,4)}, R² terkoreksi = ${fmt(step.full.adjustedR2,4)}.</p>`;
    notes.push('Seleksi memakai AIC = n·ln(JKS/n) + 2·(jumlah parameter), menambah atau membuang satu prediktor per langkah seperti fungsi step() di R. Hasil dapat berbeda menurut titik awal (model penuh atau kosong).');
    notes.push('Nilai-p dan selang pada model akhir cenderung terlalu optimis karena prediktor dipilih dari data yang sama. Anggap hasil stepwise sebagai eksplorasi dan validasi pada data lain bila memungkinkan.');
  }
  return `<section class="analysis-result" data-export-scope data-dataset-name="${esc(dataName)}" data-parameter="${esc(yName)}"><h3>${mode==='multiple'?'Regresi':'Regresi stepwise'} — ${esc(yName)}</h3>${resultActions(`regresi-${yName}`)}${body}<div class="analysis-note">** nyata pada 1%, * nyata pada 5%, tn tidak nyata.</div>${notes.map(n=>`<div class="analysis-note">${esc(n)}</div>`).join('')}</section>`;
}
function predictorField(data){
  return `<fieldset><legend>Prediktor (peubah bebas)</legend><p class="form-help">Semua kolom numerik dicentang otomatis. Hilangkan centang pada kolom yang bukan prediktor, misalnya nomor urut atau ID.</p><div class="ral-list">${data.headers.map((h,i)=>isNumeric(data,i)?`<label class="ral-check"><input type="checkbox" data-sw-param value="${i}" checked><span>${esc(h)}</span></label>`:'').join('')}</div>${skippedNote(data)}</fieldset>`;
}
function openStepwise(){
  const data=readDataset();
  if(!data.headers.length)return openTool('Regresi berganda','<p>Dataset belum berisi data.</p>');
  openTool('Regresi Berganda & Stepwise',`<p>Satu baris = satu pengamatan. Pilih satu respon (Y) dan beberapa prediktor numerik. Metode stepwise memilih prediktor dengan AIC dari model penuh (seperti <code>agh_regresi</code>) atau dari model kosong.</p><div class="form-grid"><label>Respon (Y)<select id="swY">${options(data,i=>isNumeric(data,i))}</select></label><label>Metode<select id="swMode"><option value="multiple">Regresi berganda (semua prediktor)</option><option value="full">Stepwise dua arah, mulai dari model penuh</option><option value="null">Stepwise dua arah, mulai dari model kosong</option></select></label></div>${predictorField(data)}<button id="swRun" class="primary">Jalankan analisis</button><div id="swError" role="alert"></div><div id="swResult" data-all-results></div>`,'parallel-analysis');
  const numeric=data.headers.map((_,i)=>i).filter(i=>isNumeric(data,i));
  const y=numeric.find(i=>/(hasil|produksi|yield|respon|bobot)/i.test(data.headers[i]))??numeric[numeric.length-1];
  if(y!==undefined)$('#swY').value=String(y);
  syncParameters('sw',['swY'],true);
  $('#swY').addEventListener('change',()=>syncParameters('sw',['swY']));
  $('#swRun').onclick=()=>{
    const result=$('#swResult'),error=$('#swError');result.innerHTML='';error.textContent='';
    try{
      const yi=$('#swY').value===''?null:Number($('#swY').value);if(yi===null)throw Error('Pilih kolom respon (Y).');
      const columns=selectedParameters('sw').filter(i=>i!==yi);if(!columns.length)throw Error('Pilih minimal satu prediktor.');
      const mode=$('#swMode').value,rows=activeRows(data),used=[yi,...columns],keep=[];let dropped=0;
      rows.forEach((row,k)=>{
        if(used.some(i=>blank(row[i]))){dropped++;return;}
        const values=used.map(i=>{const v=parseNumber(row[i]);if(!Number.isFinite(v))throw Error(`${data.headers[i]}: nilai bukan angka pada baris ${k+1}.`);return v;});
        keep.push(values);
      });
      const y=keep.map(r=>r[0]),predictors=columns.map((i,j)=>({name:data.headers[i],values:keep.map(r=>r[j+1])}));
      const info={yName:data.headers[yi],dataName:data.name,dropped,mode:mode==='multiple'?'multiple':'stepwise',xValues:predictors[0].values,yValues:y};
      if(mode==='multiple')info.fit=fitLinear(y,predictors);else info.step=stepwiseRegression(y,predictors,{start:mode});
      result.innerHTML=renderRegression(info);
    }catch(e){error.innerHTML=`<div class="error-box">${esc(e.message)}</div>`;}
  };
}

export function openBasicStats(type){
  if(type==='ttest')return openTTest();
  if(type==='stepwise')return openStepwise();
  throw Error('Analisis tidak dikenal.');
}
