import type {CadSketch,CadPoint2} from '../contracts/document';
import {buildSketchProfile,type CadProfileLoop} from './SketchProfile';
import {curveLength,integrateCurve} from './ExactSketchCurve';

const gauss=[
  [.1834346424956498,.362683783378362],
  [.525532409916329,.3137066458778873],
  [.7966664774136267,.2223810344533745],
  [.9602898564975363,.1012285362903763],
];
const tau=2*Math.PI;

// Green's theorem on oriented analytic segments. Integrate with a local
// origin, never with viewport tessellation. Each arc step spans at most 45°.
function loopMoments(loop:CadProfileLoop,[ox,oy]:CadPoint2){
  let a=0,mx=0,my=0,xx=0,yy=0,xy=0,perimeter=0;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  function bound([x,y]:CadPoint2){
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);
    minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  function integrate(x:number,y:number,dx:number,dy:number,w:number){
    x-=ox;y-=oy;
    const u=w*x*dy,v=-w*y*dx;
    a+=u;mx+=x*u/2;my+=y*v/2;
    xx+=x*x*u/3;yy+=y*y*v/3;xy+=x*y*u/2;
  }
  function arc([x,y]:CadPoint2,r:number,start:number,span:number){
    const steps=Math.ceil(Math.abs(span)*8/tau),dt=span/(2*steps);
    perimeter+=r*Math.abs(span);
    const lo=Math.min(start,start+span),hi=Math.max(start,start+span);
    for(let i=Math.ceil(lo*4/tau);i<=hi*4/tau;i++){
      const t=i*tau/4;
      bound([x+r*Math.cos(t),y+r*Math.sin(t)]);
    }
    for(let i=0;i<steps;i++)for(const [g,w] of gauss)for(const d of [-g,g]){
      const t=start+dt*(2*i+1+d),u=r*Math.cos(t),v=r*Math.sin(t);
      integrate(x+u,y+v,-v,u,w*dt);
    }
  }
  if(loop.circle)arc(loop.circle.center,loop.circle.radius,0,tau);
  if(loop.exact)for(const p of loop.outline)bound(p);
  for(const s of loop.exact??loop.segments){
    bound(s.from);bound(s.to);
    const [x,y]=s.from;
    if(s.kind==='spline'){
      integrateCurve(s.net,integrate);
      perimeter+=curveLength(s.net);
    }else if(s.kind==='line'){
      const dx=s.to[0]-x,dy=s.to[1]-y;
      perimeter+=Math.hypot(dx,dy);
      for(const [g,w] of gauss)for(const d of [-g,g])integrate(x+(1+d)*dx/2,y+(1+d)*dy/2,dx,dy,w/2);
    }else{
      const u=x-s.center[0],v=y-s.center[1],p=s.mid[0]-s.center[0],q=s.mid[1]-s.center[1];
      arc(s.center,s.radius,Math.atan2(v,u),2*Math.atan2(u*q-v*p,u*p+v*q));
    }
  }
  return {a,mx,my,xx,yy,xy,perimeter,minX,minY,maxX,maxY};
}

export function profileMass(sketch:CadSketch){
  const {outer,holes}=buildSketchProfile(sketch);
  const [ox,oy]=outer.circle?.center??outer.segments[0].from;
  let area=0,mx=0,my=0,xx=0,yy=0,xy=0,perimeter=0;
  const first=loopMoments(outer,[ox,oy]);
  for(const [index,l] of [first,...holes.map(h=>loopMoments(h,[ox,oy]))].entries()){
    const s=Math.sign(l.a)*(index===0?1:-1);
    area+=s*l.a;mx+=s*l.mx;my+=s*l.my;
    xx+=s*l.xx;yy+=s*l.yy;xy+=s*l.xy;perimeter+=l.perimeter;
  }
  if(!(area>0)||![area,mx,my,xx,yy,xy].every(Number.isFinite))throw Error('Не удалось вычислить площадь профиля.');
  return {area,perimeter,x:mx/area+ox,y:my/area+oy,ix:yy-my*my/area,iy:xx-mx*mx/area,
    ixy:xy-mx*my/area,minX:first.minX,maxX:first.maxX,minY:first.minY,maxY:first.maxY};
}

// Solid of revolution with a horizontal or vertical axis in sketch space.
// A crossing axis would double-count material and must not use Pappus' rule.
export function revolutionMass(p:ReturnType<typeof profileMass>,axis:'X'|'Y',offset:number){
  const alongX=axis==='X';
  const low=alongX?p.minY:p.minX,high=alongX?p.maxY:p.maxX;
  if(!Number.isFinite(offset)||offset>low+1e-9&&offset<high-1e-9)throw Error('Выберите ось, не пересекающую профиль.');
  const radius=(alongX?p.y:p.x)-offset;
  if(!radius)throw Error('Нулевой радиус вращения.');
  const volume=tau*p.area*Math.abs(radius);
  const axial=(alongX?p.x:p.y)+p.ixy/(p.area*radius);
  return {volume,x:alongX?axial:offset,y:alongX?offset:axial};
}
