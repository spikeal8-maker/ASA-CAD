import type {PerspectiveCamera} from 'three';
import {plus,apply,type V3} from '../../contracts/spatial';
import type {Motion} from './ObjectView';
import type {Sizing} from './Stretch';
import {mapping,type Pixel,axisIndex} from './GripMotion';

export function placeFrame(el:HTMLDivElement,camera:PerspectiveCamera,pose:Motion,s:Sizing,values:V3){
  const {base,size,axes}=s;
  const {width,height}=el.getBoundingClientRect();
  const map=mapping(camera,width,height);
  const xy=(v:V3)=>map(pose(v));
  const anchor=xy(base);
  const points=[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[1,0,0],[0,1,0],[0,0,2]].map(v=>
    xy(plus(base,apply(axes,v.map((n,k)=>n*size[k]/2) as V3))));
  // At fit-to-sheet zoom keep the body selectable between the grips.
  const reach=width<600?34:26;
  const radius=Math.min(...points.slice(0,4).map(([x,y])=>Math.hypot(x-anchor[0],y-anchor[1])));
  const stretch=Math.max(1,Math.min(12,reach/Math.max(1,radius)));
  for(const pt of points.slice(0,6))for(let i=0;i<2;i++)pt[i]=anchor[i]+stretch*(pt[i]-anchor[i]);
  const top=points[6];
  const roof=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
    xy(plus(base,apply(axes,[size[0]*x/2,size[1]*y/2,size[2]]))));
  // Keep the white height grip above the back edge when the two project onto each other.
  const space=width<600?27:22;
  const clear=(q:Pixel)=>Math.min(...points.slice(0,6).map(([x,y])=>Math.hypot(q[0]-x,q[1]-y)),Math.hypot(q[0]-anchor[0],q[1]-anchor[1]));
  if(clear(top)<space)top[1]=Math.min(top[1],...points.slice(0,6).map(q=>q[1]))-space;
  const xs=points.map(q=>q[0]),ys=points.map(q=>q[1]);
  const left=Math.min(...xs),right=Math.max(...xs),low=Math.max(...ys),high=Math.min(...ys);
  points.push([top[0],Math.min(high,...roof.map(v=>v[1]))-reach],[left-reach,(low+high)/2],
    [right+reach,(low+high)/2],[(left+right)/2,low+reach]);
  points.push([2*anchor[0]-points[4][0],2*anchor[1]-points[4][1]],
    [2*anchor[0]-points[5][0],2*anchor[1]-points[5][1]]);
  const [outline,line]=Array.from(el.querySelectorAll('polyline'));
  outline.setAttribute('points',[...points.slice(0,4),points[0]].join(' '));
  line.setAttribute('points',[points[7],[top[0],points[7][1]+reach*.68]].join(' '));
  const offsets=points.map(([x,y])=>[x-anchor[0],y-anchor[1]]);
  const visible:number[][]=[];
  el.querySelectorAll<HTMLButtonElement>('[data-handle]').forEach((b,k)=>{
    const [x,y]=points[k];
    b.style.left=x+'px';b.style.top=y+'px';
    const i=axisIndex(k);
    // A short landscape viewport still has room for a midpoint between two corners.
    // Trim only the invisible hit region there. Hidden grips must never reserve space.
    const gap=Math.min(...visible.map(([a,b])=>Math.hypot(x-a,y-b)));
    const middle=i===4||i===5;
    const crowded=i<7&&gap<(middle?Math.min(19,reach*.67):reach*.67);
    b.style.clipPath=middle&&gap<26?'circle(10px)':'';
    const hide=crowded||i>=4&&i<=6&&Math.hypot(...offsets[k])<reach*.72;
    b.hidden=!!hide;
    if(!hide)visible.push(points[k]);
  });

  const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
  // Dimension lines follow the active edges, with labels outside the rotation targets.
  const bottom=Math.max(points[0][1],points[1][1],points[2][1],points[3][1]);
  const highZ=Math.min(...roof.map(q=>q[1]));
  const offset=reach+(width<600?30:26);
  const y1=clamp(bottom+offset,16,height-16);
  const x1=clamp(left-offset-10,29,width-29);
  const x2=clamp(right+offset+10,29,width-29);
  const z1=clamp(highZ,16,height-16);
  const baseY=clamp(anchor[1],16,height-16);
  const positions=[[(left+right)/2,y1],[x1,(low+high)/2],[x2,(z1+baseY)/2]];
  const segments=[[[left,y1],[right,y1]],[[x1,low],[x1,high]],[[x2,baseY],[x2,z1]]];
  el.querySelectorAll<HTMLButtonElement>('button[data-measure]').forEach((btn,i)=>{
    const [a,b]=segments[i];
    const path=el.querySelectorAll('.a3-spans path')[i];
    const mark=i===0?'m0,-4v8':'m-4,0h8';
    const x=clamp(positions[i][0],29,width-29),y=clamp(positions[i][1],16,height-16);
    const text=String(+values[i].toFixed(2)).replace('.',',');
    path.setAttribute('d','M'+a+'L'+b+'M'+a+mark+'M'+b+mark);
    btn.style.left=x+'px';btn.style.top=y+'px';
    if(btn.textContent!==text)btn.textContent=text;
  });
}
