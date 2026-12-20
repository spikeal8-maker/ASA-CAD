import type { Tile } from './catalog';
import { previewShape } from './Placement';

/** A single on-demand rotating preview shared between cards. */
let generation=0,stop:(()=>void)|undefined;
let shared:import('three').WebGLRenderer|undefined;
let timer:number|undefined,hover:number|undefined;
export function hoverTile(host:HTMLElement,tile:Tile){
  leaveTile();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  hover=window.setTimeout(()=>{if(host.isConnected&&host.matches(':hover'))void animateTile(host,tile);},85);
}
export function leaveTile(){
  generation++;clearTimeout(hover);
  stop?.();stop=undefined;
  clearTimeout(timer);
  timer=window.setTimeout(()=>{shared?.dispose();shared?.forceContextLoss();shared=undefined;},12000);
}
export async function animateTile(host:HTMLElement,tile:Tile,carry=false){
  leaveTile();clearTimeout(timer);
  const job=generation;
  const T=await import('three');
  if(job!==generation||!host.isConnected)return;
  const p={...tile.value};
  if(!carry&&p.kind==='box')p.width=p.height=p.length=22;
  if(!carry&&p.kind==='cylinder')p.width=p.height;
  if(!shared){
    try{shared=new T.WebGLRenderer({alpha:true,antialias:true});}catch{return;}
    shared.setSize(176,176,false);
  }
  const renderer=shared;
  const scene=new T.Scene();
  const g=previewShape(T,p).center();
  g.computeBoundingSphere();
  const d=g.boundingSphere!.radius*1.05;
  const eye=new T.OrthographicCamera(-d,d,d,-d,.1,500);
  eye.up.set(0,0,1);eye.position.set(53,-108,65);eye.lookAt(0,0,0);
  const light=new T.DirectionalLight(0xffffff,2.42);light.position.set(3,-6,8);
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:p.cut?'#a1aebe':tile.color,roughness:.68,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
  const edge=new T.LineSegments(new T.EdgesGeometry(g,24),new T.LineBasicMaterial({color:'#23334b'}));
  mesh.add(edge);scene.add(mesh,light,new T.HemisphereLight(0xffffff,0xb1c5e4,1.83));
  const canvas=renderer.domElement;
  canvas.className='a3-spin';host.appendChild(canvas);
  let current=0;
  const start=performance.now();
  let rendered=-Infinity;
  function draw(t:number){
    if(job!==generation)return;
    if(!host.isConnected){leaveTile();return;}
    if(t-rendered<31){current=requestAnimationFrame(draw);return;}
    rendered=t;
    mesh.rotation.z=carry?0:(t-start)*.0015;
    mesh.rotation.x=Math.sin(mesh.rotation.z)*.24;
    renderer.render(scene,eye);
    if(carry)return;
    current=requestAnimationFrame(draw);
  }
  stop=()=>{cancelAnimationFrame(current);canvas.remove();mesh.material.dispose();g.dispose();edge.geometry.dispose();edge.material.dispose();};
  draw(start);
}
