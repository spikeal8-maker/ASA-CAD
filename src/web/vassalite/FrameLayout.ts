import type {PerspectiveCamera} from 'three';
import type {V3} from '../../contracts/spatial';
import {projectGrips} from './GripLayout';
import type {Motion} from './ObjectView';
import type {Sizing} from './Stretch';
import {mapping,type Pixel,axisIndex} from './GripMotion';

export function placeFrame(el:HTMLDivElement,camera:PerspectiveCamera,pose:Motion,s:Sizing,values:V3,active:number){
  const {width,height}=el.getBoundingClientRect();
  const map=mapping(camera,width,height);
  const {points,anchor,actualTop}=projectGrips(el,map,pose,s,width,height,active);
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
