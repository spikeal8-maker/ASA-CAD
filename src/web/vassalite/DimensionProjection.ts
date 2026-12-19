import {minus,plus,times,type V3} from '../../contracts/spatial';
import {atGrip,grips,type Sizing} from './Stretch';
import type {Motion} from './ObjectView';
import type {MapPoint,Pixel} from './GripMotion';

const delta=([x,y]:Pixel,[u,v]:Pixel):Pixel=>[x-u,y-v];
const middle=([x,y]:Pixel,[u,v]:Pixel):Pixel=>[(x+u)/2,(y+v)/2];
const length=(v:Pixel)=>Math.hypot(...v);
const shift=([x,y]:Pixel,[u,v]:Pixel,n:number):Pixel=>[x+u*n,y+v*n];
const direction=(v:Pixel):Pixel=>length(v)<1e-8?[0,0]:[v[0]/length(v),v[1]/length(v)];

/** Extend the adjacent model edges in 3D. The two extension lines need not
 * be parallel on screen. The arrow tips share an offset in model units. */
export function dimensionLines(axis:number,active:number,s:Sizing,pose:Motion,map:MapPoint,width:number,height:number,outline:Pixel[]){
  const compact=width<600||height<460;
  const gap=compact?22:34, overrun=compact?17:32;
  const corner=(k:number)=>pose(atGrip(s,grips[k]));
  const base=pose(s.base);
  const vector=(i:number,sign:number)=>minus(pose(plus(s.base,times(s.axes[i],sign))),base);
  function candidate(reverse:boolean){
    const side=axis===0?active===2||active===3:active===0||active===3;
    const opposite=side!==reverse;
    const start=axis===0?corner(opposite?3:0):axis===1?corner(opposite?0:1):base;
    const end=axis===0?corner(opposite?2:1):axis===1?corner(opposite?3:2):corner(6);
    const a=map(start),b=map(end),mid=middle(a,b);
    const [u,v]=direction(delta(b,a));
    const normal:Pixel=[-v,u];
    const signed=(d:Pixel)=>u*d[1]-v*d[0];
    const cross=(d:Pixel)=>Math.abs(signed(d));
    const offset=(dir:V3,k:number)=>[map(plus(start,times(dir,k))),map(plus(end,times(dir,k)))];
    function step(dir:V3){
      const [p,q]=offset(dir,1);
      return delta(middle(p,q),mid);
    }
    const sign=opposite?-1:1;
    let dir=axis===0?vector(1,-sign):vector(0,sign);
    if(axis===2&&cross(step(vector(1,sign)))>cross(step(dir)))dir=vector(1,sign);
    const px=step(dir);
    const scale=Math.max(cross(px),length(px)*.36);
    // Clear the crown and height grip when looking over the far edge.
    const out=Math.sign(signed(px))||sign;
    const padding=Math.max(0,...outline.map(p=>out*signed(delta(p,mid))));
    const reach=gap+padding;
    function tips():Pixel[]{
      if(scale>1e-7&&cross(px)>length(px)*.002){
        const pair=offset(dir,reach/scale);
        if(pair.every(([x,y])=>Number.isFinite(x+y))&&
          out*signed(delta(pair[0],a))>0&&out*signed(delta(pair[1],b))>0)return pair;
      }
      // Edge-on or past the camera. There is no outward projection.
      return [shift(a,normal,out*reach),shift(b,normal,out*reach)];
    }
    const [r,t]=tips();
    const endA=shift(r,direction(delta(r,a)),overrun);
    const endB=shift(t,direction(delta(t,b)),overrun);
    const center=middle(r,t);
    const label=shift(center,direction(delta(center,mid)),overrun+22);
    const overflow=([x,y]:Pixel)=>Math.max(0,30-x,x-width+30,17-y,y-height+17);
    return {a,b,r,t,endA,endB,label,overflow:overflow(label)+overflow(center)};
  }
  const preferred=candidate(false);
  if(!preferred.overflow)return preferred;
  const other=candidate(true);
  return other.overflow<preferred.overflow?other:preferred;
}
