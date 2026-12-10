const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const page = fs.readFileSync(process.argv[2] || 'index.html', 'utf8');
const start = page.indexOf('function cross(a,b,c,d){', page.indexOf('let safetySeq='));
const stop = page.indexOf("document.getElementById('ll496run').onclick", start);
assert.ok(start > 0 && stop > start, 'Blocco sicurezza Pianifica');
const code = page.slice(start, stop);
const propsA = {CODICE:'EUAP0953', TOPONIMO:'Secca di Santa Caterina', ZONA:'A'};
// Carta dell'ente, vertici H, J e K (gradi e minuti decimali); lon, lat.
// https://www.ampcapocarbonara.it/uploads/pdf/zonazione_2012.pdf
const d = (degrees, minutes) => degrees + minutes / 60;
const H = [d(9,29.67),d(39,5.23)], J = [d(9,29.67),d(39,5.06)], K = [d(9,29.98),d(39,5.06)];
const south = [9.4938,39.0852], east = [9.501,39.0852];
const feature = (properties, type, coordinates) => ({type:'Feature',properties,geometry:{type,coordinates}});
const zoneA = feature(propsA, 'Polygon', [[H,J,K,H]]);
const collection = (...features) => ({type:'FeatureCollection',features});
function box(x1,y1,x2,y2){ return [[x1,y1],[x2,y1],[x2,y2],[x1,y2],[x1,y1]]; }
function makeNode(){return {textContent:'',children:[],append(...items){this.children.push(...items);},replaceChildren(){this.children=[];this.textContent='';}};}
function rendered(n){return [n.textContent,...n.children.map(rendered)].join(' ');}
async function check(path, data) {
  const view = {seq:0, state:null};
  const globals = {
    safetySeq:0, safetyAbort:null, AbortController, setTimeout, clearTimeout, URLSearchParams,
    planned:path.map(p=>[p[1],p[0]]), pts:[], gridMeta:null, gridView:null,
    out:makeNode(), summary:makeNode(), document:{createElement:makeNode},
    paintRoute:s=>{view.state=s;}, window:{llCoast:{check:()=> 'no-line-intersection'}},
    fetch:async url=>{
      assert.match(url,/sardegnasira.*MapServer\/289\/query/);
      if (data instanceof Error) throw data;
      return {ok:true,json:async()=>data};
    }
  };
  await vm.runInNewContext(code+'\ncheckSafety()', globals);
  return {...view,text:rendered(globals.out),visible:globals.out.children.map(x=>x.textContent).join(' '),summary:globals.summary.textContent};
}
(async()=>{
  const direct = await check([south,east], collection(zoneA));
  assert.equal(direct.state,'danger');
  assert.match(direct.visible,/Santa Caterina.*zona A/i);
  assert.match(direct.summary,/NON ESCO/);
  const partial = await check([south,east], {...collection(zoneA),exceededTransferLimit:true});
  assert.equal(partial.state,'danger','Una risposta parziale non deve sopprimere una zona A identificata');
  assert.match(partial.text,/DATI INSUFFICIENTI/);
  assert.match(partial.text,/Santa Caterina/);
  const malformed = await check([south,east], collection({geometry:{type:'Polygon',coordinates:[]}},zoneA));
  assert.equal(malformed.state,'danger');
  assert.match(malformed.text,/DATI INSUFFICIENTI/);
  const unknownZone = await check([south,east], collection({...zoneA,properties:{...propsA,ZONA:'?'}}));
  assert.match(unknownZone.text,/DATI INSUFFICIENTI/);
  assert.doesNotMatch(unknownZone.text,/nessuna intersezione/);
  const acrossTwo = [south,east,south];
  const duplicate = await check(acrossTwo, collection(zoneA,zoneA));
  assert.equal((duplicate.text.match(/Santa Caterina/g)||[]).length,1);
  assert.match(duplicate.text,/tratti 1, 2/);
  const propsB = {CODICE:'TEST-B',TOPONIMO:'Zona con foro',ZONA:'B'};
  const outer = box(9.4,39.0,9.5,39.1), hole = box(9.42,39.02,9.48,39.08);
  const multi = feature(propsB,'MultiPolygon',[[outer,hole],[box(9.54,39.03,9.57,39.06)]]);
  const inHole = await check([[9.43,39.05],[9.47,39.05]],collection(multi));
  assert.match(inHole.text,/nessuna intersezione rilevata/);
  assert.equal(inHole.state,'unknown');
  const tangent = await check([[9.43,39.02],[9.47,39.02]],collection(multi));
  assert.match(tangent.text,/zona B/);
  assert.equal(tangent.state,'unknown');
  assert.match((await check([[9.545,39.04],[9.56,39.04]],collection(multi))).text,/zona B/);
  const unavailable = await check([south,east],new Error('rete fuori servizio'));
  assert.equal(unavailable.state,'unknown');
  assert.match(unavailable.text,/DATI INSUFFICIENTI/);
  if (process.argv[3]) {
    const live = JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
    for (const [label, path, expected, state] of [
      ['Santa Caterina, traversata', [south,east], /CATERINA.*zona A/i,'danger'],
      ['Santa Caterina, percorso interamente in A', [[9.4954,39.085],[9.4964,39.085]], /CATERINA.*zona A/i,'danger'],
      ['Santa Caterina, solo zona B', [[9.4998,39.083],[9.502,39.083]], /CATERINA.*zona B/i,'unknown'],
      ['Al largo, fuori dal perimetro', [[9.39,39.07],[9.40,39.07]], /nessuna intersezione/i,'unknown'],
      ['Variglioni di Serpentara, traversata', [[9.598,39.147],[9.603,39.147]], /SERPENTARA.*zona A/i,'danger'],
    ]) {
      const result = await check(path,live);
      assert.match(result.text,expected,label);
      assert.equal(result.state,state,label);
      assert.doesNotMatch(result.text,/AMP: DATI INSUFFICIENTI/,label);
      console.log('SIRA',label,'OK');
    }
  }
  console.log('AMP: intersezioni, casi limite e risposta incompleta OK');
})().catch(err=>{console.error(err);process.exitCode=1;});
