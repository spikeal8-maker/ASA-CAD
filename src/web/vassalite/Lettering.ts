import type { Glyph } from '../../contracts/formProfiles';
import type { Primitive, XY } from '../../contracts/primitive';

// Trace the half-coverage contour of the browser font once. Save the outlines so a
// document rebuilt by the kernel on a different device never needs the typeface.
export type LetterStyle=NonNullable<Primitive['lettering']>;
export const plain:LetterStyle={font:'sans',arc:0,rounding:0};
const cache=new Map<string,{glyphs:Glyph[];aspect:number}>();
function simplify(path:XY[]):XY[]{
  if(path.length<3)return path;
  const [x,y]=path[0],[u,v]=path[path.length-1];
  const dx=u-x,dy=v-y;
  let limit=.8,at=0;
  for(let i=1;i<path.length-1;i++){
    const [a,b]=path[i];
    const dist=Math.abs((a-x)*dy-(b-y)*dx)/(Math.hypot(dx,dy)||1);
    if(dist>limit){limit=dist;at=i;}
  }
  return at?[...simplify(path.slice(0,at+1)).slice(0,-1),...simplify(path.slice(at))]:[path[0],path[path.length-1]];
}
function inside([x,y]:XY,path:XY[]){
  let hit=false;
  path.forEach(([a,b],i)=>{
    const [c,d]=path[(i+1)%path.length];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
  });
  return hit;
}
export function lettering(value:string){return trace(value,plain.font).glyphs;}
export function trace(value:string,fontName:LetterStyle['font']){
  const key=fontName+' / '+value;
  const previous=cache.get(key);
  if(previous)return previous;
  const empty={glyphs:[],aspect:1};
  if(!value.trim()||typeof document==='undefined')return empty;
  const sheet=document.createElement('canvas');
  const ctx=sheet.getContext('2d',{willReadFrequently:true})!;
  const family={sans:'Arial, sans-serif',serif:'Georgia, serif',mono:'Consolas, monospace'};
  const font='bold 92px '+family[fontName];
  ctx.font=font;
  const w=sheet.width=Math.ceil(ctx.measureText(value).width+30),h=sheet.height=145;
  ctx.font=font;ctx.fillText(value,12,103);
  const {data}=ctx.getImageData(0,0,w,h);
  const filled=(x:number,y:number)=>data[4*(x+w*y)+3]>125;
  const edges=new Map<number,number>();
  const stride=2*w+2;
  for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
    const mask=+filled(x,y)+2*+filled(x+1,y)+4*+filled(x+1,y+1)+8*+filled(x,y+1);
    if(mask===0||mask===15)continue;
    const a=2*x+2*y*stride;
    const ends=[a+1,a+2+stride,a+1+2*stride,a+stride];
    // Each filled corner leaves its preceding edge and enters its following edge.
    for(let k=0;k<4;k++)if((mask>>k&1)&&!(mask>>((k+3)%4)&1)){
      let j=k;
      while(mask>>((j+1)%4)&1)j=(j+1)%4;
      edges.set(ends[(k+3)%4],ends[j]);
    }
  }
  const rings:XY[][]=[];
  while(edges.size){
    const line:XY[]=[];
    let p=edges.keys().next().value!;
    while(edges.has(p)){
      line.push([(p%stride)/2,-Math.floor(p/stride)/2]);
      const next=edges.get(p)!;edges.delete(p);p=next;
    }
    if(line.length<8)continue;
    const m=Math.floor(line.length/2);
    const loop=[...simplify(line.slice(0,m+1)).slice(0,-1),...simplify([...line.slice(m),line[0]]).slice(0,-1)];
    if(loop.length>=3)rings.push(loop);
  }
  const area=(r:XY[])=>r.reduce((n,[x,y],i)=>{const [a,b]=r[(i+1)%r.length];return n+x*b-a*y;},0);
  const result:Glyph[]=[];
  for(const path of rings.sort((a,b)=>Math.abs(area(b))-Math.abs(area(a)))){
    const owner=result.find(g=>inside(path[0],g.outline)&&!g.holes.some(hole=>inside(path[0],hole)));
    if(owner)owner.holes.push(area(path)<0?path:path.reverse());
    else result.push({outline:area(path)>0?path:path.reverse(),holes:[]});
  }
  const vertices=rings.flat();
  if(!vertices.length)return empty;
  let aspect=1;
  for(const i of [0,1]){
    const coords=vertices.map(v=>v[i]),low=Math.min(...coords),size=Math.max(...coords)-low;
    aspect*=i===0?size:1/size;
    for(const v of vertices)v[i]=+((v[i]-low)/size-.5).toFixed(6);
  }
  if(cache.size>60)cache.clear();
  const line={glyphs:result,aspect};
  cache.set(key,line);
  return line;
}
