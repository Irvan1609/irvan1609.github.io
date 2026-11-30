import {readDataset,openTool} from './data-tools.js';
import {parseNumber,formatNumber} from './number-format.js';
import {tTest,varianceTest,boxSummary} from './t-test-engine.js';
import {resultActions} from './result-export.js';

const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,d=3)=>Number.isFinite(x)?formatNumber(x,d):(x===Infinity?'+∞':x===-Infinity?'−∞':'—');
const fmtP=p=>!Number.isFinite(p)?'—':p<0.0001?`< ${formatNumber(0.0001,4)}`:formatNumber(p,4);

function activeRows(data){return data.rows.filter(r=>r.some(v=>String(v??'').trim()!==''));}
function blank(v){return String(v??'').trim()==='';}
function isNumeric(data,i){const rows=activeRows(data).filter(r=>!blank(r[i]));return rows.length>0&&rows.every(r=>Number.isFinite(parseNumber(r[i])));}
function options(data,filter=()=>true){return '<option value="">Pilih kolom</option>'+data.headers.map((h,i)=>filter(i)?`<option value="${i}">${esc(h)}</option>`:'').join('');}
function parameterField(data,prefix){return `<fieldset><legend>Parameter terpilih</legend><p class="form-help">Semua kolom numerik dicentang otomatis. Hilangkan centang pada parameter yang tidak ingin dianalisis.</p><div class="ral-list">${data.headers.map((h,i)=>isNumeric(data,i)?`<label class="ral-check"><input type="checkbox" data-${prefix}-param value="${i}" checked><span>${esc(h)}</span></label>`:'').join('')}</div></fieldset>`;}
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
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Boxplot ${esc(yName)} untuk ${esc(groups.map(g=>g.name).join(' dan '))}"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" fill="#172536">${ticks}<path d="M${l},${t}V${h-b}H${w-r}" stroke="#555" fill="none"/>${body}<text transform="translate(16 ${h/2}) rotate(-90)" text-anchor="middle" font-size="13">${esc(yName)}</text></g></svg>`;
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
  if(r.alternative==='two.sided')return sig?`Pada α = ${pct}, rataan ${esc(names[0])} dan ${esc(names[1])} berbeda nyata (p = ${fmtP(r.p)}).`:`Pada α = ${pct}, rataan ${esc(names[0])} dan ${esc(names[1])} tidak berbeda nyata (p = ${fmtP(r.p)}).`;
  const word=ALT_TEXT[r.alternative];
  return sig?`Pada α = ${pct}, rataan ${esc(names[0])} nyata ${word} daripada ${esc(names[1])} (p = ${fmtP(r.p)}).`:`Pada α = ${pct}, tidak cukup bukti bahwa rataan ${esc(names[0])} ${word} daripada ${esc(names[1])} (p = ${fmtP(r.p)}).`;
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

export function openBasicStats(type){
  if(type==='ttest')return openTTest();
  throw Error('Analisis tidak dikenal.');
}
