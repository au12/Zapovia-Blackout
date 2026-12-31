import { chromium } from '/home/claude/zapovia-blackout/game/node_modules/playwright-core/index.mjs';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:960,height:540}}); p.on('pageerror',e=>console.log('ERR',e.message));
await p.addInitScript(()=>{let g;const q=[];window.__dts=q;Object.defineProperty(window,'__game',{get:()=>g,set:v=>{g=v;const f=v.frame.bind(v);v.frame=d=>{if(q.length<12)q.push(+d.toFixed(3));f(d)}}})});await p.goto(process.argv[2]); await p.waitForFunction(()=>window.__game?.ctx?.state.phase==='title',null,{timeout:150000});
console.log('frame times',await p.evaluate(()=>window.__dts)); const out=await p.evaluate(()=>{const g=window.__game,c=g.ctx; g.actions.start();
 const key=(t,code)=>dispatchEvent(new KeyboardEvent(t,{code,bubbles:true})); const n=k=>{for(let i=0;i<k;i++)g.step()};
 n(30); for(let i=0;i<6;i++){const k=i%2?'KeyD':'KeyA'; key('keydown',k); n(30); key('keyup',k); n(24);} for(const x of c.npc.list()) x.visible=true; g.frame(0.0001);
 const cam=c.render.camera, big=[]; c.render.scene.updateMatrixWorld(true); const V=cam.position.constructor;
 c.render.scene.traverse(o=>{ if(!o.isMesh||!o.visible) return; let q=o; while(q){if(!q.visible)return; q=q.parent}
  const pos=o.geometry.attributes.position; if(!pos) return; let near=1e9,far=0; const v=new V(); const st=Math.max(1,Math.floor(pos.count/3000));
  for(let i=0;i<pos.count;i+=st){ if(o.isSkinnedMesh) o.getVertexPosition(i,v); else v.fromBufferAttribute(pos,i); v.applyMatrix4(o.matrixWorld); const d=v.distanceTo(cam.position); near=Math.min(near,d); far=Math.max(far,v.length()); }
  if(near<0.9||far>12) big.push([o.name||o.parent?.name||'?',o.isSkinnedMesh?'skin':'',+near.toFixed(2),+far.toFixed(1),o.material?.name]) });
 return {cam:cam.position.toArray().map(x=>+x.toFixed(2)),pel:c.hero.pelvis().map(x=>+x.toFixed(2)),npc:c.npc.list().map(x=>[x.id,x.visible,x.pos.map(v=>+v.toFixed(1)),x.action]),near:big.sort((a,b)=>a[2]-b[2]).slice(0,25)}});
console.log(JSON.stringify(out,null,0)); await p.waitForTimeout(1500); await p.screenshot({path:process.argv[3]||'/home/claude/zb/orc/block.png'}); await b.close(); const bad=out.near.filter(x=>x[3]>12); if(bad.length){console.log('EXPLODED MESH',JSON.stringify(bad)); process.exit(3)} console.log('meshes ok');
