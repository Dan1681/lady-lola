(()=>{'use strict';
const $=id=>document.getElementById(id), NS='http://www.topografix.com/GPX/1/1';
const valid=(p)=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
const meters=(a,b)=>{const r=Math.PI/180,h=Math.sin((a.lat-b.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lon-b.lon)*r/2)**2;return 12742000*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))};
const fresh=(p,now=Date.now())=>p&&valid([p.lat,p.lon])&&Number.isFinite(p.time)&&p.time<=now+2000&&now-p.time<=15000;
function drift(a,p,r){const d=meters(a,p),u=a.accuracy+p.accuracy;return {d,state:d-u>r?'alert':d+u>=r?'caution':'ok'};}
const text=(el,v)=>{el.textContent=v;};
function child(el,name){return Array.from(el.children).find(e=>e.localName===name);}
function parseGPX(raw){
 if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('Dichiarazioni XML non supportate.');
 const doc=new DOMParser().parseFromString(raw,'application/xml'),root=doc.documentElement;
 if(doc.querySelector('parsererror')||root.localName!=='gpx'||!['',null,NS,'http://www.topografix.com/GPX/1/0'].includes(root.namespaceURI))throw Error('File GPX non valido.');
 const point=(e)=>{const a=e.getAttribute('lat'),b=e.getAttribute('lon');if(a===null||b===null||!a.trim()||!b.trim()||!valid([Number(a),Number(b)]))throw Error('Coordinate GPX non valide.');return [Number(a),Number(b)];};
 const name=(e,fallback)=>(child(e,'name')?.textContent.trim()||fallback).slice(0,100);
 const routes=[],spots=[];
 for(const e of root.children){
  if(e.localName==='rte'){const points=Array.from(e.children).filter(x=>x.localName==='rtept').map(point);if(points.length>=2)routes.push({name:name(e,'Rotta GPX'),points});}
  if(e.localName==='trk'){let n=0;for(const seg of Array.from(e.children).filter(x=>x.localName==='trkseg')){const points=Array.from(seg.children).filter(x=>x.localName==='trkpt').map(point);n++;if(points.length>=2)routes.push({name:name(e,'Traccia GPX')+' · segmento '+n,points});}}
  if(e.localName==='wpt'){const [lat,lon]=point(e);const type=child(e,'type')?.textContent.trim();spots.push({lat,lon,name:name(e,'Punto '+(spots.length+1)),category:['pesca','porto','ormeggio','altro'].includes(type)?type:'altro',notes:(child(e,'desc')?.textContent||'').slice(0,1000)});}
 }
 if(routes.length>200||spots.length>3000)throw Error('Troppi elementi nel file. Suddividilo in più file.');
 return {routes,spots};
}
function gpx(kind,name,points){
 const doc=document.implementation.createDocument(NS,'gpx'),root=doc.documentElement;root.setAttribute('version','1.1');root.setAttribute('creator','Lady Lola 5.4.0');
 const append=(parent,tag,value)=>{const e=doc.createElementNS(NS,tag);if(value!==undefined)e.textContent=value;parent.appendChild(e);return e;};
 const coord=(parent,tag,lat,lon)=>{if(!valid([lat,lon]))throw Error('Coordinate non valide.');const e=append(parent,tag);e.setAttribute('lat',String(lat));e.setAttribute('lon',String(lon));return e;};
 if(kind==='spots'){for(const p of points){const e=coord(root,'wpt',p.lat,p.lon);append(e,'name',p.name);if(p.notes)append(e,'desc',p.notes);if(p.category)append(e,'type',p.category);}}
 else {const e=append(root,kind==='track'?'trk':'rte');append(e,'name',name);append(e,'desc','Percorso indicativo / bozza Lady Lola. Navigabilità non certificata.');const target=kind==='track'?append(e,'trkseg'):e;for(const [lat,lon] of points)coord(target,kind==='track'?'trkpt':'rtept',lat,lon);}
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc);
}
function download(body,name){const url=URL.createObjectURL(new Blob([body],{type:'application/gpx+xml'})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);}
async function fileGPX(f){if(!f||f.size>2000000)throw Error('Seleziona un GPX di massimo 2 MB.');return parseGPX(await f.text());}
function block(id,html,where){const el=document.createElement('div');el.id=id;el.className='ll540-panel';el.innerHTML=html;where.after(el);return el;}
function init(){
 if(!$('ll27GpsStatus')||$('ll540Gps'))return;
 block('ll540Gps', '<h3>Strumenti di navigazione</h3><div class="ll540-readouts"><div><strong id="ll540Sog">—</strong><small>Velocità GPS · kn</small></div><div><strong id="ll540Cog">—</strong><small>COG · ° vero</small></div><div><strong id="ll540Acc">—</strong><small>Precisione · m</small></div></div><p id="ll540Fix" class="muted">GPS inattivo.</p><details><summary>Controllo deriva all’ancora</summary><label for="ll540Radius">Raggio dal punto GPS di attivazione (m)</label><input id="ll540Radius" type="number" min="15" max="500" step="1" value="50"><div class="ll540-actions"><button type="button" id="ll540Arm" disabled>Attiva controllo</button><button type="button" id="ll540Disarm" disabled>Disattiva</button></div><p id="ll540Anchor" role="status" aria-live="polite">Controllo inattivo.</p><small>Solo avviso visivo con app aperta e GPS attivo. Il punto iniziale è la posizione della barca, non dell’ancora. Non funziona in background e non sostituisce la guardia all’ancora.</small></details>', $('ll27GpsStatus'));
 let fix=null,anchor=null,radius=50,interrupted=false;
 function refresh(){
  const ok=!document.hidden&&fresh(fix),acc=ok&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0; 
  text($('ll540Sog'),ok&&Number.isFinite(fix.gpsKn)?fix.gpsKn.toFixed(1):'—');
  text($('ll540Cog'),ok&&Number.isFinite(fix.heading)&&fix.gpsKn>=0.5?Math.floor(fix.heading)+'°':'—');
  text($('ll540Acc'),acc?Math.round(fix.accuracy):'—');
  text($('ll540Fix'),ok?'Fix GPS · '+new Date(fix.time).toLocaleTimeString('it-IT'):'GPS inattivo o posizione non recente (oltre 15 s).');
  $('ll540Arm').disabled=!acc||fix.accuracy>25||!!anchor;
  $('ll540Disarm').disabled=!anchor;$('ll540Radius').disabled=!!anchor;
  let message='Controllo inattivo.',state='idle';
  if(anchor){if(!acc)interrupted=true;if(interrupted||!acc){message='ATTENZIONE: monitoraggio interrotto o GPS non disponibile. Controlla la posizione; disattiva e riattiva per riprendere.';state='alert';}
   else{const v=drift(anchor,fix,radius);state=v.state;message=(state==='alert'?'ALLARME: fuori raggio.':state==='caution'?'ATTENZIONE: possibile superamento del raggio.':'Entro il raggio impostato.')+' Distanza '+Math.round(v.d)+' m · raggio '+radius+' m.';}}
  const status=$('ll540Anchor');status.dataset.state=state;if(status.textContent!==message)text(status,message);
 }
 window.addEventListener('ll28-position',e=>{
  const next=e.detail,now=Date.now();
  // Check continuity before a new callback can conceal an expired fix.
  if(anchor&&(!fresh(fix,now)||document.hidden))interrupted=true;
  const usable=fresh(next,now)&&Number.isFinite(next.accuracy)&&next.accuracy>=0&&!document.hidden;
  if(!usable){fix=null;if(anchor)interrupted=true;refresh();return;}
  if(fix&&next.time<=fix.time){refresh();return;}
  if(anchor&&fix&&!fresh(fix,next.time))interrupted=true;
  fix=next;refresh();
 });
 window.addEventListener('ll540-gps-stop',()=>{fix=null;if(anchor)interrupted=true;refresh();});
 window.addEventListener('ll540-gps-error',()=>{fix=null;if(anchor)interrupted=true;refresh();});
 document.addEventListener('visibilitychange',()=>{if(anchor&&document.hidden)interrupted=true;if(document.hidden)fix=null;refresh();});
 $('ll540Arm').onclick=()=>{const r=Number($('ll540Radius').value);if(!fresh(fix)||document.hidden||!Number.isFinite(fix.accuracy)||fix.accuracy<0||fix.accuracy>25)return;if(!Number.isInteger(r)||r<15||r>500||r<=fix.accuracy){text($('ll540Anchor'),'Scegli un raggio da 15 a 500 m, maggiore della precisione GPS.');return;}radius=r;anchor={...fix};interrupted=false;refresh();};
 $('ll540Disarm').onclick=()=>{anchor=null;interrupted=false;refresh();};
 setInterval(refresh,2000);refresh();
 const save=$('ll490save');if(save){
 block('ll540Route','<h3>Scambio rotte GPX</h3><p class="muted">Per Orca, Garmin e altre app compatibili. Esporta la bozza o il percorso indicativo calcolato (sola andata). Il GPX non certifica la navigabilità.</p><div class="ll540-actions"><button type="button" id="ll540ExportRoute">Esporta bozza · GPX</button><button type="button" id="ll540ExportTrack">Esporta percorso · GPX</button><button type="button" id="ll540RouteOpen">Importa rotta GPX</button></div><input hidden type="file" id="ll540RouteFile" accept=".gpx,application/gpx+xml,application/xml,text/xml"><div id="ll540RouteChoice" hidden><label for="ll540RouteSelect">Itinerario nel file</label><select id="ll540RouteSelect"></select><button type="button" id="ll540ApplyRoute">Carica come bozza</button></div><p id="ll540RouteStatus" role="status" class="muted">Importazione: massimo 50 punti per itinerario, senza tagli automatici.</p>',save.closest('details')||save);
 const status=$('ll540RouteStatus'),report=t=>text(status,t);let routes=[];
 const exportRoute=(kind)=>{try{const p=window.ll540Planner?.snapshot();const points=kind==='track'?p?.path:p?.points;if(!points||points.length<2)throw Error(kind==='track'?'Attendi il calcolo del percorso indicativo.':'Aggiungi almeno due punti.');if(!confirm('Esportare '+points.length+' punti della sola andata? Non è una rotta certificata; verifica carte nautiche e ostacoli prima dell’uso.'))return;download(gpx(kind,p.name,points),kind==='track'?'Lady_Lola_percorso.gpx':'Lady_Lola_bozza.gpx');report('GPX generato.'+(points.length>300?' Orca potrebbe suddividerlo in più tratte.':''));}catch(e){report(e.message);}};
 $('ll540ExportRoute').onclick=()=>exportRoute('route');$('ll540ExportTrack').onclick=()=>exportRoute('track');$('ll540RouteOpen').onclick=()=>$('ll540RouteFile').click();
 $('ll540RouteFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;routes=[];$('ll540RouteChoice').hidden=true;try{routes=(await fileGPX(f)).routes;if(!routes.length)throw Error('Nessuna rotta o traccia con almeno due punti.');const sel=$('ll540RouteSelect');sel.replaceChildren();routes.forEach((v,i)=>{const o=new Option(v.name+' · '+v.points.length+' punti'+(v.points.length>50?' (oltre limite)':''),String(i));o.disabled=v.points.length>50;sel.add(o);});const idx=routes.findIndex(v=>v.points.length<=50);if(idx<0)throw Error('Tutti gli itinerari superano 50 punti. Suddividili in tratte prima dell’importazione.');sel.value=String(idx);$('ll540RouteChoice').hidden=false;report('Seleziona una rotta o un segmento. Il file originale resta invariato.');}catch(err){report(err.message);}finally{e.target.value='';}};
 $('ll540ApplyRoute').onclick=()=>{try{const entry=routes[Number($('ll540RouteSelect').value)];if(!entry||entry.points.length>50)throw Error('Seleziona un itinerario valido.');if(!confirm('Caricare '+entry.name+' come bozza? Sostituisce solo la rotta aperta, non quelle salvate.'))return;window.ll540Planner.importDraft(entry);$('ll540RouteChoice').hidden=true;report('Bozza GPX caricata. Verifica rotta, meteo e carburante.');}catch(e){report(e.message);}};
 }
 const poi=$('ll28Export');if(poi){
 block('ll540Spots','<h3>Punti GPX</h3><p class="muted">Scambia punti pesca, porti e ormeggi con strumenti compatibili GPX. Il backup JSON conserva tutti i dettagli.</p><div class="ll540-actions"><button type="button" id="ll540SpotExport">Esporta punti GPX</button><button type="button" id="ll540SpotOpen">Importa punti GPX</button></div><input hidden type="file" id="ll540SpotFile" accept=".gpx,application/gpx+xml,application/xml,text/xml"><p id="ll540SpotStatus" class="muted" role="status"></p>',poi.parentElement);
 const report=t=>text($('ll540SpotStatus'),t);
 $('ll540SpotExport').onclick=()=>{try{const points=window.ll540POI.snapshot();if(!points.length)throw Error('Nessun punto salvato.');download(gpx('spots','Lady Lola',points),'Lady_Lola_punti.gpx');report(points.length+' punti GPX esportati.');}catch(e){report(e.message);}};
 $('ll540SpotOpen').onclick=()=>$('ll540SpotFile').click();
 $('ll540SpotFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const {spots}=await fileGPX(f);if(!spots.length)throw Error('Nessun waypoint nel file.');if(!confirm('Importare '+spots.length+' punti? I punti esistenti restano invariati; coordinate coincidenti saranno saltate.'))return;const count=window.ll540POI.importPoints(spots);report(count+' aggiunti · '+(spots.length-count)+' duplicati saltati.');}catch(err){report(err.message);}finally{e.target.value='';}};
 }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();