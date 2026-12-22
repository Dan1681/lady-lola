/* Marine Design 5.3.1 — read-only instrument presentation. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const nf=new Intl.NumberFormat('it-IT',{minimumFractionDigits:1,maximumFractionDigits:1});
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function forecastSlots(detail,now=Date.now()){
 const start=Math.floor(now/3600000)*3600000;
 const times=Array.from({length:7},(_,i)=>clock.format(new Date(start+i*3600000)).replace(' ','T')+':00');
 const index=h=>{const m=new Map();for(const [i,t] of (h?.time||[]).entries())m.set(t,m.has(t)?-1:i);return m;};
 const w=detail?.w?.hourly,m=detail?.m?.hourly,wi=index(w),mi=index(m);
 const num=(h,k,i,mult=1)=>valid(h?.[k]?.[i])?h[k][i]*mult:null;
 return times.map(t=>{const repeated=times.indexOf(t)!==times.lastIndexOf(t),i=repeated?-1:wi.get(t),j=repeated?-1:mi.get(t);return {time:t,wind:num(w,'wind_speed_10m',i,.5399568),gust:num(w,'wind_gusts_10m',i,.5399568),wave:num(m,'wave_height',j)};});
}
function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;}
let latest=null,graph=null;
function renderGraph(message){
 if(!graph)return;
 graph.replaceChildren(el('h3','','Andamento prossime 6 ore'));
 if(!latest){graph.append(el('p','muted',message||'In attesa delle previsioni.'));return;}
 const rows=forecastSlots(latest),has=rows.some(r=>['wind','gust','wave'].some(k=>r[k]!==null));
 graph.append(el('p','ll54-sub',latest.name+' · previsione Open-Meteo · '+rows[0].time.replace('T',' ore ')));
 if(!has){graph.append(el('p','muted','Nessun dato orario disponibile.'));return;}
 const plot=(title,keys,unit,min)=>{
  const section=el('div','ll54-plot');section.append(el('h4','',title));
  const scale=Math.max(min,...rows.flatMap(r=>keys.map(k=>r[k]??0)));
  const bars=el('div','ll54-bars');
  for(const r of rows){const col=el('div','ll54-hour');const track=el('div','ll54-track');
   for(const k of keys){const v=r[k];const b=el('div','ll54-bar ll54-'+k+(v===null?' ll54-missing':''));b.style.setProperty('--height',v===null?'0%':Math.min(100,v/scale*100)+'%');const value=el('span','ll54-bar-value',v===null?'—':nf.format(v));const stem=el('div','ll54-stem');b.append(value,stem);track.append(b);}
   col.append(track,el('span','ll54-hour-label',r.time.slice(11,13)));bars.append(col);}
  bars.setAttribute('role','img');bars.setAttribute('aria-label',title+'; '+rows.map(r=>r.time.slice(11,16)+': '+keys.map(k=>({wind:'vento',gust:'raffiche',wave:'onde'}[k])+' '+(r[k]===null?'non disponibile':nf.format(r[k])+' '+unit)).join(', ')).join('; '));
  section.append(bars);return section;
 };
 graph.append(plot('Vento / raffiche (kn)',['wind','gust'],'kn',1),plot('Onde Hs (m)',['wave'],'m',.1));
 const legend=el('div','ll54-legend');for(const [k,t] of [['wind','Vento'],['gust','Raffiche'],['wave','Onde']]){const n=el('span','ll54-key ll54-'+k,t);legend.append(n);}graph.append(legend,el('p','ll54-sub','Scala distinta per vento e onde. — = dato mancante. Non sostituisce l’Advisor.'));
}
// Subscribe before DOMContentLoaded; never make extra model requests.
window.addEventListener('ll41-weather',e=>{latest=e.detail;renderGraph();});
for(const type of ['ll41-weather-pending','ll41-weather-unavailable'])window.addEventListener(type,e=>{latest=null;renderGraph((type.endsWith('pending')?'Aggiornamento in corso':'Previsione non disponibile')+' · '+(e.detail?.name||''));});
window.addEventListener('offline',()=>{latest=null;renderGraph('Connessione assente · aggiorna le previsioni.');});
function compass(){
 const dir=$('ll40Direction');if(!dir)return;const wrap=el('div','ll54-compass');wrap.setAttribute('aria-hidden','true');
 for(const c of ['N','E','S','O'])wrap.append(el('span','ll54-cardinal ll54-'+c,c));
 const needle=el('div','ll54-needle');wrap.append(needle);dir.before(wrap);
 const update=()=>{const m=dir.textContent.match(/(\d{1,3})\s*°/);const n=m?Number(m[1]):NaN;const ok=Number.isFinite(n)&&n>=0&&n<=360;wrap.dataset.available=String(ok);needle.style.transform='rotate('+(ok?n:0)+'deg)';};
 new MutationObserver(update).observe(dir,{childList:true,subtree:true,characterData:true});update();
}
function fuel(){
 const chart=$('ll490fuelChart'),source=$('ll490bar'),range=$('ll490range');if(!chart||!source||!range)return;
 const wrap=el('div','ll54-fuel-instrument');const ring=el('div','ll54-ring');ring.setAttribute('aria-hidden','true');const center=el('div','ll54-ring-center');const percent=el('strong','','—');center.append(percent,el('small','','utilizzabile'));ring.append(center);wrap.append(ring);source.before(wrap);
 const update=()=>{const u=parseFloat($('ll490usableBar').style.width),r=parseFloat($('ll490reserveBar').style.width);const ready=Number.isFinite(u)&&Number.isFinite(r)&&u+r>0&&range.textContent.trim()!==''&&range.textContent.trim()!=='—';ring.style.setProperty('--usable',ready?Math.min(100,Math.max(0,u))+'%':'0%');ring.dataset.available=String(ready);percent.textContent=ready?Math.round(u)+'%':'—';};
 const observer=new MutationObserver(update);observer.observe(source,{attributes:true,subtree:true,attributeFilter:['style','aria-label']});observer.observe(range,{childList:true,subtree:true,characterData:true});update();
}
function theme(){
 const header=document.querySelector('body>header');if(!header)return;const button=el('button','ll54-theme');button.type='button';header.append(button);let mode='day';try{if(localStorage.getItem('ll54_display_mode')==='night')mode='night';}catch{}
 const apply=()=>{document.documentElement.dataset.ll54Theme=mode;button.textContent=mode==='night'?'☀ Giorno':'☾ Notte';button.setAttribute('aria-label',mode==='night'?'Attiva modalità giorno':'Attiva modalità notte');button.setAttribute('aria-pressed',String(mode==='night'));};
 button.addEventListener('click',()=>{mode=mode==='night'?'day':'night';try{localStorage.setItem('ll54_display_mode',mode);}catch{}apply();});apply();
}
function init(){if(document.documentElement.dataset.ll54Ready)return;document.documentElement.dataset.ll54Ready='1';theme();compass();fuel();const host=document.querySelector('#home .ll40-weather .ll40-alert');if(host){graph=el('div','ll54-weather-graph');host.querySelector('.ll415-future')?.after(graph);renderGraph();}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
