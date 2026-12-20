import {type V3} from '../../contracts/spatial';
import type {Motion} from './ObjectView';
import {atGrip,grips,type Sizing} from './Stretch';
import {type Pixel,type MapPoint,axisIndex,dialPlane} from './GripMotion';

const distance=(a:Pixel,b:Pixel)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const limit=(v:number,n:number)=>Math.max(17,Math.min(v,n-17));

/** Project the current workplane box. A turn supplies new bounds in these axes.
 * Reduce the hit regions at a distance instead of inflating the footprint. */
export function projectGrips(el:HTMLDivElement,map:MapPoint,pose:Motion,s:Sizing,width:number,height:number,active:number){
  const card=el.parentElement?.querySelector<HTMLElement>('.a3-info');
  const edge=card?card.offsetLeft-20:width;
  const bottom=card?card.offsetTop+card.offsetHeight+20:0;
  const clear=(p:Pixel)=>{if(p[0]>edge&&p[1]<bottom)p[0]=limit(edge,width);};
  const xy=(v:V3)=>map(pose(v));
  const anchor=xy(s.base);
  const points=grips.map(g=>xy(atGrip(s,g)));
  const crown=grips.slice(0,4).map(([i,j])=>xy(atGrip(s,[i,j,2])));
  const base=points.slice(0,4),corners=[...base,...crown];
  const actualTop=points[6];
  const [outline,line]=Array.from(el.querySelectorAll('polyline'));
  outline.setAttribute('points',[...base,base[0]].join(' '));
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),high=Math.min(...ys),low=Math.max(...ys);
  const short=Math.min(width,height)<600;
  const reach=short?32:26;
  const dense=Math.min(...base.map((p,i)=>distance(p,base[(i+1)%4])))<43;
  el.toggleAttribute('data-dense',dense);
  const collision=[anchor,...base,points[4],points[5],points[11],points[12]].some(p=>distance(p,actualTop)<(dense?13:20));
  // Only an occluded height grip gets a leader, never move a dimension endpoint.
  if(collision)points[6]=[actualTop[0],high-18];
  const top=Math.min(high,points[6][1]);
  const lift=points[7]=[limit(actualTop[0],width),limit(top-reach*2-4,height)];
  // Keep the handles accessible when the expanded card covers the space
  // above the model. Only the leader moves, never the measured geometry.
  clear(lift);
  line.setAttribute('points',[lift,points[6],actualTop].join(' '));
  // One vertical dial at the side and the other above the model. The
  // workplane turn always stays below, even if the object is very small.
  const planes=[8,9,10].map(k=>dialPlane(k,s,xy));
  const side=Math.abs(planes[0].shaft[0])>=Math.abs(planes[1].shaft[0])?8:9;
  const room=left>reach+19;
  points[side]=[limit(room?left-reach-3:right+reach+3,width),limit(planes[0].center[1],height)];
  const overhead:Pixel=[limit(actualTop[0],width),limit(top-reach,height)];
  clear(overhead);
  if(distance(overhead,lift)<reach+2)overhead[0]=limit(lift[0]+(lift[0]>edge-40?-1:1)*(reach+9),width);
  points[side===8?9:8]=overhead;
  points[10]=[limit(anchor[0],width),limit(low+reach+5,height)];
  el.toggleAttribute('data-outside',left>width||right<0||high>height||low<0);
  const visible:Pixel[]=[];
  el.querySelectorAll<HTMLButtonElement>('[data-handle]').forEach((button,k)=>{
    const pt=points[k];
    button.style.left=pt[0]+'px';button.style.top=pt[1]+'px';
    const j=axisIndex(k);
    const gap=Math.min(...visible.map(q=>distance(q,pt)));
    const middle=j===4||j===5;
    const hide=j<7&&(gap<(middle?10:8)||distance(pt,anchor)<(middle?10:7))&&active!==k;
    button.hidden=hide;
    if(!hide)visible.push(pt);
    const clip=j<7&&dense?Math.max(5,Math.min(11,gap*.48,distance(pt,anchor)*.47)):0;
    button.style.clipPath=clip?'circle('+clip+'px)':'';
    if(k>=8&&k<=10){
      button.style.setProperty('--tangent',planes[k-8].tangent(pt)+'rad');
    }
  });
  return [...corners,points[6]];
}
