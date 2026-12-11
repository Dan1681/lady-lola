const assert=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const repo=process.argv[3]||'.';
const tag=(id,end='</script>')=>{let i=html.indexOf('>',html.indexOf('id="'+id+'"'))+1;return html.slice(i,html.indexOf(end,i));};
const data=tag('ll-regional-coast'), meta=JSON.parse(fs.readFileSync(repo+'/contours.json','utf8'));
const depth=fs.readFileSync(repo+'/bathymetry.bin');
const coast={window:{},document:{getElementById:()=>({textContent:data})}};
vm.runInNewContext(tag('ll-coast-engine'),coast);
const {check}=coast.window.llCoast;
const i=html.indexOf('async function planRoute(){'),j=html.indexOf('async function routeWX(){',i);
const planner=html.slice(i,j);
async function run(pts,probe,adjust){
  const c={pts,planEpoch:0,planController:null,AbortController,setTimeout,clearTimeout,planKey:JSON.stringify(pts),planned:null,planStatus:'',render(){},paintRoute(){},window:{...coast.window,llSardegnaCoast:probe?{inspect:probe}:undefined},gridMeta:meta,gridView:new DataView(depth.buffer,depth.byteOffset,depth.byteLength)};
  if(adjust)adjust(c);await vm.runInNewContext(planner+'\nplanRoute()',c);return {route:c.planned,status:c.planStatus};
}
(async()=>{
  const sea=[[39.11,9.43],[39.11,9.48]];
  const wet=([lon,lat])=>{
    const x=Math.round((lon-meta.x)/meta.dx),y=Math.round((lat-meta.y)/meta.dy);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const d=depth.readUInt16LE(2*((y+i)*meta.nx+x+j));if(d===65535||d<30)return false;
    }
    return true;
  };
  const across=[[39.13,9.41],[39.13,9.46]];
  let example;
  for(let lat=39.12;lat<39.17&&!example;lat+=.002)for(let l=9.39;l<9.44&&!example;l+=.004)for(let r=9.45;r<9.51&&!example;r+=.004){
    const a=[l,lat],b=[r,lat];if(wet(a)&&wet(b)&&check(a,b)==='crossing'){
      const path=await run([[lat,l],[lat,r]]);
      if(path.route?.length>2)example={a,b,path};
    }
  }
  assert.ok(example,'detour with both endpoints in usable bathymetric cells');
  for(let k=1;k<example.path.route.length;k++)assert.notEqual(check([...example.path.route[k-1]].reverse(),[...example.path.route[k]].reverse()),'crossing');
  console.log('Aggiramento con punti in mare:',example.a,example.b,'punti:',example.path.route.length);
  let a=await run(sea);assert.equal(a.route?.length,2,a.status);
  let b=await run(across);
  console.log('Tratto al largo:',a.status,'punti:',a.route.length);
  console.log('Attraversamento diretto:',b.status,'punti:',b.route?.length||0);
  assert.notEqual(b.route?.length,2);
  if(b.route)for(let k=1;k<b.route.length;k++)assert.notEqual(check([...b.route[k-1]].reverse(),[...b.route[k]].reverse()),'crossing');
  // Waypoint in a built-up area over Selargius: must never get a planned result.
  let c=await run([[39.255,9.163],[39.11,9.43]]);
  assert.equal(c.route,null,c.status);assert.match(c.status,/NON VERIFICATA/);
  // The regional gate must reject a bathymetry candidate even when the cells allow it.
  for(const [state,p,pattern] of [['crossing',true,/interseca la costa/],['unknown',false,/incompleto/]]){
    const denied=await run(sea,async legs=>legs.map(()=>({state,partial:p})));
    assert.equal(denied.route,null);
    assert.match(denied.status,pattern);
  }
  const stale=await run(sea,async legs=>legs.map(()=>({state:'no-line-intersection'})),ctx=>{
    ctx.window.llSardegnaCoast.inspect=async legs=>{ctx.planEpoch++;return legs.map(()=>({state:'no-line-intersection'}));};
  });
  assert.equal(stale.route,null,'A late result cannot restore a previous route');
  const approxSW=[[38.91,8.96],[39.34,8.33]];
  const region=await require('./test-coast-region.cjs').setup();
  for(const [label,pair] of [
    ['Ovest – Capo Caccia',[[40.585,8.135],[40.585,8.20]]],
    ['Nord – Asinara',[[41.09,8.26],[41.09,8.49]]],
    ['Est – Tavolara',[[40.932,9.706],[40.884,9.706]]]
  ]){
    const checks=await region.inspect([pair.map(([y,x])=>[x,y])]);
    const q=await run(pair,(legs,signal)=>region.inspect(legs,signal));
    assert.equal(checks[0].state,'crossing', label+' diretta');
    assert.ok(q.route?.length>2,label+': '+q.status);
    const legs=q.route.slice(1).map((b,i)=>[[q.route[i][1],q.route[i][0]],[b[1],b[0]]]);
    const verified=await region.inspect(legs);
    assert.ok(verified.every(c=>c.state==='no-line-intersection'&&!c.partial),label+' aggiramento');
    console.log(label,checks[0].state,q.status,q.route.length,'punti');
  }
  const sw=await run(approxSW,(legs,signal)=>region.inspect(legs,signal));
  assert.ok(sw.route?.length>2,'Southwest peninsula: must actually detour with regional coast '+sw.status);
  const reverse=await run([...approxSW].reverse(),(legs,signal)=>region.inspect(legs,signal));
  assert.ok(reverse.route?.length>2,'Southwest peninsula return: '+reverse.status);
  console.log('Caso sud-ovest (punti approssimati):',sw.status,sw.route?.length||0,'punti');
  // Exercise the real map-rendering branch with selectors stubbed, to inspect draw calls.
  const begin=html.indexOf('function render(){const k=JSON.stringify(pts);');
  const end=html.indexOf("const [v,c,f,r]=fields.map",begin);
  assert.ok(begin>0&&end>begin);
  function drawn(planned){
    let lines=0;
    const element=()=>({replaceChildren(){},append(){},setAttribute(){}});
    const globals={pts:approxSW,planKey:JSON.stringify(approxSW),planned,planStatus:'',document:{createElement:element},
      $:element,routeLine:null,autoTimer:null,invalidateWX(){},invalidateSafety(){},clearTimeout(){},setTimeout(){},runSafety(){},
      layer:{clearLayers(){}},L:{divIcon(){},polyline(){lines++;return {addTo(){return this;}}},marker(){return {addTo(){return this;},on(){}}}}};
    vm.runInNewContext(html.slice(begin,end)+'} render();',globals);
    return lines;
  }
  assert.equal(drawn(null),0,'Pending/blocked route must show markers only, never a fallback line');
  assert.equal(drawn(sea),2,'Displayed route has outline and dashed overlay');
  console.log('Punto interno:',c.status);
})().catch(e=>{console.error(e);process.exitCode=1;});
