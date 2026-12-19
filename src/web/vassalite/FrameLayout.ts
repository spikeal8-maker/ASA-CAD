import type {PerspectiveCamera} from 'three';
import {plus,apply,type V3} from '../../contracts/spatial';
import type {Motion} from './ObjectView';
import type {Sizing} from './Stretch';
import {mapping,type Pixel,axisIndex} from './GripMotion';

export function placeFrame(el:HTMLDivElement,camera:PerspectiveCamera,pose:Motion,s:Sizing,values:V3,active:number){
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
  const actualTop:Pixel=[...top];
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
    const hide=(crowded||i>=4&&i<=6&&Math.hypot(...offsets[k])<reach*.72)&&active!==k;
    b.hidden=!!hide;
    if(!hide)visible.push(points[k]);
  });


  const span=el.querySelectorAll<SVGGElement>('.a3-spans g');
  const buttons=el.querySelectorAll<HTMLButtonElement>('button[data-measure]');
  const compact=width<600||height<460;
  const bound=(v:number,n:number,pad:number)=>Math.max(pad,Math.min(n-pad,v));
  function measure(i:number,a:Pixel,b:Pixel){
    const group=span[i],label=buttons[i];
    const show=active>=0&&(active<4?i<2:axisIndex(active)===4+i);
    label.hidden=!show;
    group.style.display=show?'':'none';
    const text=values[i].toFixed(2);
    if(label.textContent!==text)label.textContent=text;
    if(!show)return;
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const dist=Math.hypot(dx,dy);
    const tx=dist>.01?dx/dist:0,ty=dist>.01?dy/dist:-1;
    const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
    let side=(i===2?-ty:tx*(my-anchor[1])-ty*(mx-anchor[0]))<0?-1:1;
    const offset=compact?22:34;
    const labelOffset=offset+(compact?37:54);
    if(mx-ty*side*labelOffset<23||mx-ty*side*labelOffset>width-23||
      my+tx*side*labelOffset<16||my+tx*side*labelOffset>height-16)side*=-1;
    const nx=-ty*side,ny=tx*side;
    const line=(p:Pixel,d:number)=>[p[0]+nx*d,p[1]+ny*d];
    const r=line(a,offset),t=line(b,offset);
    const projection=offset+(compact?17:32);
    const paths=group.querySelectorAll('path');
    paths[0].setAttribute('d','M'+a+'L'+line(a,projection)+'M'+b+'L'+line(b,projection)+'M'+r+'L'+t);
    const arrow=(q:number[],l:number)=>'M'+q+'l'+[tx*l+nx*3.8,ty*l+ny*3.8]+'l'+[-nx*7.6,-ny*7.6]+'Z';
    paths[1].setAttribute('d',arrow(r,7)+arrow(t,-7));
    label.style.left=bound(mx+nx*labelOffset,width,31)+'px';
    label.style.top=bound(my+ny*labelOffset,height,17)+'px';
  }
  const back=active===2||active===3,leftSide=active===0||active===3;
  measure(0,points[back?3:0],points[back?2:1]);
  measure(1,points[leftSide?0:1],points[leftSide?3:2]);
  measure(2,anchor,actualTop);
}
