import type { CadSketchProfile } from '../application/SketchProfile';
import type { CadSketchPlaneFrame } from '../contracts/sketchWorkplane';
import { planeFramePoint } from '../contracts/sketchWorkplane';
import { holeModifierDepth, validateHoleModifier, type CadHoleModifier } from '../contracts/holeModifier';
import { profilePrism } from './OpenCascadeProfileSolid';

type Measure={bounds:(shape:any)=>any;volume:(shape:any)=>number};
type Probe={expected:number;actual:number;contained:boolean};

const FLOOR=1e-4;
const CLEARANCE=0.05;

function boolean(oc:any,kind:'Common'|'Fuse',a:any,b:any){
  const progress=new oc.Message_ProgressRange_1();
  let op;
  try{
    op=new oc['BRepAlgoAPI_'+kind+'_3'](a,b,progress);
    op.Build(progress);
    if(!op.IsDone())throw Error(kind==='Fuse'
      ?'Не удалось построить инструмент фасонного отверстия.'
      :'Не удалось выполнить проверку фасонного отверстия.');
    return op.Shape();
  }finally{op?.delete();progress.delete();}
}

function withAxis(oc:any,frame:CadSketchPlaneFrame,center:readonly number[],sign:1|-1,start:number,
  build:(axis:any)=>any){
  const owned:any[]=[];
  const keep=(value:any)=>{owned.push(value);return value;};
  try{
    const d=sign>0?frame.normal:frame.normal.map((n)=>-n);
    const point=keep(new oc.gp_Pnt_3(center[0]+d[0]*start,center[1]+d[1]*start,center[2]+d[2]*start));
    const direction=keep(new oc.gp_Dir_4(d[0],d[1],d[2]));
    const u=keep(new oc.gp_Dir_4(frame.u[0],frame.u[1],frame.u[2]));
    return build(keep(new oc.gp_Ax2_2(point,direction,u)));
  }finally{for(const value of owned.reverse())value.delete?.();}
}

function cylinder(oc:any,frame:CadSketchPlaneFrame,center:readonly number[],sign:1|-1,
  radius:number,start:number,height:number){
  return withAxis(oc,frame,center,sign,start,(axis)=>{
    const maker=new oc.BRepPrimAPI_MakeCylinder_3(axis,radius,height);
    const shape=maker.Shape();
    maker.delete?.();
    return shape;
  });
}

function cone(oc:any,frame:CadSketchPlaneFrame,center:readonly number[],sign:1|-1,
  radius1:number,radius2:number,start:number,height:number){
  return withAxis(oc,frame,center,sign,start,(axis)=>{
    const maker=new oc.BRepPrimAPI_MakeCone_3(axis,radius1,radius2,height);
    const shape=maker.Shape();
    maker.delete?.();
    return shape;
  });
}

function contained(oc:any,target:any,measure:Measure,shape:any):Probe{
  const expected=measure.volume(shape);
  let inside;
  try{
    inside=boolean(oc,'Common',target,shape);
    const actual=measure.volume(inside);
    return {
      expected,actual,
      contained:expected>1e-9&&actual>0&&Math.abs(expected-actual)<=Math.max(1e-8,expected*1e-8),
    };
  }finally{inside?.delete();}
}

function probeShape(oc:any,target:any,measure:Measure,frame:CadSketchPlaneFrame,center:readonly number[],
  hole:CadHoleModifier,holeRadius:number,sign:1|-1){
  let shape;
  try{
    if(hole.kind==='counterbore'){
      shape=cylinder(oc,frame,center,sign,hole.diameter/2,0,hole.depth+FLOOR);
    }else{
      const tan=Math.tan(hole.angle*Math.PI/360),radius=hole.diameter/2;
      const floor=Math.min(FLOOR,holeRadius/(4*Math.max(tan,1e-9)));
      const end=holeModifierDepth(hole,holeRadius*2)+floor;
      shape=cone(oc,frame,center,sign,radius,radius-end*tan,0,end);
    }
    return contained(oc,target,measure,shape);
  }finally{shape?.delete();}
}

function diagnose(oc:any,target:any,measure:Measure,frame:CadSketchPlaneFrame,center:readonly number[],
  hole:CadHoleModifier,holeRadius:number,wideDepth:number,sign:1|-1,result:Probe){
  const name=hole.kind==='counterbore'?'Цековка':'Зенковка';
  if(!(result.actual>1e-9))return `${name} не попадает на материал детали.`;
  let depth;
  let shape;
  try{
    shape=cylinder(oc,frame,center,sign,holeRadius,0,wideDepth+FLOOR);
    depth=contained(oc,target,measure,shape).contained;
  }finally{shape?.delete();}
  if(!depth)return hole.kind==='counterbore'
    ?'Глубина цековки достигает обратной стороны. Уменьшите её.'
    :'Зенковка достигает обратной стороны. Уменьшите диаметр или угол.';
  return hole.kind==='counterbore'
    ?'Цековка выходит за границу детали или пересекает другой вырез.'
    :'Зенковка выходит за границу детали или пересекает другой вырез.';
}

function chooseDirection(oc:any,target:any,measure:Measure,frame:CadSketchPlaneFrame,center:readonly number[],
  hole:CadHoleModifier,holeRadius:number,wideDepth:number,anchor:'profile'|'support'){
  if(anchor==='support'){
    const sign=-1 as const;
    const result=probeShape(oc,target,measure,frame,center,hole,holeRadius,sign);
    if(!result.contained)throw Error(diagnose(oc,target,measure,frame,center,hole,holeRadius,wideDepth,sign,result));
    return sign;
  }
  const positive=probeShape(oc,target,measure,frame,center,hole,holeRadius,1);
  if(positive.contained)return 1 as const;
  const negative=probeShape(oc,target,measure,frame,center,hole,holeRadius,-1);
  if(negative.contained)return -1 as const;
  const sign=positive.actual>=negative.actual?1:-1;
  throw Error(diagnose(oc,target,measure,frame,center,hole,holeRadius,wideDepth,sign,sign>0?positive:negative));
}

function validateBlindMain(oc:any,target:any,frame:CadSketchPlaneFrame,profile:CadSketchProfile,
  measure:Measure,along:1|-1,distance:number){
  const length=distance+FLOOR;
  const probe=profilePrism(oc,profile,frame,along>0?0:-length,length);
  try{
    const expected=measure.volume(probe);
    let inside;
    try{
      inside=boolean(oc,'Common',target,probe);
      const actual=measure.volume(inside);
      if(!(expected>1e-9&&actual>0&&Math.abs(expected-actual)<=Math.max(1e-8,expected*1e-8)))
        throw Error('Глубина выреза достигает обратной стороны или пересекает границу детали. Уменьшите её или выберите «Насквозь».');
    }finally{inside?.delete();}
  }finally{probe.delete();}
}

/** Builds the fused coaxial main-hole + entry-modifier cutting tool for a circular profile. */
export function buildHoleTool(oc:any,target:any,frame:CadSketchPlaneFrame,profile:CadSketchProfile,
  measure:Measure,options:{end:'through-all'|'blind';distance?:unknown;anchor:'profile'|'support';hole:unknown;span:number}){
  const circle=profile.outer.circle;
  if(!circle||profile.holes.length)
    throw Error('Отверстие с цековкой или зенковкой поддерживается только для одного круглого контура.');
  const holeRadius=circle.radius;
  const blind=options.end==='blind';
  const distance=options.distance;
  if(blind&&(typeof distance!=='number'||!Number.isFinite(distance)||distance<=0))
    throw Error('Глубина выреза должна быть больше нуля.');
  const hole=validateHoleModifier(options.hole,holeRadius*2,blind?distance as number:undefined);
  const wideDepth=holeModifierDepth(hole,holeRadius*2);
  const center=planeFramePoint(frame,circle.center);
  const along=chooseDirection(oc,target,measure,frame,center,hole,holeRadius,wideDepth,options.anchor);
  if(blind)validateBlindMain(oc,target,frame,profile,measure,along,distance as number);
  let main;
  let wide;
  try{
    main=blind
      ?profilePrism(oc,profile,frame,along>0?0:-(distance as number),distance as number)
      :profilePrism(oc,profile,frame,-options.span,options.span*2);
    if(hole.kind==='counterbore'){
      wide=cylinder(oc,frame,center,along,hole.diameter/2,-CLEARANCE,hole.depth+CLEARANCE);
    }else{
      const tan=Math.tan(hole.angle*Math.PI/360),radius=hole.diameter/2;
      wide=cone(oc,frame,center,along,radius+CLEARANCE*tan,holeRadius,-CLEARANCE,wideDepth+CLEARANCE);
    }
    return boolean(oc,'Fuse',main,wide);
  }finally{
    wide?.delete?.();
    main?.delete?.();
  }
}
