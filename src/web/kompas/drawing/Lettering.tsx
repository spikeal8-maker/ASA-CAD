import type { Lettering } from '../../../contracts/drawingText';
import { glyph } from './strokes';

type InkProps = {value:string; x?:number; y?:number; h:number; max?:number; format?:Lettering; centered?:boolean};

export function InkText({value,x=0,y=0,h,max,format={},centered}:InkProps) {
  if(!value) return null;
  const weight=format.face==='A'?10/14:1, scale=h/(10+weight);
  const gap=3*weight, anchor=format.align??'middle';
  let cursor=weight/2;
  const shapes=Array.from(value,k=>{
    const {path,width,lower}=glyph(k);
    const start=cursor;
    cursor+=width+gap;
    return {start,path,lower};
  });
  const w=Math.max(weight,cursor-gap+weight/2)+(format.upright?0:2.68);
  const size=Math.min(max??Infinity,w*scale);
  const left=anchor==='middle'?-size/2:anchor==='end'?-size:0;
  const origin='translate('+x+' '+(centered?y+h/2:y)+')';
  if(format.face==='sans'||shapes.some(s=>s.path===undefined)) return <text transform={origin} textAnchor={anchor}
    stroke="none" fill="currentColor" fontFamily="Arial, sans-serif" fontSize={h*1.38} fontStyle={format.upright?'normal':'oblique 15deg'}
    textLength={max && value.length*h*.86>max?max:undefined} lengthAdjust="spacingAndGlyphs">{value}</text>;
  return <g transform={origin}>
    <text textAnchor={anchor} stroke="none" fill="transparent" fontSize={h*1.22}
      textLength={size} lengthAdjust="spacingAndGlyphs">{value}</text>
    <g transform={'translate('+left+' 0) scale('+size/w+' '+scale+') skewX('+(format.upright?0:-15)+') translate(0 -10.5)'}
      data-ink="" fill="none" stroke="currentColor" strokeDasharray="none" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      {shapes.map(({path,start,lower},i)=>path && <path key={i} d={path}
        transform={'translate('+start+' '+(lower?3:0)+')'+(lower?' scale(1 0.7)':'')}/>)}
    </g>
  </g>;
}
