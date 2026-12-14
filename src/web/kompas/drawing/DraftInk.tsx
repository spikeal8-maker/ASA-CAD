import { InkText } from './Lettering';
import type { ReactNode } from 'react';
import { angle, distance, polar, type DraftEntity, type DraftGeometry, type Point } from '../../../contracts/drafting';
import { add, delta, dot, fmt, midpoint, tau, vertices } from './geometry';

function segment(a: Point, b: Point) { return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />; }
function path(p: Point[]) { return p.map(q => q.join(',')).join(' '); }
function arrow(at: Point, t: number, u: number) {
  return <polygon stroke="none" fill="currentColor"
    points={path([at,polar(at,3.8*u,t+.15),polar(at,3.8*u,t-.15)])} />;
}
function label(g:DraftGeometry,p: Point, value: string, u: number, t=0, anchor:'middle'|'start'|'end'='middle') {
  const turn = g.type==='text'?(g.lettering?.rotation??0)*Math.PI/180:Math.cos(t)<-1e-8?t+Math.PI:t;
  const h=(g.lettering?.height??3.5)*u;
  const format={...g.lettering,align:g.type==='text'?g.lettering?.align??anchor:anchor};
  const {upper,lower}=g.measure??{};
  const tolerance=upper!==undefined||lower!==undefined;
  const dev=(v=0)=>(v>0?'+':'')+String(v).replace('.',',');
  const pad=tolerance?h*2.7:0;
  const shift=anchor==='middle'?-pad/2:anchor==='end'?-pad:0;
  const edge=shift+(anchor==='end'?0:anchor==='middle'?.45:.9)*value.length*h+h*.15;
  return <g transform={'translate('+p+') rotate('+turn*180/Math.PI+') scale(1,-1)'}>
    <InkText x={shift} value={value} h={h} format={format}/>
    {tolerance && [upper,lower].map((v,i)=><InkText key={i} x={edge} y={i?h*.2:-.62*h} h={.65*h}
      format={{...format,align:'start'}} value={dev(v)}/>)}
  </g>;
}
function captionFor(g:DraftGeometry,n:number,sign='',unit='') {
  const m=g.measure??{}, num=m.decimals===undefined?fmt(n):n.toFixed(m.decimals);
  return (m.prefix??'')+sign+num.replace('.',',')+unit+(m.suffix??'');
}
function dimension(g: DraftGeometry, list: DraftEntity[], u: number) {
  const [a,b,c,d] = g.points;
  if (g.type === 'linear') {
    const t = g.direction === 'horizontal' ? 0 : g.direction === 'vertical' ? Math.PI/2 : angle(a,b);
    const n = t+Math.PI/2, normal = polar([0,0],1,n);
    const project = (p: Point) => polar(p,dot(delta(p,c),normal),n);
    const x = project(a), y = project(b), dir = angle(x,y), size = distance(x,y);
    const extension = (p: Point, q: Point) => segment(p,polar(q,u*2,angle(p,q)));
    const caption=captionFor(g,size);
    const width=caption.length*(g.lettering?.height??3.5)*.8*u;
    const small = g.measure?.placement==='outside'||g.measure?.placement!=='inside' && size<width+9*u, start = small ? polar(x,-5*u,dir) : x, end = small ? polar(y,5*u,dir) : y;
    const at=g.measure?.position;
    const center=at==='start'?polar(x,-(width/2+3*u),dir):at==='end'||small?polar(y,width/2+3*u,dir):midpoint(x,y);
    const pos = polar(center,u,Math.cos(t)<-1e-8 ? n+Math.PI : n);
    return <>{extension(a,x)}{extension(b,y)}{segment(start,end)}
      {arrow(x,dir+(small?Math.PI:0),u)}{arrow(y,dir+(small?0:Math.PI),u)}{label(g,pos,caption,u,t)}</>;
  }
  if (g.type === 'angular') {
    const t = angle(a,b), sweep = Math.atan2(Math.sin(angle(a,c)-t),Math.cos(angle(a,c)-t));
    const r = distance(a,d), x = polar(a,r,t), y = polar(a,r,t+sweep);
    const sign = sweep>0 ? 1 : -1;
    return <>{segment(a,polar(a,r+2*u,t))}{segment(a,polar(a,r+2*u,t+sweep))}
      <path d={`M${x} A${r} ${r} 0 0 ${sweep>0 ? 1 : 0} ${y}`} />
      {arrow(x,t+sign*(Math.PI/2+.1),u)}{arrow(y,t+sweep-sign*(Math.PI/2+.1),u)}
      {label(g,polar(a,r+3*u,t+sweep/2),captionFor(g,Math.abs(sweep)*180/Math.PI,'','°'),u)}</>;
  }
  const src = list.find(e => e.id === g.source);
  if (!src) return null;
  const [center,edge,finish] = src.points, r=distance(center,edge), dia = g.type === 'diameter';
  let t = angle(center,a);
  if (src.type === 'arc') {
    const start=angle(center,edge), sweep=(angle(center,finish)-start+tau)%tau;
    if ((t-start+tau)%tau > sweep) t=start+sweep/2;
  }
  const q = polar(center,r,t), other = polar(center,-r,t);
  const caption=captionFor(g,r*(dia ? 2 : 1),dia?'Ø':'R'), sign=a[0]>=center[0] ? 1 : -1;
  return <>{segment(dia ? other : center,q)}{segment(q,a)}
    {arrow(q,t+Math.PI,u)}{dia && arrow(other,t,u)}
    {segment(a,add(a,[sign*u*(caption.length*2.6+2),0]))}
    {label(g,add(a,[sign*u,u]),caption,u,0,sign>0 ? 'start':'end')}</>;
}

function shape(g: DraftGeometry, list: DraftEntity[], u: number): ReactNode {
  const [a,b,c] = g.points;
  const fill = g.solid ? 'currentColor' : g.hatch ? 'url(#draft-hatch)' : undefined;
  switch (g.type) {
    case 'point': return <circle cx={a[0]} cy={a[1]} r={u*.65} fill="currentColor"/>;
    case 'rectangle': case 'polygon': case 'polyline':
      return <polyline points={path(vertices(g))} fill={fill} />;
    case 'line': case 'axis': return g.style==='auxiliary'?segment(polar(a,-5e4,angle(a,b)),polar(a,5e4,angle(a,b))):segment(a,b);
    case 'ellipse': return <ellipse cx={a[0]} cy={a[1]} rx={Math.abs(b[0]-a[0])} ry={Math.abs(b[1]-a[1])} fill={fill}/>;
    case 'circle': case 'arc': {
      const r = distance(a,b), ext=r+3*u;
      const sweep = c ? (angle(a,c)-angle(a,b)+tau)%tau : 0;
      return <>
        {g.type === 'circle' ? <circle cx={a[0]} cy={a[1]} r={r} fill={fill}/> :
          <path d={`M${b} A${r} ${r} 0 ${sweep>Math.PI ? 1 : 0} 1 ${polar(a,r,angle(a,c))}`} />}
        {g.centerMark && <g strokeWidth={.2*u} strokeDasharray={`${6*u} ${u} ${u} ${u}`}>
          {segment(add(a,[-ext,0]),add(a,[ext,0]))}{segment(add(a,[0,-ext]),add(a,[0,ext]))}
        </g>}
      </>;
    }
    case 'text': return label(g,a,g.text ?? '',u,0,'start');
    case 'leader': {
      const sign = b[0]<a[0] ? -1 : 1;
      return <>{segment(a,b)}{arrow(a,angle(a,b),u)}{segment(b,add(b,[sign*u*(2+(g.text?.length ?? 0)*2.5),0]))}
        {label(g,add(b,[sign*u,u]),g.text ?? '',u,0,sign>0 ? 'start' : 'end')}</>;
    }
    default: return dimension(g,list,u);
  }
}

/** All ink is vector geometry. Text, arrowheads and line weights use paper millimetres. */
export function DraftInk({ value:g,list,u }: { value: DraftGeometry; list: DraftEntity[]; u: number }) {
  const dash = g.style === 'dashed' ? [4,2] : g.style === 'center' || g.type === 'axis' ? [9,2,1,2] : null;
  return <g stroke="currentColor" strokeWidth={(g.style === 'main' ? .55 : .23)*u} fill="none" strokeLinejoin="round"
    strokeLinecap="round" strokeDasharray={dash?.map(x => x*u).join(' ')}>
    {shape(g,list,u)}
  </g>;
}
