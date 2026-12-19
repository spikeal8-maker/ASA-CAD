import {apply,plus,type V3} from '../../contracts/spatial';
import type {Motion} from './ObjectView';
import {atGrip,grips,type Sizing} from './Stretch';
import {type Pixel,type MapPoint,axisIndex} from './GripMotion';

const distance=(a:Pixel,b:Pixel)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const limit=(v:number,n:number)=>Math.max(17,Math.min(v,n-17));

/** The eight vertices use the very same model transform as the preview mesh.
 * Reduce the hit regions at a distance instead of inflating the footprint. */
export function projectGrips(el:HTMLDivElement,map:MapPoint,pose:Motion,s:Sizing,width:number,height:number,active:number){
  const xy=(v:V3)=>map(pose(v));
  const anchor=xy(s.base);
  const points=grips.map(g=>xy(atGrip(s,g)));
  const crown=grips.slice(0,4).map(([i,j])=>xy(atGrip(s,[i,j,2])));
  const base=points.slice(0,4),corners=[...base,...crown];
  const actualTop=points[6];
  const [outline,line]=Array.from(el.querySelectorAll('polyline'));
  outline.setAttribute('points',[...base,base[0]].join(' '));
  const box=el.querySelector<SVGPathElement>('.a3-volume')!;
  box.setAttribute('d','M'+crown.join('L')+'Z'+base.map((p,i)=>'M'+p+'L'+crown[i]).join(''));
  box.style.display=(active>=8&&active<=10)||Math.abs(s.axes[2][2])<.9999?'':'none';
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),high=Math.min(...ys),low=Math.max(...ys);
  const short=Math.min(width,height)<600;
  const reach=short?32:26;
  const front=xy(plus(s.base,apply(s.axes,[0,0,s.size[2]/2])));
  const dense=Math.min(...base.map((p,i)=>distance(p,base[(i+1)%4])))<43;
  el.toggleAttribute('data-dense',dense);
  const collision=[anchor,...base,points[4],points[5],points[11],points[12]].some(p=>distance(p,actualTop)<(dense?13:20));
  // Only an occluded height grip gets a leader, never move a dimension endpoint.
  if(collision)points[6]=[actualTop[0],high-18];
  const lift=points[7]=[limit(actualTop[0],width),limit(Math.min(high,points[6][1])-reach,height)];
  line.setAttribute('points',[lift,points[6],actualTop].join(' '));
  // The vertical rings start above the two upper shoulders. Keep the lift
  // distinct and put the horizontal ring on the near edge of the footprint.
  const rise=limit(high-reach,height);
  points[8]=[limit(lift[0]+reach+7,width),rise];
  points[9]=[limit(lift[0]-reach-7,width),rise];
  if(distance(points[8],lift)<reach)points[8]=[limit(right+reach,width),limit(front[1],height)];
  if(distance(points[9],lift)<reach)points[9]=[limit(left-reach,width),limit(front[1],height)];
  points[10]=[limit(anchor[0],width),limit(low+reach+4,height)];
  if(active>=0&&active<7&&distance(points[10],anchor)<reach+42)
    points[10]=[limit(left-reach,width),limit(low+reach,height)];
  const topRight=right+reach>=width-Math.min(277,width*.5)&&Math.min(rise,front[1])<Math.min(325,height*.48);
  el.toggleAttribute('data-clear-top',topRight);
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
      const pivot=k===10?anchor:front;
      const bearing=Math.atan2(pt[1]-pivot[1],pt[0]-pivot[0]);
      button.style.setProperty('--tangent',(bearing-Math.PI/2)+'rad');
    }
  });
  return [...corners,points[6]];
}
