import {dimensionLines} from './DimensionProjection';
import type {PerspectiveCamera} from 'three';
import type {V3} from '../../contracts/spatial';
import {projectGrips} from './GripLayout';
import type {Motion} from './ObjectView';
import type {Sizing} from './Stretch';
import {mapping,type Pixel,axisIndex} from './GripMotion';

export function placeFrame(el:HTMLDivElement,camera:PerspectiveCamera,pose:Motion,s:Sizing,values:V3,active:number){
  const {width,height}=el.getBoundingClientRect();
  const map=mapping(camera,width,height);
  const outline=projectGrips(el,map,pose,s,width,height,active);
  const span=el.querySelectorAll<SVGGElement>('.a3-spans g');
  const buttons=el.querySelectorAll<HTMLButtonElement>('button[data-measure]');
  const bound=(v:number,n:number,pad:number)=>Math.max(pad,Math.min(n-pad,v));
  function measure(i:number){
    const group=span[i],label=buttons[i];
    const show=active>=0&&(active<4?i<2:axisIndex(active)===4+i);
    label.hidden=!show;
    group.style.display=show?'':'none';
    const text=values[i].toFixed(2);
    if(label.textContent!==text)label.textContent=text;
    if(!show)return;
    const {a,b,r,t,endA,endB,label:[x,y]}=dimensionLines(i,active,s,pose,map,width,height,outline);
    const paths=group.querySelectorAll('path');
    paths[0].setAttribute('d','M'+a+'L'+endA+'M'+b+'L'+endB+'M'+r+'L'+t);
    const dx=t[0]-r[0],dy=t[1]-r[1],distance=Math.hypot(dx,dy);
    const tx=dx/(distance||1),ty=dy/(distance||1),tip=Math.min(7,distance*.4);
    const arrow=(q:Pixel,l:number)=>'M'+q+'l'+[tx*l-ty*3.8,ty*l+tx*3.8]+'l'+[ty*7.6,-tx*7.6]+'Z';
    paths[1].setAttribute('d',arrow(r,tip)+arrow(t,-tip));
    label.style.left=bound(x,width,31)+'px';
    label.style.top=bound(y,height,17)+'px';
  }
  for(let i=0;i<3;i++)measure(i);
}
