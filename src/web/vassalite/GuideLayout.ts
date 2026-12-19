import type {PerspectiveCamera} from 'three';
import {mapping,type Pixel} from './GripMotion';
import type {fieldGeometry} from './FieldGeometry';

const sub=(a:Pixel,b:Pixel):Pixel=>[a[0]-b[0],a[1]-b[1]];
const len=(p:Pixel)=>Math.hypot(...p);
const move=(p:Pixel,d:Pixel,k:number):Pixel=>[p[0]+d[0]*k,p[1]+d[1]*k];
const clamp=(v:number,n:number)=>Math.min(n-19,Math.max(19,v));

export function layoutGuides(el:HTMLDivElement,c:PerspectiveCamera,point:ReturnType<typeof fieldGeometry>['point'],mirror:boolean){
  const {width:w,height:h}=el.getBoundingClientRect();
  const map=mapping(c,w,h);
  const corners=[0,1,2,3,4,5,6,7].map(i=>map(point(i&1,(i>>1)&1,i>>2)));
  const center=map(point(.5,.5,.5));
  const base=[0,1,3,2].map(i=>corners[i]);
  el.querySelector('polygon')!.setAttribute('points',base.join(' '));
  const used:Pixel[]=[];
  const links:string[]=[];
  const gap=w<600?36:32;
  // Pick an outer edge facing away from the object, then spread controls
  // only when the edge is too short to provide individual hit targets.
  for(let axis=0;axis<3;axis++){
    const bit=1<<axis;
    const score=(p:Pixel)=>axis===2?p[0]:p[1]-(axis===1?p[0]*.6:0);
    const pick=[0,1,2,3].filter(i=>!(i&bit)).sort((a,b)=>
      score(corners[b])+score(corners[b+bit])-score(corners[a])-score(corners[a+bit]))[0];
    const a=corners[pick],b=corners[pick+bit],span=sub(b,a);
    const d:Pixel=len(span)<2?(axis===0?[1,0]:[0,-1]):[span[0]/len(span),span[1]/len(span)];
    const middle=move(a,span,.5);
    const r=sub(middle,center);
    const sign=r[1]*d[0]-r[0]*d[1]>=0?1:-1;
    const out:Pixel=[-d[1]*sign,d[0]*sign];
    const origin=move(middle,out,gap);
    for(const j of (mirror?[1]:[1,0,2])){
      const button=el.querySelector<HTMLButtonElement>('[data-guide="'+axis+j+'"]')!;
      const source=move(a,span,j/2);
      const start=move(origin,d,(j-1)*Math.max(gap,len(span)/2));
      let at:Pixel=start;
      for(let i=0;i<95;i++){
        const radius=i===0?0:gap*Math.ceil(i/12);
        const x=start[0]+radius*Math.cos(i*Math.PI/6),y=start[1]+radius*Math.sin(i*Math.PI/6);
        at=[clamp(x,w),clamp(y,h)];
        if(used.every(v=>len(sub(at,v))>=(mirror?54:gap-1)))break;
      }
      used.push(at);
      button.style.left=at[0]+'px';button.style.top=at[1]+'px';
      button.style.setProperty('--angle',Math.atan2(d[1],d[0])+'rad');
      if(!mirror&&(axis===2||len(sub(at,start))>1||len(span)<gap*2))links.push('M'+source+'L'+at);
    }
  }
  el.querySelector('svg path')!.setAttribute('d',links.join(''));
}