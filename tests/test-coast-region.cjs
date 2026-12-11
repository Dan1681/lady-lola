const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;
const {gunzipSync} = require('node:zlib');
const path = require('node:path');
const base = path.join(__dirname,'..');
const files = path.join(base,'data','coast-v1');
const request = [];
const cap = [[9.39,39.122],[9.45,39.122]];
const north = [[9.14,41.24],[9.20,41.24]];
const west = [[8.11,40.60],[8.29,40.60]];
const offshore = [[8.85,38.85],[9.15,38.85]];
const seam = [[8.25,40.53],[8.25,40.68]];
const outside = [[7.5,39.01],[7.6,39.02]];
const future = [[8.11,40.60],[8.40,40.60]];
const C='crossing', N='no-line-intersection', U='unknown';
let code, page;
async function setup({broken = new Set(), decoded = false, corrupt = false, tamper = false}={}) {
  if(!code) code=await fs.readFile(path.join(base,'data','coast-v1.js'),'utf8');
  if(!page) page=await fs.readFile(path.join(base,'index.html'),'utf8');
  const ctx=vm.createContext({
    window:{crypto},document:{currentScript:{src:'https://test.invalid/lady/data/coast-v1.js'},getElementById:()=>({textContent:page.match(/id="ll-regional-coast"[^>]*>([^<]*)/)[1]})},
    URL, TextDecoder, AbortController, setTimeout, clearTimeout, Blob, Response, DecompressionStream,
    fetch:async (url)=>{
      assert.equal(url.origin,'https://test.invalid');
      assert.match(url.pathname,/^\/lady\/data\/coast-v1\/[-\w.]+$/);
      const name=url.pathname.split('/').pop(); request.push(name);
      if(broken.has(name))return new Response('Not found',{status:404});
      let body=await fs.readFile(path.join(files,name));
      if(name.endsWith('.gz')){
        if(decoded||corrupt)body=gunzipSync(body);
        if(corrupt)body[5]^=1;
      }
      if(tamper&&name==='index.json')body=Buffer.from('{}');
      return new Response(body);
    }
  });
  vm.runInContext(page.match(/<script id="ll-coast-engine">([^]*?)<\/script>/)[1],ctx);
  vm.runInContext(code,ctx);
  return ctx.window.llSardegnaCoast;
}
const one=async (engine,p)=>JSON.parse(JSON.stringify((await engine.inspect([p]))[0]));
module.exports={setup};
if(require.main===module)(async()=>{
  code=await fs.readFile(path.join(base,'data','coast-v1.js'),'utf8');
  page=await fs.readFile(path.join(base,'index.html'),'utf8');
  const data=JSON.parse(await fs.readFile(path.join(files,'index.json')));
  const tileNames=(await fs.readdir(files)).filter(n=>n.endsWith('.gz'));
  assert.equal(tileNames.length,Object.keys(data.tiles).length);
  for(const name of tileNames){
    const key=name.replace('.bin.gz',''), zip=await fs.readFile(path.join(files,name));
    const raw=gunzipSync(zip);
    assert.equal(raw.length,data.tiles[key].bytes,name);
    assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',raw)).toString('hex'),data.tiles[key].sha256,name);
  }
  const main=await setup();
  assert.equal(request.length,0,'Nessuna richiesta all’apertura');
  assert.equal((await one(main,offshore)).state,N);
  assert.deepEqual(request,['index.json'],'Tratto senza costa: scarica solo l’indice');
  for(const [label,p,expected] of [['Capo Boi',cap,C],['Sud-ovest (punti approssimati)',[[8.96,38.91],[8.33,39.34]],C],['Nord',north,C],['Ovest',west,C],['Bordo tassello',seam,C],['Fuori area',outside,U]]){
    const r=await one(main,p);
    console.log(label,r);
    assert.equal(r.state,expected,label);
    if(expected===C)assert.equal(r.source,'regional',label);
  }
  assert.ok(request.length<26);
  assert.equal((await one(await setup({tamper:true}),cap)).source,'local');
  assert.equal((await one(await setup({tamper:true}),west)).state,U);
  assert.equal((await one(await setup({decoded:true}),west)).state,C);
  assert.equal((await one(await setup({decoded:true,corrupt:true}),west)).state,U);
  assert.equal((await one(await setup({broken:new Set(tileNames)}),west)).state,U);
  const mid=await setup({broken:new Set(['66_324.bin.gz'])});
  assert.deepEqual(await one(mid,future),{state:C,source:'regional',partial:true});
  // The actual Pianifica safety renderer: a detected coastline crossing remains
  // visible and critical when part of that same leg could not be checked.
  const safetyStart=page.indexOf('function cross(a,b,c,d){',page.indexOf('let safetySeq='));
  const safetyEnd=page.indexOf("document.getElementById('ll496run').onclick",safetyStart);
  function node(){return {textContent:'',children:[],append(...v){this.children.push(...v);},replaceChildren(){this.children=[];this.textContent='';}};}
  const safetyCtx={
    window:{llSardegnaCoast:mid,llCoast:{check:()=>U}},AbortController,setTimeout,clearTimeout,URLSearchParams,
    safetySeq:0,safetyAbort:null,gridMeta:null,gridView:null,planned:null,pts:future.map(([x,y])=>[y,x]),
    out:node(),summary:node(),paintRoute:s=>{safetyCtx.color=s;},document:{createElement:node},
    fetch:async url=>{
      assert.match(url,/sardegnasira/,'OSM non deve sostituire un avviso già verificato');
      return {ok:true,json:async()=>({type:'FeatureCollection',features:[]})};
    }
  };
  await vm.runInNewContext(page.slice(safetyStart,safetyEnd)+'\ncheckSafety()',safetyCtx);
  const output=safetyCtx.out.children.map(x=>x.textContent).join(' ');
  assert.match(output,/Costa: DATI INSUFFICIENTI nei tratti 1/);
  assert.match(output,/Intersezione con linea di costa: tratti 1/);
  assert.equal(safetyCtx.color,'danger');
  assert.match(safetyCtx.summary.textContent,/NON ESCO/);
  console.log('Costa sarda: integrità di tutti i tasselli, caricamento su richiesta, avvisi noti conservati con copertura parziale, gzip e fallback OK.');
})().catch(err=>{console.error(err);process.exit(1);});
