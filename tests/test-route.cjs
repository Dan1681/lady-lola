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
async function run(pts){
  const c={pts,planKey:JSON.stringify(pts),planned:null,planStatus:'',render(){},paintRoute(){},window:coast.window,gridMeta:meta,gridView:new DataView(depth.buffer,depth.byteOffset,depth.byteLength)};
  await vm.runInNewContext(planner+'\nplanRoute()',c);return {route:c.planned,status:c.planStatus};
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
  console.log('Punto interno:',c.status);
})().catch(e=>{console.error(e);process.exitCode=1;});
