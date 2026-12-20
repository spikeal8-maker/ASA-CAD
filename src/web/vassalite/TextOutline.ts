import type {Primitive,XY} from '../../contracts/primitive';
import type {Glyph} from '../../contracts/formProfiles';
import {trace,plain,type LetterStyle} from './Lettering';

const mix=(a:XY,b:XY,k:number):XY=>[a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])];
const gap=(a:XY,b:XY)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
/** Trim both sides symmetrically. Limit the trim by the shorter incident
 * segment so that adjacent corners cannot pass each other. */
function soften(points:XY[],amount:number,steps:number){
  if(!amount)return points;
  return points.flatMap((b,i)=>{
    const a=points[(i+points.length-1)%points.length],c=points[(i+1)%points.length];
    const left=gap(a,b),right=gap(b,c);
    if(!left||!right||gap(a,c)>.97*(left+right))return [b];
    const d=Math.min(.46*Math.min(left,right),amount*.00092);
    const u=mix(b,a,d/left),v=mix(b,c,d/right);
    return Array.from({length:steps+1},(_,j)=>{
      const t=j/steps;
      return mix(mix(u,b,t),mix(b,v,t),t);
    });
  });
}

export type VectorFont=(text:string)=>ReturnType<typeof trace>;
function shapeLine(value:string,style:LetterStyle,detail:number,vector?:VectorFont):{outlines:Glyph[];width:number;length:number}{
  if(style.family==='noto'&&!vector)throw Error('Не загружен шрифт Noto Sans');
  const {glyphs,aspect}=style.family==='noto'?vector!(value):trace(value,style.font);
  const sweep=style.arc*Math.PI/180;
  // Keep the inner radius positive even for a single narrow character.
  const radius=Math.max(.6,aspect/Math.abs(sweep));
  function contour(path:XY[]){
    const points=soften(path.map(([x,y])=>[x*aspect,y]),style.rounding,detail);
    if(!sweep)return points;
    return points.flatMap((a,i)=>{
      const b=points[(i+1)%points.length];
      const count=Math.max(1,Math.ceil(Math.abs((a[0]-b[0])*sweep/aspect)*detail*3));
      return Array.from({length:count},(_,j):XY=>{
        const [x,y]=mix(a,b,j/count),angle=x*sweep/aspect;
        const sign=Math.sign(sweep),r=radius+y*sign;
        return [sign*r*Math.sin(angle),sign*(r*Math.cos(angle)-radius)];
      });
    });
  }
  const outlines:Glyph[]=glyphs.map(g=>({outline:contour(g.outline),holes:g.holes.map(contour)}));
  const vertices=outlines.flatMap(g=>[g.outline,...g.holes]).flat();
  if(!vertices.length)return {outlines,width:1,length:1};
  if(vertices.length>3000&&detail>1)return shapeLine(value,style,detail-1,vector);
  function normalize(i:number){
    const coords=vertices.map(p=>p[i]),low=Math.min(...coords),span=Math.max(...coords)-low;
    for(const p of vertices)p[i]=+((p[i]-low)/span-.5).toFixed(8);
    return span;
  }
  return {outlines,width:normalize(0),length:normalize(1)};
}

/** Keep the user's letter scale as the number of characters changes.
 * The saved paths, including holes, are the geometry used by OpenCascade. */
export function typeset(p:Primitive,value:string,style:LetterStyle,vector?:VectorFont):Primitive{
  const prior=shapeLine(p.text??'',p.lettering??plain,4,vector);
  const line=shapeLine(value,style,4,vector);
  const valid=line.outlines.length&&prior.outlines.length;
  return {...p,text:value,lettering:style,outlines:line.outlines,
    width:valid?+(p.width*line.width/prior.width).toFixed(8):p.width,
    length:valid?+(p.length*line.length/prior.length).toFixed(8):p.length};
}
