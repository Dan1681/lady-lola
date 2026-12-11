const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const page=fs.readFileSync(process.argv[2]||'index.html','utf8');
const policy=page.match(/<script id="ll-weather-policy">([^]*?)<\/script>/)[1];
const verdictStart=page.indexOf('function verdict(w,g,h,weatherRows,waveRows)');
const verdictEnd=page.indexOf('function nearest(',verdictStart);
const slotStart=page.lastIndexOf('function homeHourlySlots(',verdictStart);
const loadStart=page.indexOf('async function load(lat,lon,name){',verdictEnd);
const loadEnd=page.indexOf('function setup()',loadStart);
const blocks=(slotStart<0?'':page.slice(slotStart,verdictStart))+page.slice(verdictStart,verdictEnd)+page.slice(loadStart,loadEnd);
const h=3600000, now=Date.parse('2026-12-11T09:34:00Z'), hour=Math.floor(now/h)*h;
const labels=Array.from({length:7},(_,i)=>new Date(hour+(i+1)*h).toISOString().slice(0,16));
class FixedDate extends Date {static now(){return now;}constructor(...args){super(...(args.length?args:[now]));}}
function records(times,fields){return {hourly:{time:times,...Object.fromEntries(Object.entries(fields).map(([field,value])=>[field,times.map((_,i)=>typeof value==='function'?value(i):value)]))}};}
const wind=(times=labels,changes={})=>records(times,{wind_speed_10m:7,wind_gusts_10m:11,temperature_2m:15,wind_direction_10m:35,weather_code:0,cloud_cover:3,precipitation_probability:0,precipitation:0,uv_index:0,visibility:20000,...changes});
const marine=(times=labels,wave_height=.16)=>records(times,{wave_height,wave_direction:60,sea_surface_temperature:15});
async function load(w,m){
 const dom={};const node=id=>dom[id]??={textContent:'',style:{},dataset:{},querySelector:k=>node(id+'/'+k)};
 const ctx=vm.createContext({window:{dispatchEvent(){}},CustomEvent:class {},URL,URLSearchParams,AbortController,Date:FixedDate,
      abort:null,request:0,setTimeout,clearTimeout,$:node,setText:(id,v)=>{node(id).textContent=v;},
      knots:v=>v==null?NaN:Number(v)*0.5399568,fmt:(v,n=1)=>v!=null&&Number.isFinite(Number(v))?Number(v).toFixed(n):'—',windRose:()=> 'NE',
      fetch:async url=>{const data=url.hostname.startsWith('marine-')?m:w;if(data instanceof Error)throw data;return {ok:true,json:async()=>data};}
    });
 vm.runInContext(policy,ctx);
 ctx.window.ll416Thresholds=()=>ctx.window.llWeatherPolicy.defaults;
 await vm.runInContext(blocks+'\nload(39.2,9.3,"Capitana")',ctx);
 return {dom,ctx,verdict:node('ll40Verdict/strong').textContent,alert:node('ll413Alerts').textContent,header:node('ll40Updated').textContent};
}
(async()=>{
 // Valid and extreme scenarios have matching independent representations.
 const calm=await load(wind(),marine());
 assert.match(calm.verdict,/ENTRO SOGLIE/);
 assert.equal(calm.dom.ll413Alerts.dataset.level,'ok');
 const waves=await load(wind(),marine(labels,.85));
 assert.equal(waves.verdict,'NON ESCO');
 assert.match(waves.alert,/Onde oltre la soglia/);
 assert.doesNotMatch(waves.alert,/Nessun superamento/);
 // Keep a detected storm despite a missing marine provider.
 const storm=await load(wind(labels,{weather_code:i=>i===2?95:0}),new Error('marine offline'));
 assert.equal(storm.verdict,'NON ESCO');
 assert.match(storm.alert,/Temporali previsti.*Alcuni dati mancanti/);
 assert.match(storm.dom.ll415Max.textContent,/Onde|onde/);
 const windyGap=await load(wind(labels.filter((_,i)=>i!==1),{wind_speed_10m:i=>i===3?32:7}),marine());
 assert.equal(windyGap.verdict,'NON ESCO');
 assert.match(windyGap.alert,/Vento oltre.*Alcuni dati mancanti/);
 // An old series or a first hour starting in the future cannot masquerade as "now".
 const noNow=await load(wind(labels.slice(1)),marine(['2026-12-10T00:00'],.1));
 assert.equal(noNow.verdict,'DATI INSUFFICIENTI');
 assert.match(noNow.header,/nessuna previsione per l’ora corrente/);
 assert.match(noNow.dom.ll415Now.textContent,/Vento — kn.*onde Hs — m/);
 const entirelyOld=await load(wind(['2026-12-11T00:00']),marine(['2026-12-11T00:00']));
 assert.match(entirelyOld.header,/nessuna previsione per l’ora corrente/);
 // Test DST: fall duplicate and spring jump, plus a UTC+1 local selection.
 const evaluate=(src)=>vm.runInContext(blocks+'\n'+src,calm.ctx);
 const fall=evaluate("homeHourlySlots(Date.parse('2026-10-25T00:39:00Z'),['2026-10-25T02:00','2026-10-25T02:00','2026-10-25T03:00'],[])");
 assert.deepEqual([...fall.windIndices].slice(0,3),[-1,-1,2]);
 const spring=evaluate("homeHourlySlots(Date.parse('2026-03-29T00:39:00Z'),['2026-03-29T01:00','2026-03-29T03:00'],[])");
 assert.deepEqual([...spring.windIndices].slice(0,2),[0,1]);
 console.log('Home: ora esatta, dati scaduti e lacune, mare forte, temporali con fonte assente, cambio ora: OK');
})().catch(err=>{console.error(err);process.exit(1);});
