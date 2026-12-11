const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const page=fs.readFileSync(process.argv[2]||'index.html','utf8');
const policy=page.match(/<script id="ll-weather-policy">([^]*?)<\/script>/)[1];
const code=page.slice(page.indexOf('async function routeWX(){'),page.indexOf("$('wxRun').onclick=routeWX;"));
function node(tag='root'){
 let text='';
 return {tag,children:[],dataset:{},get textContent(){return text;},set textContent(v){text=v;this.children=[];},append(...a){this.children.push(...a);},replaceChildren(...a){text='';this.children=a;}};
}
function content(n){return [n.textContent,...n.children.map(content)].join(' ');}
const hour=3600000, start=Math.floor(Date.now()/hour)*hour+2*hour;
const time=Array.from({length:15},(_,i)=>new Date(start+i*hour).toISOString().slice(0,16));
async function go({back=true,stop=180,loss=false,storm=true,stormsOutbound=false,abort=false}={}){
 const events=[];
 const wx=node();
 const service={wind:5,gust:7,visibility:12000,height:.16,code:0};
 const vals={speed:{value:'20'},stop:{value:String(stop)},departure:{value:new Date(start).toISOString()},return:{checked:back}};
 const window={ll416Thresholds:()=>({windGood:8,windBad:12,gustGood:12,gustBad:17,waveGood:.3,waveBad:.5})};
 const ctx=vm.createContext({window,wx,pts:[[39,9.3],[39,9.35]],planned:[[39,9.3],[39,9.35]],nm:()=>4,$:k=>vals[k],wxGeneration:0,wxController:null,AbortController,URL,URLSearchParams,setTimeout,clearTimeout,
 document:{createElement:node},
 fetch:async (url,{signal})=>{
  const id=url.searchParams.get('models'),marine=url.hostname.startsWith('marine-');events.push(id);
  assert.equal(signal.aborted,false);
  if(abort)ctx.wxGeneration++;
  if(loss&&id==='ncep_gfswave016')throw Error('modello non disponibile');
  const arr=x=>time.map((_,i)=>typeof x==='function'?x(i):x);
  const wetStorm=i=>storm&&(stormsOutbound?i<2:i>=3);
  const d=marine?{wave_height:arr(i=>wetStorm(i)?.65:service.height),wave_direction:arr(100)}
                :{wind_speed_10m:arr(i=>wetStorm(i)?18:service.wind),wind_gusts_10m:arr(i=>wetStorm(i)?23:service.gust),wind_direction_10m:arr(80),weather_code:arr(i=>wetStorm(i)?95:service.code),visibility:arr(service.visibility),precipitation:arr(0)};
  return {ok:true,json:async()=>({hourly:{time,...d}})};
 }});
 vm.runInContext(policy,ctx);
 await vm.runInContext(code+'\nrouteWX()',ctx);
 return {wx,events};
}
const cards = wx => wx.children.find(n=>n.className==='ll-route-wx-grid')?.children||[];
(async()=>{
 const split=await go();
 assert.equal(cards(split.wx).length,2);
 const [out,ret]=cards(split.wx);
 assert.match(content(out),/Andata · Meteo entro soglie/);
 assert.match(content(ret),/Rientro · NON ESCO/);
 assert.match(content(ret),/Temporali previsti/);
 assert.match(content(ret),/Onde 0,65 m/);
 assert.match(content(ret),/Passaggio più critico stimato/);
 assert.match(content(split.wx),/Meteo del percorso: NON ESCO/);
 assert.equal(split.events.length,8,'stessi punti riusano previsioni con ore diverse');
 const rev=await go({stormsOutbound:true});
 assert.match(content(cards(rev.wx)[0]),/Andata · NON ESCO/);
 assert.match(content(cards(rev.wx)[1]),/Rientro · Meteo entro soglie/);
 const partial=await go({loss:true});
 assert.match(content(cards(partial.wx)[0]),/Andata · Dati insufficienti/);
 assert.match(content(cards(partial.wx)[1]),/Rientro · NON ESCO/);
 assert.match(content(cards(partial.wx)[1]),/Dati essenziali mancanti/);
 const one=await go({back:false});
 assert.equal(cards(one.wx).length,1);
 assert.match(content(one.wx),/Rientro non incluso/);
 assert.doesNotMatch(content(one.wx),/NON ESCO/);
 const stale=await go({abort:true});
 assert.equal(cards(stale.wx).length,0,'un’analisi superata non mostra schede');
 console.log('Pianifica: andata e rientro, peggioramento in entrambe le direzioni, modello mancante senza perdere NON ESCO, solo andata e risultato obsoleto: OK');
})().catch(err=>{console.error(err);process.exit(1);});
