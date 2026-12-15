import type { CadSketchProfile } from '../application/SketchProfile';
import { planeFramePoint, type CadSketchPlaneFrame } from '../contracts/sketchWorkplane';
import { tipLength } from '../contracts/boreBottom';

/** Build a single closed drilling tool, with its axis pointing into the stock.
 * Distance is the straight portion. The shoulder sits at the cone base or equator. */
export function drillTool(oc:any,profile:CadSketchProfile,frame:CadSketchPlaneFrame,
  entry:number,along:boolean,bottom:unknown,angle:unknown){
  const circle=profile.outer.circle;
  if(!circle||profile.holes.length)throw Error('Для фасонного дна нужен один круглый контур.');
  const {center,radius}=circle,extra=tipLength(radius,bottom,angle);
  const position=planeFramePoint(frame,center);
  return {extra,make:(distance:number)=>{
    const owned:any[]=[];
    const keep=(v:any)=>{owned.push(v);return v;};
    try{
      const direction=keep(new oc.gp_Dir_4(...frame.normal.map(n=>along?n:-n)));
      const u=keep(new oc.gp_Dir_4(...frame.u));
      function axis(offset:number){
        const point=keep(new oc.gp_Pnt_3(...position.map((x,i)=>x+frame.normal[i]*(entry+(along?offset:-offset)))));
        return keep(new oc.gp_Ax2_2(point,direction,u));
      }
      const shaft=keep(new oc.BRepPrimAPI_MakeCylinder_3(axis(0),radius,distance));
      const cap=keep(bottom==='cone'?new oc.BRepPrimAPI_MakeCone_3(axis(distance),radius,0,extra)
        :new oc.BRepPrimAPI_MakeSphere_11(axis(distance),radius,0,Math.PI/2));
      const fuse=keep(new oc.BRepAlgoAPI_Fuse_3(keep(shaft.Shape()),keep(cap.Shape()),keep(new oc.Message_ProgressRange_1())));
      if(!fuse.IsDone())throw Error('Не удалось построить дно отверстия.');
      return fuse.Shape();
    }finally{for(const v of owned.reverse())v.delete();}
  }};
}
