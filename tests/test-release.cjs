const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
for(const [_,attrs,script] of scripts) if(!/type=["']application\//.test(attrs)) new vm.Script(script);
const byId=id=>scripts.find(x=>x[1].includes('id="'+id+'"'))[2];
const payload=byId('ll-regional-coast');
const coast={window:{},document:{getElementById:()=>({textContent:payload})},fetch:()=>{throw Error('Overpass indisponibile')}};
vm.runInNewContext(byId('ll-coast-engine'),coast);
const {check,intersects}=coast.window.llCoast;
const from=[9.41,39.13], to=[9.46,39.13], offshoreA=[9.43,39.11], offshoreB=[9.48,39.11];
assert.equal(check(from,to),'crossing');
assert.equal(check(to,from),'crossing');
assert.equal(check(offshoreA,offshoreB),'no-line-intersection');
assert.equal(check([9.17,39.13],[9.20,39.13]),'unknown');
assert.equal(check([9.70,39.13],[9.75,39.13]),'unknown');
assert.equal(check([9.43,NaN],offshoreB),'unknown');
assert.equal(intersects([0,0],[1,1],[0,1],[1,0]),true);
assert.equal(intersects([0,0],[1,1],[1,0],[0,1]),true);
const fault={window:{},document:{getElementById:()=>({textContent:'{}'})}};
vm.runInNewContext(byId('ll-coast-engine'),fault);assert.equal(fault.window.llCoast.check(from,to),'unknown');
const values={llLogKind:'trip',llLogName:'Uscita di prova',llLogLiters:'12',llLogHours:'2',llLogMiles:'10',llLogNotes:'test'};
const els={};
function el(){return {textContent:'',value:'',children:[],handlers:{},disabled:false,
 append(...x){this.children.push(...x)},replaceChildren(){this.children=[];this.textContent=''},addEventListener(k,f){this.handlers[k]=f},
 reset(){for(const id of ['llLogName','llLogLiters','llLogHours','llLogMiles','llLogNotes'])els[id].value='';}
};}
const put=(kind,data)=>{els.llLogKind.value=kind;els.llLogKind.handlers.change();for(const [k,v] of Object.entries(data))logC.document.getElementById(k).value=v;els.llLogForm.handlers.submit({preventDefault(){}});};
let stored='',id=0;
const logC={document:{createElement:el,getElementById(k){if(!els[k])els[k]=Object.assign(el(),{value:values[k]||''});return els[k];}},localStorage:{getItem(){return stored},setItem(k,v){stored=v}},
 crypto:{randomUUID(){return 'simulated-id-'+ ++id}},confirm:()=>true};
function descend(node){return [node.textContent,...node.children.map(descend)].flat().join(' ');}
vm.runInNewContext(byId('ll-board-log'),logC);
put('trip',{llLogName:'Uscita di prova',llLogLiters:'12',llLogHours:'2',llLogMiles:'10'});
assert.match(descend(els.llLogEntries),/6 L\/h/);
assert.match(descend(els.llLogEntries),/1,2 L\/NM/);
put('fuel',{llLogName:'Rifornimento di prova',llLogLiters:''});
assert.equal(JSON.parse(stored).length,1);
put('fuel',{llLogName:'Rifornimento di prova',llLogLiters:'15'});
assert.equal(JSON.parse(stored).length,2);
assert.match(descend(els.llLogEntries),/15 L riforniti/);
put('expiry',{llLogName:'Scadenza di prova',llLogDate:'2024-01-01'});
assert.match(descend(els.llLogEntries),/Scaduta/);
assert.equal(JSON.parse(stored).length,3);
(async()=>{
 const baseline=JSON.parse(stored);
 await els.llLogImport.handlers.change({target:{files:[{size:999,text:async()=>JSON.stringify({version:1,entries:baseline})}]}});
 assert.equal(JSON.parse(stored).length,3);
 await els.llLogImport.handlers.change({target:{files:[{size:999,text:async()=>JSON.stringify({version:1,entries:[{...baseline[0],id:'simulated-new-99',date:'2026-02-31'}]})}]}});
 assert.equal(JSON.parse(stored).length,3);assert.match(els.llLogStatus.textContent,/non valido/);
 await els.llLogImport.handlers.change({target:{files:[{size:999,text:async()=>JSON.stringify({version:1,entries:[{...baseline[0],id:'simulated-new-99',name:'Importata'}]})}]}});
 assert.equal(JSON.parse(stored).length,4);assert.match(descend(els.llLogEntries),/Importata/);
 console.log('OK: '+scripts.length+' script, costa regionale senza Overpass, direzione, tracciato al largo, fuori copertura, dati mancanti; registro, consumi, scadenze e import.');
})().catch(e=>{console.error(e);process.exitCode=1});
