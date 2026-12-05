import {readDataset,openTool} from './data-tools.js';
import {parseNumber,formatNumber} from './number-format.js';
import {latinSquareAnova,threeFactorAnova,stripPlotAnova,splitSplitPlotAnova,advancedDesignPosthoc} from './advanced-design-engine.js';
import {resultActions} from './result-export.js';

const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,d=3)=>Number.isFinite(x)?formatNumber(x,d):'—';

const DESIGNS={
  strip:{
    prefix:'strip',title:'Strip-Plot (Petak Berlajur)',heading:'Strip-Plot',
    intro:'Satu baris = satu pengamatan. Setiap blok harus memuat semua kombinasi Faktor Kolom × Faktor Baris tepat satu kali. Faktor Kolom diuji terhadap Galat (a), Faktor Baris terhadap Galat (b), dan interaksinya terhadap Galat (c).',
    roles:[
      {id:'Block',label:'Blok / Ulangan',rx:/(blok|block|ulangan|rep|kelompok)/i},
      {id:'ColA',label:'Faktor Kolom (A)',rx:/(kolom|lajur\s*vertikal|faktor\s*a|factor\s*a|varietas|genotip)/i},
      {id:'RowB',label:'Faktor Baris (B)',rx:/(baris|lajur\s*horizontal|faktor\s*b|factor\s*b|dosis|nitrogen|pupuk|irigasi)/i}
    ],
    analyze:rows=>stripPlotAnova(rows)
  },
  splitsplit:{
    prefix:'sspl',title:'Split-Split-Plot (Petak-Petak Terbagi)',heading:'Split-Split-Plot',
    intro:'Satu baris = satu pengamatan. A adalah petak utama, B anak petak, dan C anak-anak petak, di dalam blok lengkap. A diuji terhadap Galat (a); B dan A × B terhadap Galat (b); C dan semua interaksi dengan C terhadap Galat (c).',
    roles:[
      {id:'Block',label:'Blok / Ulangan',rx:/(blok|block|ulangan|rep|kelompok)/i},
      {id:'FacA',label:'A (petak utama)',rx:/(petak\s*utama|main\s*plot|faktor\s*a|factor\s*a|nitrogen|dosis|pupuk|irigasi)/i},
      {id:'FacB',label:'B (anak petak)',rx:/(anak\s*petak|sub\s*plot|subplot|faktor\s*b|factor\s*b|manajemen|jarak)/i},
      {id:'FacC',label:'C (anak-anak petak)',rx:/(anak.?anak\s*petak|sub.?sub|faktor\s*c|factor\s*c|varietas|genotip)/i}
    ],
    analyze:rows=>splitSplitPlotAnova(rows)
  },
  three:{
    prefix:'three',title:'Faktorial 3 Faktor (A × B × C)',heading:'Faktorial 3 Faktor',
    intro:'Satu baris = satu pengamatan. Semua kombinasi A × B × C harus muncul pada setiap ulangan tepat satu kali. Pilih RAL jika ulangan hanya penanda (tidak ada pengelompokan), atau RAK jika ulangan adalah blok.',
    roles:[
      {id:'FacA',label:'Faktor A',rx:/(faktor\s*a|factor\s*a|^a$)/i},
      {id:'FacB',label:'Faktor B',rx:/(faktor\s*b|factor\s*b|^b$)/i},
      {id:'FacC',label:'Faktor C',rx:/(faktor\s*c|factor\s*c|^c$)/i},
      {id:'Rep',label:'Ulangan / Blok',rx:/(blok|block|ulangan|rep|kelompok)/i}
    ],
    extra:`<label>Rancangan dasar<select id="threeBase"><option value="rak">RAK (ulangan = blok)</option><option value="ral">RAL (ulangan = penanda)</option></select></label>`,
    analyze:rows=>threeFactorAnova(rows,{blocked:$('#threeBase')?.value!=='ral'})
  },
  latin:{
    prefix:'latin',title:'Bujur Sangkar Latin (RBSL)',heading:'Bujur Sangkar Latin',
    intro:'Satu baris = satu sel. Ukuran harus k × k dengan k baris, k kolom, dan k perlakuan, dan setiap perlakuan muncul tepat satu kali pada setiap baris dan kolom. Perlakuan diuji terhadap Galat.',
    roles:[
      {id:'RowF',label:'Baris',rx:/(^baris$|^row$|\bbaris\b|lajur|row)/i},
      {id:'ColF',label:'Kolom',rx:/(^kolom$|^column$|^col$|\bkolom\b|column)/i},
      {id:'Trt',label:'Perlakuan',rx:/(perlakuan|treatment|varietas|genotip|galur)/i}
    ],
    analyze:rows=>latinSquareAnova(rows)
  }
};

function activeRows(data){return data.rows.filter(r=>r.some(v=>String(v??'').trim()!==''));}
function isNumeric(data,i){const rows=activeRows(data);return rows.length>0&&rows.every(r=>Number.isFinite(parseNumber(r[i])));}
function levelCount(data,i){return new Set(activeRows(data).map(r=>String(r[i]??'').trim())).size;}
function looksLikeLevels(data,i){const n=levelCount(data,i);return n>=2&&n<=20&&activeRows(data).every(r=>Number.isInteger(parseNumber(r[i])));}
function options(data){return '<option value="">Pilih kolom</option>'+data.headers.map((h,i)=>`<option value="${i}">${esc(h)}</option>`).join('');}
function detectRoles(data,config){
  const chosen=[];
  for(const role of config.roles){
    let i=data.headers.findIndex((h,j)=>!chosen.includes(j)&&role.rx.test(String(h)));
    if(i<0)i=data.headers.findIndex((_,j)=>!chosen.includes(j)&&(!isNumeric(data,j)||looksLikeLevels(data,j)));
    chosen.push(i);
  }
  return chosen;
}
function parameterField(data,prefix){return `<fieldset><legend>Parameter terpilih</legend><p class="form-help">Semua kolom numerik dicentang otomatis. Hilangkan centang pada parameter yang tidak ingin dianalisis.</p><div class="ral-list">${data.headers.map((h,i)=>isNumeric(data,i)?`<label class="ral-check"><input type="checkbox" data-${prefix}-param value="${i}" checked><span>${esc(h)}</span></label>`:'').join('')}</div></fieldset>`;}
function syncParameters(data,prefix,roleIds,initial=false){
  const roles=new Set(roleIds.map(id=>$('#'+id)?.value).filter(v=>v!==''&&v!==undefined).map(Number));
  document.querySelectorAll(`[data-${prefix}-param]`).forEach(input=>{
    const used=roles.has(Number(input.value));
    if(used){if(input.checked)input.dataset.roleExcluded='1';input.checked=false;input.disabled=true;}
    else{input.disabled=false;if(initial||input.dataset.roleExcluded==='1'){input.checked=true;delete input.dataset.roleExcluded;}}
  });
}
const selectedParameters=prefix=>[...document.querySelectorAll(`[data-${prefix}-param]:checked`)].map(input=>Number(input.value));
function labelValue(row,index,rowNumber,label){const value=String(row[index]??'').trim();if(!value)throw Error(`Baris ${rowNumber}: ${label} kosong.`);return value;}

function ket(term){if(!Number.isFinite(term.f))return '';return term.f>term.f01?'**':term.f>term.f05?'*':'tn';}
function anovaTable(terms){
  return `<div class="table-scroll"><table class="result-table anova-table"><thead><tr><th>SK</th><th>db</th><th>JK</th><th>KT</th><th>F. Hitung</th><th>F. Tabel 0.05</th><th>F. Tabel 0.01</th><th>Ket.</th></tr></thead><tbody>${terms.map(t=>`<tr><td>${esc(t.label)}</td><td>${fmt(t.df,0)}</td><td>${fmt(t.ss)}</td><td>${fmt(t.ms)}</td><td>${fmt(t.f)}</td><td>${fmt(t.f05)}</td><td>${fmt(t.f01)}</td><td>${ket(t)}</td></tr>`).join('')}</tbody></table></div>`;
}
function letters(item){const x=(item.letters||[]).join('');return `${fmt(item.mean)}${x?`<sup>${esc(x)}</sup>`:''}`;}
function comparisonTable(comparison,alpha,methodName){
  let html=`<h4>${esc(comparison.effect)} — ${esc(methodName)}</h4><div class="table-scroll"><table class="result-table posthoc-table"><thead><tr><th>Taraf</th><th>Rataan</th><th>n</th></tr></thead><tbody>${comparison.items.map(item=>`<tr><td>${esc(item.label)}</td><td>${letters(item)}</td><td>${item.n}</td></tr>`).join('')}</tbody></table></div>`;
  const notes=[];
  if(comparison.error)notes.push(`Pembanding: ${esc(comparison.error)} (KT = ${fmt(comparison.mse)}, db = ${fmt(comparison.df,0)}).`);
  if(comparison.method==='none'&&comparison.methodRequested!=='none'&&!comparison.significant&&!comparison.note)notes.push(`Uji F tidak nyata pada α = ${fmt(alpha,2)}; uji lanjut tidak dijalankan.`);
  if(comparison.note)notes.push(`Uji lanjut tidak dapat dijalankan: ${esc(comparison.note)}`);
  return html+(notes.length?`<p class="form-help">${notes.join(' ')}</p>`:'');
}
function cvLine(out){
  const parts=[];
  if(Number.isFinite(out.cvA))parts.push(`KK (a) = ${fmt(out.cvA,2)}%`);
  if(Number.isFinite(out.cvB))parts.push(`KK (b) = ${fmt(out.cvB,2)}%`);
  if(Number.isFinite(out.cvC))parts.push(`KK (c) = ${fmt(out.cvC,2)}%`);
  if(Number.isFinite(out.cv))parts.push(`KK = ${fmt(out.cv,2)}%`);
  return parts.join('; ');
}
function renderResult(config,out,post,name,alpha,dataName){
  const methodName=post.method==='none'?'Tanpa uji lanjut':post.method.toUpperCase();
  const comparisons=post.comparisons.map(c=>({...c,methodRequested:post.method}));
  const warning=out.lowErrorDf?.length?`<div class="analysis-note">Catatan: db ${esc(out.lowErrorDf.join(', '))} kurang dari 6. Uji F dan uji lanjut untuk efek yang diuji dengan galat tersebut kurang andal.</div>`:'';
  const degenerate=out.terms.filter(t=>t.degenerate).map(t=>t.label);
  const degenerateNote=degenerate.length?`<div class="analysis-note">Uji F untuk ${esc(degenerate.join(', '))} tidak dihitung karena kuadrat tengah galat penguji ≈ 0 (data hampir sempurna atau variasinya terlalu kecil), sehingga F tidak terhingga. Periksa apakah data benar-benar hasil pengamatan.</div>`:'';
  return `<section class="analysis-result" data-export-scope data-dataset-name="${esc(dataName)}" data-parameter="${esc(name)}"><h3>${esc(config.heading)} — ${esc(name)}</h3>${resultActions(`${config.prefix}-${name}`)}<div class="analysis-lead">N = ${out.n}; rataan umum = ${fmt(out.grand)}; ${cvLine(out)}</div>${warning}${anovaTable(out.terms)}${degenerateNote}<div class="analysis-note">** nyata pada 1%, * nyata pada 5%, tn tidak nyata.</div>${comparisons.map(c=>comparisonTable(c,alpha,methodName)).join('')}<div class="analysis-note">Setiap perbandingan rataan memakai galat yang menjadi penyebut uji F efek tersebut dan hanya dijalankan jika uji F-nya nyata pada α = ${fmt(alpha,2)}. Perbandingan rataan interaksi memakai galat efek itu sendiri tanpa koreksi derajat bebas gabungan, jadi tafsirkan dengan hati-hati.</div></section>`;
}

function openDesign(type){
  const config=DESIGNS[type];if(!config)throw Error('Rancangan tidak dikenal.');
  const data=readDataset();
  if(!data.headers.length)return openTool(config.title,'<p>Dataset belum berisi data.</p>');
  const ids=config.roles.map(role=>config.prefix+role.id);
  const roleFields=config.roles.map((role,i)=>`<label>${esc(role.label)}<select id="${ids[i]}">${options(data)}</select></label>`).join('');
  const P=config.prefix;
  openTool(config.title,`<p>${esc(config.intro)}</p><div class="form-grid">${roleFields}${config.extra||''}<label>Uji lanjut<select id="${P}Posthoc"><option value="none">Tidak pakai</option><option value="bnt">BNT (LSD)</option><option value="bnj">BNJ (Tukey)</option><option value="dmrt">DMRT (Duncan)</option></select></label><label>Taraf nyata<select id="${P}Alpha"><option value="0.05">0.05 (5%)</option><option value="0.01">0.01 (1%)</option></select></label></div>${parameterField(data,P)}<button id="${P}Run" class="primary">Jalankan analisis</button><div id="${P}Error" role="alert"></div><div id="${P}Result" data-all-results></div>`,'parallel-analysis');
  detectRoles(data,config).forEach((index,i)=>{if(index>=0)$('#'+ids[i]).value=String(index);});
  syncParameters(data,P,ids,true);
  ids.forEach(id=>$('#'+id).addEventListener('change',()=>syncParameters(data,P,ids)));
  $('#'+P+'Run').onclick=()=>{
    const result=$('#'+P+'Result'),error=$('#'+P+'Error');result.innerHTML='';error.textContent='';
    try{
      const roles=ids.map(id=>$('#'+id).value===''?null:Number($('#'+id).value));
      if(roles.some(x=>x===null)||new Set(roles).size<roles.length)throw Error(`Pilih ${config.roles.map(r=>r.label).join(', ')} pada kolom yang berbeda.`);
      const parameters=selectedParameters(P);if(!parameters.length)throw Error('Pilih minimal satu parameter numerik.');
      const alpha=Number($('#'+P+'Alpha').value),method=$('#'+P+'Posthoc').value,rows=activeRows(data);
      const reports=parameters.map(parameter=>{
        if(roles.includes(parameter))throw Error(`${data.headers[parameter]} sedang digunakan sebagai kolom rancangan.`);
        const values=rows.map((row,i)=>{
          const y=parseNumber(row[parameter]);
          if(!Number.isFinite(y))throw Error(`${data.headers[parameter]}: nilai respons tidak valid pada baris ${i+1}.`);
          return [...roles.map((index,k)=>labelValue(row,index,i+1,config.roles[k].label)),y];
        });
        const out=config.analyze(values),post=advancedDesignPosthoc(out,method,alpha);
        return renderResult(config,out,post,data.headers[parameter],alpha,data.name);
      });
      result.innerHTML=reports.join('');
    }catch(e){error.innerHTML=`<div class="error-box">${esc(e.message)}</div>`;}
  };
}

export function openAdvancedDesign(type){openDesign(type);}
