// Small helpers shared by the newer analysis workflows (heatmap/cluster). Older workflows keep their own copies.
import {parseNumber,formatNumber} from './number-format.js';

export const $=s=>document.querySelector(s);
export const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=(x,d=3)=>Number.isFinite(x)?formatNumber(x,d):'—';
export const blank=v=>String(v??'').trim()==='';
export const activeRows=data=>data.rows.filter(r=>r.some(v=>!blank(v)));
export function isNumeric(data,i){const rows=activeRows(data).filter(r=>!blank(r[i]));return rows.length>0&&rows.every(r=>Number.isFinite(parseNumber(r[i])));}
export const options=(data,filter=()=>true)=>'<option value="">Pilih kolom</option>'+data.headers.map((h,i)=>filter(i)?`<option value="${i}">${esc(h)}</option>`:'').join('');
export function skippedNote(data){
  const skipped=data.headers.filter((_,i)=>!isNumeric(data,i));
  return skipped.length?`<p class="form-help" data-skipped-columns>Kolom tidak ditawarkan karena tidak seluruhnya numerik: ${skipped.map(esc).join(', ')}. Satu sel berisi teks sudah cukup untuk mengeluarkan kolom, jadi periksa selnya bila kolom itu seharusnya angka.</p>`:'';
}
export function variableField(data,prefix,legend,help){
  return `<fieldset><legend>${esc(legend)}</legend><p class="form-help">${esc(help)}</p><div class="ral-list">${data.headers.map((h,i)=>isNumeric(data,i)?`<label class="ral-check"><input type="checkbox" data-${prefix}-param value="${i}" checked><span>${esc(h)}</span></label>`:'').join('')}</div>${skippedNote(data)}</fieldset>`;
}
export function syncVariables(prefix,roleIds,initial=false){
  const roles=new Set(roleIds.map(id=>$('#'+id)?.value).filter(v=>v!==''&&v!==undefined).map(Number));
  document.querySelectorAll(`[data-${prefix}-param]`).forEach(input=>{
    const used=roles.has(Number(input.value));
    if(used){if(input.checked)input.dataset.roleExcluded='1';input.checked=false;input.disabled=true;}
    else{input.disabled=false;if(initial||input.dataset.roleExcluded==='1'){input.checked=true;delete input.dataset.roleExcluded;}}
  });
}
export const selectedVariables=prefix=>[...document.querySelectorAll(`[data-${prefix}-param]:checked`)].map(input=>Number(input.value));
export const chartBox=(svg,caption)=>`<div class="scientific-chart">${svg}<button data-chart-download>Unduh grafik SVG</button><div class="figure-caption">${esc(caption)}</div></div>`;
export {parseNumber,formatNumber};
