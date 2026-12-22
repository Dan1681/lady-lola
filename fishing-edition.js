/* Lady Lola 5.1.1 · Fishing Edition. All catch data stays on this device. */
(function(root){
'use strict';
const KEY='ll_fishing_catches_v1', MAX_PHOTO=160000, MAX_RECORDS=1500;
const techniques=['Traina','Spinning','Bolentino','Calamari / Eging','Jigging','Surfcasting','Altro'];
const dateOK=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const timeOK=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const str=(v,n)=>typeof v==='string'&&v.length<=n;
const metric=(v,max)=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=max);
const coord=(a,b)=>typeof a==='number'&&typeof b==='number'&&Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180;
const photoOK=v=>v===''||(str(v,MAX_PHOTO)&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v));
const valid=x=>x&&typeof x==='object'&&str(x.id,100)&&/^[a-zA-Z0-9-]{8,100}$/.test(x.id)&&dateOK(x.date)&&timeOK(x.time)&&str(x.species,100)&&x.species.trim()&&techniques.includes(x.technique)&&str(x.spot,120)&&str(x.lure,120)&&str(x.weather,200)&&str(x.notes,500)&&str(x.trip,100)&&metric(x.weight,2000)&&metric(x.length,1000)&&metric(x.depth,12000)&&((x.lat===null&&x.lon===null)||coord(x.lat,x.lon))&&photoOK(x.photo)&&['Rilasciato','Trattenuto','Non indicato'].includes(x.outcome);
const validate=v=>Array.isArray(v)&&v.length<=MAX_RECORDS&&v.every(valid)&&new Set(v.map(x=>x.id)).size===v.length;
const fmtDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'});
const fmtTime=new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day=d=>fmtDay.format(d), time=d=>fmtTime.format(d);
const addDay=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
function localMidnight(d){
  const guess=Date.parse(d+'T00:00:00Z');
  for(let n=-3;n<=1;n++){const t=guess+n*3600000;if(day(new Date(t))===d&&time(new Date(t))==='00:00')return t;}
  throw Error('Data non disponibile');
}
function solarTimes(sun,d,lat,lon){
 if(!sun||!dateOK(d)||!coord(lat,lon))throw Error('Data o posizione non valida');
 const start=localMidnight(d),end=localMidnight(addDay(d,1));
 const solar=sun.getTimes(new Date((start+end)/2),lat,lon);
 if(!Number.isFinite(+solar.sunrise)||!Number.isFinite(+solar.sunset)||day(solar.sunrise)!==d||day(solar.sunset)!==d)throw Error('Orari solari non disponibili');
 return {sunrise:solar.sunrise,sunset:solar.sunset,alba:time(solar.sunrise),tramonto:time(solar.sunset)};
}
function forecastDate(base,offset){const n=Number(offset);return addDay(base,Number.isInteger(n)&&n>=0&&n<=6?n:0);}
function lunarCalendar(sun,d,lat,lon){
 if(!sun||!dateOK(d)||!coord(lat,lon)||Math.abs(lat)<30||Math.abs(lat)>65)throw Error('Calcolo non disponibile per questa posizione');
 const start=localMidnight(d),end=localMidnight(addDay(d,1)),pad=3600000,events=[];
 function add(kind,t){if(!Number.isFinite(t))return;const half=kind==='rise'||kind==='set'?1800000:3600000;if(t+half>start&&t-half<end&&!events.some(e=>e.kind===kind&&Math.abs(e.center-t)<120000))events.push({kind,center:t,start:t-half,end:t+half});}
 // SunCalc 1.9: UTC rise/set days; filter by overlap with Italian civil day.
 for(let delta=-1;delta<=1;delta++){const t=sun.getMoonTimes(new Date(addDay(d,delta)+'T12:00:00Z'),lat,lon,true);if(t.rise)add('rise',+t.rise);if(t.set)add('set',+t.set);}
 // SunCalc azimuth is measured from south. Refine meridian crossings by bisection.
 const f=t=>Math.sin(sun.getMoonPosition(new Date(t),lat,lon).azimuth);
 const step=600000;
 for(let a=start-pad,b=a+step;b<=end+pad+step;a=b,b+=step){
  let fa=f(a),fb=f(b);if(!Number.isFinite(fa)||!Number.isFinite(fb)||fa*fb>0)continue;
  let lo=a,hi=b;for(let i=0;i<20;i++){const m=(lo+hi)/2;if(fa*f(m)<=0)hi=m;else{lo=m;fa=f(lo);}}
  const t=(lo+hi)/2,az=sun.getMoonPosition(new Date(t),lat,lon).azimuth;
  add(Math.cos(az)>0?(lat>0?'upper':'lower'):(lat>0?'lower':'upper'),t);
 }
 const noon=new Date((start+end)/2),illum=sun.getMoonIllumination(noon),solar=solarTimes(sun,d,lat,lon);
 return {events:events.sort((a,b)=>a.center-b.center),illum:illum.fraction,phase:illum.phase, sunrise:solar.sunrise,sunset:solar.sunset,start,end};
}
const season=d=>['Inverno','Primavera','Estate','Autunno'][Math.floor((Number(d.slice(5,7))%12)/3)];
function summarize(records){
 const rank=fn=>{const counts=new Map();for(const r of records){const k=fn(r);if(k)counts.set(k,(counts.get(k)||0)+1);}return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'it'));};
 return {count:records.length,weight:records.reduce((s,r)=>s+(r.weight||0),0),weighed:records.filter(r=>r.weight!==null).length,release:records.filter(r=>r.outcome==='Rilasciato').length,technique:rank(r=>r.technique),species:rank(r=>r.species),lure:rank(r=>r.lure),spot:rank(r=>r.spot),hours:rank(r=>String(Math.floor(Number(r.time.slice(0,2))/3)*3).padStart(2,'0')+':00–'+String(Math.floor(Number(r.time.slice(0,2))/3)*3+3).padStart(2,'0')+':00'),trip:rank(r=>r.trip)};
}
const api={KEY,validate,lunarCalendar,solarTimes,forecastDate,summarize,season,localMidnight,addDay};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.llFishingEdition=Object.freeze(api);
const $=id=>document.getElementById(id);
function init(){
 const host=$('ll51Fishing');if(!host||host.dataset.ready)return;host.dataset.ready='1';
 const el=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;if(cls)a.className=cls;return a;};
 const input=k=>$('ll51-'+k),form=$('ll51-form'),status=$('ll51-status');
 let records=[],editing=null,photo='',photoBusy=false,storageOK=true,map,markers,geoToken=0,photoToken=0;
 function message(t){status.textContent=t;}
 function load(){try{const raw=localStorage.getItem(KEY);const v=raw===null?[]:JSON.parse(raw);if(!validate(v))throw Error();records=v;storageOK=true;return true;}catch{storageOK=false;message('Archivio non leggibile. Nessun dato verrà sovrascritto; conserva il backup.');return false;}}
 function write(next){if(!storageOK||!validate(next)){message('Dati non validi o archivio non disponibile. Nessuna modifica salvata.');return false;}try{localStorage.setItem(KEY,JSON.stringify(next));records=next;return true;}catch{message('Memoria locale insufficiente. Nessun dato precedente è stato modificato. Rimuovi la foto o esporta un backup.');return false;}}
 function selectedZone(){const k=$('marineZone')?.value;const z=(typeof marineZones!=='undefined'&&marineZones[k])||(typeof llZoneMap!=='undefined'&&llZoneMap.get(k));return z&&coord(z.lat,z.lon)?z:null;}
 function trips(){try{const v=JSON.parse(localStorage.getItem('ll_board_log_v1')||'[]');return Array.isArray(v)?v.filter(x=>x&&x.kind==='trip'&&typeof x.id==='string'&&typeof x.name==='string'):[];}catch{return [];}}
 function fillTrips(value=''){const s=input('trip');s.replaceChildren(new Option('Nessuna uscita collegata',''));for(const t of trips())s.add(new Option(t.date+' · '+t.name,t.id));if(value&&!Array.from(s.options).some(o=>o.value===value))s.add(new Option('Uscita non più disponibile',value));s.value=value;}
 function reset(){geoToken++;photoToken++;editing=null;photo='';photoBusy=false;form.reset();input('date').value=day(new Date());input('time').value=time(new Date());fillTrips();input('preview').hidden=true;input('preview').removeAttribute('src');input('submit').disabled=!storageOK;input('submit').textContent='Salva cattura';input('cancel').hidden=true;}
 function showPhoto(){input('preview').hidden=!photo;if(photo)input('preview').src=photo;else input('preview').removeAttribute('src');}
 function edit(r){reset();editing=r.id;for(const k of ['date','time','species','technique','spot','lure','weather','notes','weight','length','depth','lat','lon','outcome'])input(k).value=r[k]??'';fillTrips(r.trip);photo=r.photo;showPhoto();input('submit').textContent='Salva modifiche';input('cancel').hidden=false;form.closest('details').open=true;form.scrollIntoView({block:'start',behavior:'smooth'});}
 function remove(r){if(confirm('Eliminare questa cattura dal diario?')&&write(records.filter(x=>x.id!==r.id))){if(editing===r.id)reset();render();message('Cattura eliminata.');}}
 const filt=()=>records.filter(r=>(!input('filterSpecies').value||r.species===input('filterSpecies').value)&&(!input('filterTechnique').value||r.technique===input('filterTechnique').value)&&(!input('filterSeason').value||season(r.date)===input('filterSeason').value)).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
 function options(){const s=input('filterSpecies'),old=s.value;s.replaceChildren(new Option('Tutte le specie',''));for(const x of [...new Set(records.map(r=>r.species))].sort())s.add(new Option(x,x));s.value=Array.from(s.options).some(o=>o.value===old)?old:'';}
 function renderMap(rows){const box=input('map');if(!input('mapDetails').open||!box.offsetWidth)return;
  if(!root.L){input('mapStatus').textContent='Cartografia non disponibile. Le coordinate restano nel diario.';return;}
  if(!map){map=root.L.map(box,{scrollWheelZoom:false}).setView([39.6,9.1],8);root.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);markers=root.L.layerGroup().addTo(map);}
  markers.clearLayers();const pts=[];for(const r of rows.filter(r=>coord(r.lat,r.lon))){const label=el('div');label.append(el('strong',r.species),el('div',r.date+' · '+r.technique),el('div',r.spot||'Punto salvato'));root.L.marker([r.lat,r.lon]).bindPopup(label).addTo(markers);pts.push([r.lat,r.lon]);}
  input('mapStatus').textContent=pts.length+' catture con coordinate nei filtri attivi.';map.invalidateSize();if(pts.length)map.fitBounds(pts,{padding:[22,22],maxZoom:13});
 }
 function render(){options();const rows=filt(),list=input('list');list.replaceChildren();input('count').textContent=rows.length+' / '+records.length+' catture';
  if(!rows.length)list.append(el('p','Nessuna cattura per questi filtri.','muted'));
  for(const r of rows){const a=el('article',undefined,'ll51-entry');const title=el('div',undefined,'ll51-entry-title');title.append(el('strong',r.species),el('small',r.date+' · '+r.time));a.append(title);
   if(r.photo){const img=el('img');img.src=r.photo;img.alt='Foto della cattura';img.loading='lazy';a.append(img);}
   a.append(el('p',[r.technique,r.spot,r.lure,r.weight!==null?r.weight+' kg':'',r.length!==null?r.length+' cm':'',r.depth!==null?'Prof. '+r.depth+' m':'',r.outcome].filter(Boolean).join(' · ')));
   if(coord(r.lat,r.lon))a.append(el('small',r.lat.toFixed(5)+', '+r.lon.toFixed(5)));
   if(r.weather)a.append(el('p','Condizioni osservate: '+r.weather));if(r.notes)a.append(el('p',r.notes));if(r.trip)a.append(el('small','Uscita: '+(trips().find(t=>t.id===r.trip)?.name||'non più disponibile')));
   const actions=el('div',undefined,'ll51-actions');for(const [label,fn] of [['Modifica',()=>edit(r)],['Elimina',()=>remove(r)]]){const b=el('button',label);b.type='button';b.addEventListener('click',fn);actions.append(b);}a.append(actions);list.append(a);
  }
  const stat=summarize(rows),stats=input('stats');stats.replaceChildren();
  stats.append(el('p',stat.count+' catture · '+stat.release+' rilasciate · '+stat.weight.toFixed(2)+' kg registrati ('+stat.weighed+' pesate)'));
  for(const [name,rank] of [['Specie',stat.species],['Tecniche',stat.technique],['Artificiali / esche',stat.lure],['Zone',stat.spot],['Fasce orarie',stat.hours],['Uscite collegate',stat.trip.map(([id,n])=>[trips().find(t=>t.id===id)?.name||'Uscita non più disponibile',n])]]){const card=el('div',undefined,'ll51-stat');card.append(el('strong',name));if(!rank.length)card.append(el('small','Nessun dato'));for(const [k,n] of rank.slice(0,5)){const line=el('div',undefined,'ll51-statline');line.append(el('span',k),el('b',String(n)));const bar=el('div',undefined,'ll51-bar');bar.style.width=(100*n/rank[0][1])+'%';card.append(line,bar);}stats.append(card);}
  renderMap(rows);
 }
 for(const t of techniques){input('technique').add(new Option(t,t));input('filterTechnique').add(new Option(t,t));}
 input('cancel').onclick=()=>{reset();message('Modifica annullata.');};
 input('zone').onclick=()=>{geoToken++;const z=selectedZone();if(!z){message('Seleziona prima una località nel Meteo.');return;}input('spot').value=z.name;input('lat').value=z.lat.toFixed(5);input('lon').value=z.lon.toFixed(5);message('Coordinate indicative della località meteo, non posizione della cattura.');};
 input('gps').onclick=()=>{if(!navigator.geolocation){message('GPS non disponibile');return;}const token=++geoToken;message('Ricerca posizione GPS…');navigator.geolocation.getCurrentPosition(p=>{if(token!==geoToken)return;input('lat').value=p.coords.latitude.toFixed(5);input('lon').value=p.coords.longitude.toFixed(5);message('Posizione GPS acquisita. Verifica che sia il punto della cattura.');},()=>{if(token===geoToken)message('GPS non disponibile o permesso negato.');},{timeout:12000,maximumAge:0});};
 input('removePhoto').onclick=()=>{photoToken++;photoBusy=false;photo='';input('photo').value='';showPhoto();input('submit').disabled=!storageOK;};
 input('photo').onchange=async()=>{const file=input('photo').files[0];if(!file)return;const token=++photoToken;photoBusy=true;input('submit').disabled=true;let url;try{if(file.size>30000000)throw Error();url=URL.createObjectURL(file);const img=new Image();img.src=url;await img.decode();let ratio=Math.min(1,800/Math.max(img.width,img.height)),canvas=document.createElement('canvas'),result='';for(let i=0;i<5;i++){canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);result=canvas.toDataURL('image/jpeg',.65);if(photoOK(result))break;ratio*=.65;}if(!photoOK(result))throw Error();if(token===photoToken){photo=result;showPhoto();message('Foto ridimensionata e pronta per il salvataggio locale.');}}catch{if(token===photoToken)message('Foto non leggibile o troppo grande; prova un JPEG o PNG.');}finally{if(url)URL.revokeObjectURL(url);if(token===photoToken){photoBusy=false;input('submit').disabled=!storageOK;}}};
 form.onsubmit=e=>{e.preventDefault();if(photoBusy||!storageOK)return;const get=k=>input(k).value.trim(),num=k=>get(k)===''?null:Number(get(k));
  const r={id:editing||((root.crypto?.randomUUID?.())||'catch-'+Date.now()+'-'+Math.random().toString(36).slice(2)),date:get('date'),time:get('time'),species:get('species'),technique:get('technique'),spot:get('spot'),lure:get('lure'),weather:get('weather'),notes:get('notes'),weight:num('weight'),length:num('length'),depth:num('depth'),lat:num('lat'),lon:num('lon'),outcome:get('outcome'),trip:get('trip'),photo};
  if(!valid(r)){message('Controlla specie, data, misure e coppia di coordinate.');return;}const next=editing?records.map(x=>x.id===editing?r:x):[r,...records];if(write(next)){reset();render();message('Cattura salvata sul dispositivo.');}
 };
 for(const k of ['filterSpecies','filterTechnique','filterSeason'])input(k).onchange=render;
 input('mapDetails').addEventListener('toggle',()=>{if(input('mapDetails').open)renderMap(filt());});
 const kinds={rise:'Minore · sorgere Luna',set:'Minore · tramonto Luna',upper:'Maggiore · transito superiore',lower:'Maggiore · transito inferiore'};
 const stamp=t=>time(new Date(t))+(day(new Date(t))!==input('solarDate').value?' ('+day(new Date(t)).slice(5)+')':'');
 let homeZone=null, lastBase=day(new Date()), lastSolarKey='', followForecast=true;
 const forecast=()=>forecastDate(day(new Date()),$('ll451FishDay')?.value??$('marineDay')?.value??0);
 function renderHomeSolar(){
  const z=homeZone||selectedZone(),d=forecast(),a=$('ll420Sunrise'),b=$('ll420Sunset'),place=$('ll420Place');
  if(!a||!b)return;
  try{const c=solarTimes(root.SunCalc,d,z?.lat,z?.lon);a.textContent=c.alba;b.textContent=c.tramonto;
   if(place)place.textContent=z.name+' · orari locali (Italia) · '+d+' · calcolo astronomico';
  }catch{a.textContent='—';b.textContent='—';if(place)place.textContent=(z?.name||'Località non disponibile')+' · '+d+' · orari solari non disponibili';}
 }
 function solar(){const z=homeZone||selectedZone(),target=input('solarResults'),week=input('week'),d=input('solarDate').value;
 const key=[d,z?.lat,z?.lon,z?.name,!!root.SunCalc].join('|');if(key===lastSolarKey)return;lastSolarKey=key;target.replaceChildren();week.replaceChildren();if(!z||!dateOK(d)||!root.SunCalc){target.append(el('p','Calendario non disponibile: seleziona la località meteo e una data valida.'));return;}
  try{const c=lunarCalendar(root.SunCalc,d,z.lat,z.lon);target.append(el('p',z.name+' · '+d.split('-').reverse().join('/')+' · Luna illuminata '+Math.round(c.illum*100)+'% · Alba '+time(c.sunrise)+' · Tramonto '+time(c.sunset)));for(const e of c.events){const line=el('div',undefined,'ll51-solarrow');line.append(el('strong',kinds[e.kind]),el('span',stamp(e.start)+' – '+stamp(e.end)));target.append(line);}
   for(let i=0;i<7;i++){const dd=addDay(d,i),cc=lunarCalendar(root.SunCalc,dd,z.lat,z.lon);const row=el('div',undefined,'ll51-weekrow');row.append(el('strong',dd.split('-').reverse().join('/')),el('small','Alba '+time(cc.sunrise)+' · Tramonto '+time(cc.sunset)+' · Luna '+Math.round(cc.illum*100)+'%'),el('span',cc.events.map(e=>(e.kind==='upper'||e.kind==='lower'?'M ':'m ')+time(new Date(e.center))+(day(new Date(e.center))===dd?'':'*')).join(' · ')));week.append(row);}
  }catch{target.append(el('p','Calcolo astronomico non disponibile per la posizione selezionata.'));}
 }
 const syncForecast=()=>{followForecast=true;input('solarDate').value=forecast();renderHomeSolar();solar();};
 input('solarDate').value=forecast();
 const changeSolarDate=()=>{followForecast=false;solar();};
 input('solarDate').addEventListener('input',changeSolarDate);input('solarDate').addEventListener('change',changeSolarDate);
 for(const [id,delta] of [['solarPrev',-1],['solarNext',1],['solarToday',0]]){
  input(id)?.addEventListener('click',()=>{const d=input('solarDate').value;input('solarDate').value=delta&&dateOK(d)?addDay(d,delta):day(new Date());changeSolarDate();});
 }
 // Capture also synthetic, non-bubbling events from the Advisor.
 document.addEventListener('change',e=>{
  if(['ll17Day','marineDay','ll451FishDay'].includes(e.target.id)){
   const v=e.target.value,f=$('ll451FishDay');
   if(f&&f.value!==v&&/^[0-6]$/.test(v)){f.value=v;f.dispatchEvent(new Event('change',{bubbles:true}));}
   syncForecast();
  }else if(e.target.id==='marineZone'){const z=selectedZone();if(z)homeZone=z;renderHomeSolar();solar();}
 });
 // The same coordinates used by the Home forecast, including shared map points.
 for(const type of ['ll41-weather-pending','ll41-weather','ll41-weather-unavailable','ll464-home']){
  window.addEventListener(type,e=>{const z=e.detail;if(z&&coord(z.lat,z.lon)){homeZone=z;renderHomeSolar();solar();}});
 }
 function refreshClock(){const base=day(new Date());if(base!==lastBase){lastBase=base;if(followForecast)input('solarDate').value=forecast();}
  renderHomeSolar();solar();
 }
 window.addEventListener('pageshow',refreshClock);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshClock();});setInterval(refreshClock,60000);
 const observer=new MutationObserver(()=>{if($('fishing').classList.contains('active')){fillTrips(input('trip').value);refreshClock();if(input('mapDetails').open)setTimeout(()=>renderMap(filt()),100);}});
 observer.observe($('fishing'),{attributes:true,attributeFilter:['class']});window.addEventListener('ll53:fish-tab',e=>{if(e.detail==='diary'&&input('mapDetails').open)setTimeout(()=>renderMap(filt()),100);});
 window.addEventListener('storage',e=>{if(e.key===KEY){if(load()){reset();render();}}});
 load();reset();render();refreshClock();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})(typeof window==='undefined'?globalThis:window);
