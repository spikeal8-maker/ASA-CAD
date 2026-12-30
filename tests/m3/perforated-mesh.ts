import type {V3} from '../../src/contracts/spatial';

/** Densely triangulated fixture with a square through hole. */
export function plate(divisions=1024,round=false){
  const count=32*divisions;
  const bytes=new ArrayBuffer(84+count*50);
  const writer=new DataView(bytes);
  writer.setUint32(80,count,true);
  let offset=84;
  const triangle=(a:V3,b:V3,c:V3)=>{
    offset+=12;
    for(const n of [...a,...b,...c]){
      writer.setFloat32(offset,n,true);
      offset+=4;
    }
    offset+=2;
  };
  const quad=(a:V3,b:V3,c:V3,d:V3)=>{
    triangle(a,b,c);triangle(a,c,d);
  };
  for(let side=0;side<4;side++)for(let i=0;i<divisions;i++){
    const pt=(width:number,z:number,n=i):V3=>{
      if(round){
        const a=Math.PI/2*(side+n/divisions);
        return [width/2*Math.cos(a),width/2*Math.sin(a),z];
      }
      const x=width*(n/divisions-.5),y=-width/2;
      return side===0?[x,y,z]:side===1?[-y,x,z]:side===2?[-x,-y,z]:[y,-x,z];
    };
    const a=pt(40,0),b=pt(40,0,i+1),c=pt(12,0,i+1),d=pt(12,0);
    const e=pt(40,6),f=pt(40,6,i+1),g=pt(12,6,i+1),h=pt(12,6);
    quad(a,b,f,e);quad(d,h,g,c);quad(a,d,c,b);quad(e,f,g,h);
  }
  return bytes;
}
export const volume=(40*40-12*12)*6;
