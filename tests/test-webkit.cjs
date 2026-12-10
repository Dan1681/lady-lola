const assert=require('node:assert/strict');
const pw=require('playwright');
const base=process.env.LADY_LOLA_TEST_URL||'http://127.0.0.1:8137';
(async()=>{
const browser=await pw.webkit.launch();
try{
const ctx=await browser.newContext({...pw.devices['iPhone 13'],ignoreHTTPSErrors:true,timezoneId:'Europe/Rome'});
const page=await ctx.newPage(),errors=[];
let sample={w:13,g:15,h:null,code:95};
page.on('pageerror',e=>errors.push(String(e)));
const locNow=(v,tz)=>new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(v).replace(' ','T');
await page.route(/https:\/\/(?:api|marine-api)\.open-meteo\.com\//,r=>{
 const u=new URL(r.request().url()),q=u.searchParams,tz=q.get('timezone')==='GMT'?'UTC':'Europe/Rome';
 const d=new Date();d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-1);
 const time=Array.from({length:216},(_,i)=>locNow(new Date(+d+i*3600000),tz));
 const w=q.get('wind_speed_unit')==='kmh'?sample.w/0.5399568:sample.w,g=q.get('wind_speed_unit')==='kmh'?sample.g/0.5399568:sample.g;
 const values={wind_speed_10m:w,wind_gusts_10m:g,wind_direction_10m:300,weather_code:sample.code,visibility:12000,precipitation:0,wave_height:sample.h,wave_direction:315,temperature_2m:18,sea_surface_temperature:19,cloud_cover:20,precipitation_probability:0,uv_index:1};
 const hourly={time};
 for(const k of (q.get('hourly')||'').split(','))if(k)hourly[k]=time.map(()=>values[k]??null);
 const days=[...new Set(time.map(t=>t.slice(0,10)))];
 return r.fulfill({json:{latitude:Number(q.get('latitude')),longitude:Number(q.get('longitude')),timezone:tz,hourly,daily:{time:days,sunrise:days.map(t=>t+'T06:00'),sunset:days.map(t=>t+'T21:00')}}});
});
await page.route(/tile\.openstreetmap|tiles\.openseamap|ows\.emodnet-bathymetry/,r=>r.fulfill({status:204}));
await page.goto(base+'/',{waitUntil:'domcontentloaded'});
assert.match(await page.title(),/17B\.4\.13/);
const manifest=await page.request.get(base+'/manifest.webmanifest');
assert.equal((await manifest.json()).display,'standalone');
assert.ok((await page.request.get(base+'/icons/lady-lola-180.png')).ok());
const text=async(sel,re)=>page.waitForFunction(([s,p])=>new RegExp(p).test(document.querySelector(s)?.textContent||''),[sel,re.source],{timeout:28000});
await page.locator('#ll17Day').selectOption({value:'1'});
await text('#ll17Selected .ll17-verdict',/NON ESCO/);
await text('#ll17Selected',/Temporali previsti.*Dati essenziali mancanti/);
await page.evaluate(()=>localStorage.setItem('lady_lola_routes_v1',JSON.stringify([{name:'Fuori costa',pts:[[39.11,9.43],[39.11,9.48]],stop:'0'}])));
await page.reload({waitUntil:'domcontentloaded'});
await page.locator('#menu [data-page="planner"]').click();
const detail=page.locator('details:has(#ll490saved) > summary').last();
if(!await page.locator('#ll490saved').isVisible())await detail.click();
await page.locator('#ll490saved').selectOption({label:'Fuori costa'});
await page.locator('#ll490load').click();
await text('#ll490result',/Percorso indicativo EMODnet/);
await page.locator('#ll490wxRun').click();
await text('#ll490wxResult h3',/NON ESCO/);
await text('#ll490wxResult',/Temporali previsti.*Dati essenziali mancanti/);
if(!await page.locator('#pAnalyze').isVisible()){
 const d=page.locator('details:has(#pAnalyze) > summary').last();if(await d.count())await d.click();
}
await page.locator('#pDay').selectOption('1');
await page.locator('#pAnalyze').click();
await text('#pResults',/NON ESCO.*Temporali previsti.*Dati essenziali mancanti/);
await page.evaluate(()=>window.dispatchEvent(new Event('ll416-settings-changed')));
await text('#pResults',/Soglie cambiate/);
await text('#ll490wxResult',/Avvia il controllo meteo/);
sample={w:4,g:6,h:.1,code:0};
await page.locator('#pAnalyze').click();
await text('#pResults',/ATTENZIONE.*Solo gli estremi/);
assert.doesNotMatch(await page.locator('#pResults').innerText(),/NON ESCO|METEO ENTRO SOGLIE/);
assert.deepEqual(errors,[]);
console.log('WebKit: manifest/icona, Advisor e rotta con avviso noto preservato, confronto due punti, invalidazione dopo nuove soglie OK.');
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
