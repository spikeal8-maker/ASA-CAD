import React,{useRef,useState,useSyncExternalStore,useEffect} from 'react';
import {navigation,type Vec3} from './navigation';
import {toWorld,toLocal} from './CubeFrame';
import {ViewCubeMenu,type CubeSize} from './ViewCubeMenu';
const add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const mul=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=(a:Vec3):Vec3=>mul(a,1/(Math.hypot(...a)||1));
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const faces:Array<{id:string;label:string;n:Vec3;u:Vec3;v:Vec3;fill:string}>=[
 {id:'front',label:'Спереди',n:[0,-1,0],u:[1,0,0],v:[0,0,1],fill:'#e5e5e5'},
 {id:'back',label:'Сзади',n:[0,1,0],u:[-1,0,0],v:[0,0,1],fill:'#e5e5e5'},
 {id:'right',label:'Справа',n:[1,0,0],u:[0,1,0],v:[0,0,1],fill:'#d7d7d7'},
 {id:'left',label:'Слева',n:[-1,0,0],u:[0,-1,0],v:[0,0,1],fill:'#d7d7d7'},
 {id:'top',label:'Сверху',n:[0,0,1],u:[1,0,0],v:[0,1,0],fill:'#f7f7f7'},
 {id:'bottom',label:'Снизу',n:[0,0,-1],u:[1,0,0],v:[0,-1,0],fill:'#dedede'},
];
export const cubeDirections:Vec3[]=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z)cubeDirections.push([x,y,z]);
/** Short face captions (Fusion-style TOP/FRONT/RIGHT); full names stay in aria/title. */
const shortLabel:Record<string,string>={front:'ПЕРЕД',back:'ЗАД',right:'ПРАВО',left:'ЛЕВО',top:'ВЕРХ',bottom:'НИЗ'};
export function ViewCube({sketch=false,sketchNormal}:{sketch?:boolean;sketchNormal?:Vec3}){
 const view=useSyncExternalStore(navigation.subscribe,navigation.snapshot);
 const [menu,setMenu]=useState(false),[cubeSize,setCubeSize]=useState<CubeSize>('auto');
 const size={auto:132,tiny:92,small:108,normal:132,large:156}[cubeSize];
 const drag=useRef<{x:number;y:number;moved:boolean;direction:Vec3|null}|null>(null);
 const shell=useRef<HTMLDivElement>(null);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!shell.current?.contains(e.target as Node))setMenu(false);};const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(false);};document.addEventListener('pointerdown',close);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key);};},[]);
 const n=norm(add(view.position,mul(view.target,-1))),r=norm(cross(view.up,n)),u=norm(cross(n,r));
 const project=(p:Vec3):[number,number]=>[95+dot(p,r)*40,103-dot(p,u)*40];
 // Camera-relative key light (upper-left, toward the viewer): shading keeps a
 // graded luminance from any octant instead of clamping to one flat tone.
 const light=norm(add(add(mul(r,-.45),mul(u,.5)),mul(n,.75)));
 const shade=(worldNormal:Vec3)=>{
  const lit=Math.max(0,dot(worldNormal,light));
  return `hsl(210 4% ${Math.round(79+16*lit)}%)`;
 };
 const localN=toLocal(n,view.frame);
 const faceAligned=Math.max(...localN.map(Math.abs))>.9999;
 const adjacent=(side:'up'|'down'|'left'|'right')=>{const world=side==='up'?u:side==='down'?mul(u,-1):side==='left'?mul(r,-1):r;const v=toLocal(world,view.frame);const index=v.map(Math.abs).indexOf(Math.max(...v.map(Math.abs)));const d:[number,number,number]=[0,0,0];d[index]=Math.sign(v[index]);navigation.orientCube(d);};
 const pts=(ps:Vec3[])=>ps.map(p=>project(p).map(v=>v.toFixed(3)).join(',')).join(' ');
 const cuts=[-1,-.67,.67,1];

 return <div className={'live-viewcube'+(sketch?' live-sketch-cube':'')} ref={shell} style={sketch?undefined:{width:size}} data-testid="live-viewcube" data-sketch-mode={sketch?'sketch':''} data-camera-ready={view.ready} data-projection={view.projection} onContextMenu={e=>{e.preventDefault();e.stopPropagation();setMenu(true);}}>
  <svg viewBox="0 0 190 200" aria-label="Куб ориентации" onPointerDown={e=>{if(e.button!==0)return;const tile=(e.target as Element).closest('[data-cube-direction]');drag.current={x:e.clientX,y:e.clientY,moved:false,direction:tile?tile.getAttribute('data-cube-direction')!.split(',').map(Number) as [number,number,number]:null};e.currentTarget.setPointerCapture(e.pointerId);setMenu(false);e.preventDefault();}}
   onPointerMove={e=>{const d=drag.current;if(!d||sketch)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>2||d.moved){d.moved=true;navigation.orbit(dx,dy);d.x=e.clientX;d.y=e.clientY;}}}
   onPointerUp={e=>{const d=drag.current;drag.current=null;if(d&&!d.moved&&d.direction)navigation.orientCube(d.direction);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
   onPointerCancel={()=>{drag.current=null;}}>
   <ellipse cx="95" cy="160" rx="46" ry="7" fill="#555" opacity=".12"/>
   {faces.filter(f=>dot(toWorld(f.n,view.frame),n)>.00001).map(f=>{
    const vertex=(x:number,y:number)=>toWorld(add(f.n,add(mul(f.u,x),mul(f.v,y))),view.frame);
    const center=project(toWorld(f.n,view.frame)),fu=toWorld(f.u,view.frame),fv=toWorld(f.v,view.frame);const a=dot(fu,r),b=-dot(fu,u),c=-dot(fv,r),d=dot(fv,u);
    return <g key={f.id}><polygon points={pts([vertex(-1,-1),vertex(1,-1),vertex(1,1),vertex(-1,1)])} fill={shade(toWorld(f.n,view.frame))} stroke="#898989" strokeWidth="1.5" strokeLinejoin="round"/><polygon points={pts([vertex(-.86,-.86),vertex(.86,-.86),vertex(.86,.86),vertex(-.86,.86)])} fill="none" stroke="#ffffff" strokeWidth="1.7" opacity=".72" strokeLinejoin="round" pointerEvents="none"/>
     {[0,1,2].flatMap(i=>[0,1,2].map(j=>{
      const direction=add(f.n,add(mul(f.u,i-1),mul(f.v,j-1)));
      const label=i===1&&j===1?f.label:'Вид '+direction.join(',');
      return <polygon key={i+'-'+j} role="button" tabIndex={0} aria-label={label} data-cube-face={i===1&&j===1?f.id:undefined} data-cube-direction={direction.join(',')} className="live-cube-tile" points={pts([vertex(cuts[i],cuts[j]),vertex(cuts[i+1],cuts[j]),vertex(cuts[i+1],cuts[j+1]),vertex(cuts[i],cuts[j+1])])} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();navigation.orientCube(direction);}}}><title>{label}</title></polygon>;
     }))}
     <text transform={`matrix(${a} ${b} ${c} ${d} ${center[0]} ${center[1]})`} textAnchor="middle" dominantBaseline="middle" fontSize="12" fontWeight="500" letterSpacing=".4" fill="#888888" fontFamily="Segoe UI,Arial,sans-serif" pointerEvents="none">{shortLabel[f.id]??f.label}</text>
    </g>;
   })}
   {(()=>{
    // Fusion-style triad: positive model axes sit just outside the cube silhouette.
    const center:[number,number]=[95,103];
    const corners:Vec3[]=[];
    for(const sx of [-1,1])for(const sy of [-1,1])for(const sz of [-1,1])corners.push(toWorld([sx,sy,sz],view.frame));
    const rel=corners.map(c=>{const p=project(c);return [p[0]-center[0],p[1]-center[1]] as [number,number];});
    const axes:[string,Vec3,string][]=[['X',[1,0,0],'#e07979'],['Y',[0,1,0],'#4fc35c'],['Z',[0,0,1],'#6e72e0']];
    return axes.map(([label,dir,color])=>{
     const worldDir=toWorld(dir,view.frame);
     const sx=dot(worldDir,r),sy=-dot(worldDir,u),len=Math.hypot(sx,sy);
     const degenerate=len<1e-6,ux=degenerate?-.55:sx/len,uy=degenerate?.72:sy/len;
     const reach=Math.max(...rel.map(p=>p[0]*ux+p[1]*uy));
     const at=(radius:number):[number,number]=>[Math.max(9,Math.min(181,center[0]+ux*radius)),Math.max(9,Math.min(191,center[1]+uy*radius))];
     const from=at(reach+4),to=at(reach+15),letter=degenerate?[62,140]:at(reach+26);
     return <g key={label} pointerEvents="none">
      {!degenerate&&<line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={color} strokeWidth="2.3" strokeLinecap="round"/>}
      <text x={letter[0]} y={letter[1]} fill={color} textAnchor="middle" dominantBaseline="middle" fontSize="13" fontWeight="600">{label}</text>
     </g>;
    });
   })()}
  </svg>
  <button className="cube-home" title={sketch?'Вид на эскиз':'Главный вид'} aria-label={sketch?'Вид на эскиз':'Главный вид'} onClick={()=>sketch&&sketchNormal?navigation.orient(sketchNormal):navigation.home()}>⌂</button>
  <div className="cube-roll"><button disabled={sketch} title="Повернуть вид против часовой стрелки" aria-label="Повернуть вид против часовой стрелки" onClick={()=>navigation.roll(Math.PI/2)}>↶</button><button disabled={sketch} title="Повернуть вид по часовой стрелке" aria-label="Повернуть вид по часовой стрелке" onClick={()=>navigation.roll(-Math.PI/2)}>↷</button></div>
  <button className="cube-menu-button" aria-label="Меню куба ориентации" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}>⌄</button>
  {faceAligned&&<div className="cube-adjacent">{(['up','down','left','right'] as const).map((side,i)=><button key={side} type="button" className={'cube-adjacent-'+side} aria-label={['Соседний вид сверху','Соседний вид снизу','Соседний вид слева','Соседний вид справа'][i]} onClick={()=>adjacent(side)}>{['▴','▾','◂','▸'][i]}</button>)}</div>}
  {menu&&<ViewCubeMenu view={view} size={cubeSize} onSize={setCubeSize} onClose={()=>setMenu(false)} sketch={sketch}/>}

 </div>;
}
