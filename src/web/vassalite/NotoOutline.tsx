import {FontLoader,type FontData} from 'three/examples/jsm/loaders/FontLoader.js';
import type {Vector2} from 'three';
import {splitLegacyGlyph} from './SplitGlyph';
import type {XY} from '../../contracts/primitive';
import type {VectorFont} from './TextOutline';
import noto from './noto/noto-sans.typeface.json';

// Only loaded while changing a migrated inscription. Existing models use
// their own saved paths and can be rebuilt without fetching a font.
export const license=new URL('./noto/OFL-NotoSans.txt',import.meta.url).href;
const font=new FontLoader().parse(noto as unknown as FontData);
function ring(points:Vector2[],outer:boolean):XY[] {
  const path=points.filter((v,i)=>!v.equals(points[(i+1)%points.length])).map(({x,y}):XY=>[x,y]);
  const twiceArea=path.reduce((sum,[x,y],i)=>{
    const [a,b]=path[(i+1)%path.length];
    return sum+x*b-y*a;
  },0);
  return (twiceArea>0)===outer?path:path.reverse();
}
export const vectorFont:VectorFont=(text)=>{
  const glyphs=font.generateShapes(text.trim(),1).map(shape=>{
    const {shape:path,holes}=shape.extractPoints(8);
    return {outline:ring(path,true),holes:holes.map(h=>ring(h,false))};
  });
  const points=glyphs.flatMap(g=>[g.outline,...g.holes]).flat();
  if(!points.length)return {glyphs:[],aspect:1};
  const spans=[0,1].map(k=>{
    const values=points.map(p=>p[k]),min=Math.min(...values),span=Math.max(...values)-min;
    if(span>0)for(const p of points)p[k]=(p[k]-min)/span-.5;
    return span;
  });
  return {glyphs:glyphs.flatMap(splitLegacyGlyph),aspect:spans[0]/spans[1]};
};
