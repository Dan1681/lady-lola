(() => {
  'use strict';
  const base = new URL('./coast-v1/', document.currentScript.src);
  const manifestHash = '1d59fddee56e7eaa5fd3040ed6fe7ed3938dd735a4ffa52eed0753afca231948';
  const UNIT = 1000000, WIDTH = 125000;
  const CROSS = 'crossing', CLEAR = 'no-line-intersection', UNKNOWN = 'unknown';
  const cache = new Map(), pending = new Map();
  let manifest, cacheBytes = 0;

  async function fetchVerified(fn) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try { return await fn(controller.signal); }
    catch { return null; }
    finally { clearTimeout(timeout); }
  }
  async function hash(bytes) {
    if (!window.crypto?.subtle) throw Error('Verifica integrità non disponibile');
    const digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest, v => v.toString(16).padStart(2, '0')).join('');
  }
  function loadManifest() {
    if (!manifest) manifest = fetchVerified(async signal => {
      const r = await fetch(new URL('index.json', base), {signal});
      if (!r.ok) return null;
      const bytes = await r.arrayBuffer();
      if (await hash(bytes) !== manifestHash) return null;
      return JSON.parse(new TextDecoder().decode(bytes));
    }).then(data => { if (!data) manifest = null; return data; });
    return manifest;
  }
  function loadTile(key, entry) {
    if (cache.has(key)) {
      const cached = cache.get(key);
      cache.delete(key); cache.set(key, cached);
      return cached;
    }
    if (!pending.has(key)) pending.set(key, fetchVerified(async signal => {
      const r = await fetch(new URL(key + '.bin.gz', base), {signal});
      if (!r.ok) return null;
      let bytes = await r.arrayBuffer();
      if (bytes.byteLength === entry.gzipBytes && bytes.byteLength >= 2 &&
          new DataView(bytes).getUint16(0) === 0x1f8b && typeof DecompressionStream === 'function') {
        bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }
      if (bytes.byteLength !== entry.bytes || await hash(bytes) !== entry.sha256) return null;
      const view = new DataView(bytes);
      while (cache.size && cacheBytes + view.byteLength > 12000000) {
        const first = cache.keys().next().value;
        cacheBytes -= cache.get(first).byteLength;
        cache.delete(first);
      }
      cache.set(key, view); cacheBytes += view.byteLength;
      return view;
    }).finally(() => pending.delete(key)));
    return pending.get(key);
  }

  function box(a, b) {
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  }
  // Test inclusivo della singola cella; comprende le linee sul bordo.
  function touches(a,b,region) {
    let first=0, last=1;
    for (let i=0;i<2;i++) {
      const start=a[i], delta=b[i]-start, low=region[i], high=region[i+2];
      if (!delta) { if (start<low||start>high) return false; continue; }
      const t0=(low-start)/delta, t1=(high-start)/delta;
      first=Math.max(first,Math.min(t0,t1)); last=Math.min(last,Math.max(t0,t1));
      if(first>last+1e-12)return false;
    }
    return true;
  }
  function collect(a,b,coverage) {
    if (![...a,...b].every(Number.isFinite) || a.length!==2 || b.length!==2) return null;
    const A=a.map(v=>v*UNIT), B=b.map(v=>v*UNIT), bounds=box(A,B);
    if (bounds[0]<=coverage[0]||bounds[1]<=coverage[1]||bounds[2]>=coverage[2]||bounds[3]>=coverage[3])return null;
    const keys=[];
    // Espandi il riquadro di un microunità per includere entrambe le celle adiacenti.
    for(let x=Math.floor((bounds[0]-1)/WIDTH);x<=Math.floor((bounds[2]+1)/WIDTH);x++)
      for(let y=Math.floor((bounds[1]-1)/WIDTH);y<=Math.floor((bounds[3]+1)/WIDTH);y++)
        if(touches(A,B,[x*WIDTH-1,y*WIDTH-1,(x+1)*WIDTH+1,(y+1)*WIDTH+1])) keys.push(x+'_'+y);
    return {a,b,bounds,keys};
  }
  function crosses(tile, segment, check) {
    const {a,b,bounds:[x0,y0,x1,y1]}=segment;
    for (let i=0;i<tile.byteLength;i+=16) {
      const x=tile.getInt32(i,true), y=tile.getInt32(i+4,true);
      const xx=tile.getInt32(i+8,true), yy=tile.getInt32(i+12,true);
      if ((x<x0-1&&xx<x0-1)||(y<y0-1&&yy<y0-1)||(x>x1+1&&xx>x1+1)||(y>y1+1&&yy>y1+1))continue;
      if(check(a,b,[x/UNIT,y/UNIT],[xx/UNIT,yy/UNIT])) return true;
    }
    return false;
  }
  async function inspect(segments, signal) {
    const legacy = window.llCoast;
    const m = await loadManifest();
    if (!m) return segments.map(([a,b])=>({state:legacy.check(a,b),source:'local'}));
    const work=segments.map(([a,b])=>collect(a,b,m.coverage));
    const keys=[...new Set(work.flatMap(s=>s?.keys||[]))].filter(key=>Object.hasOwn(m.tiles,key));
    const loaded=new Map();
    let next=0;
    async function worker() {
      while(!signal?.aborted && next<Math.min(keys.length,32)) {
        const key=keys[next++];
        loaded.set(key,await loadTile(key,m.tiles[key]));
      }
    }
    await Promise.all(Array.from({length:Math.min(4,keys.length)},worker));
    return work.map((s,i)=>{
      const complete=!!s && s.keys.every(k=>!Object.hasOwn(m.tiles,k)||loaded.get(k));
      if(s && s.keys.some(k=>loaded.get(k)&&crosses(loaded.get(k),s,legacy.intersects))) return {state:CROSS,source:'regional',partial:!complete};
      const state=legacy.check(...segments[i]);
      if(state===CROSS || (!complete && state===CLEAR)) return {state,source:'local'};
      if(complete) return {state:CLEAR,source:'regional'};
      return {state:UNKNOWN,source:'unknown'};
    });
  }
  window.llSardegnaCoast=Object.freeze({inspect});
})();
