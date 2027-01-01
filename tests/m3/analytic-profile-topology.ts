import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {writeStep} from '../../src/runtime/StepExchange';
import {shapeMass} from '../../src/runtime/ShapeAnalysis';
import {near} from './reference-fixture';

export type View={oc:any;shape:any};
type Trace={degree:number;periodic:boolean;weights:number[];mult:number[];knots:number[];at:number[][];ends:number[][]};

/** TopExp.MapShapes counts shared edges only once. Inspect the OCCT
 * adaptor independently of the preview and of the sketch's display IDs. */
export function traces({oc,shape}:View,count:number){
  const handles:any[]=[],keep=(p:any)=>{handles.push(p);return p;};
  const xyz=(p:any)=>[p.X(),p.Y(),p.Z()];
  const curves:Trace[]=[];
  try{
    assert.ok(keep(new oc.BRepCheck_Analyzer(shape,true,false)).IsValid_2());
    const edges=keep(new oc.TopTools_IndexedMapOfShape_1());
    oc.TopExp.MapShapes_1(shape,oc.TopAbs_ShapeEnum.TopAbs_EDGE,edges);
    assert.equal(edges.Size(),count);
    for(let i=1;i<=edges.Size();i++){
      const e=keep(oc.TopoDS.Edge_1(keep(edges.FindKey(i))));
      const a=keep(new oc.BRepAdaptor_Curve_2(e));
      if(a.GetType()===oc.GeomAbs_CurveType.GeomAbs_Line)continue;
      assert.equal(a.GetType(),oc.GeomAbs_CurveType.GeomAbs_BSplineCurve);
      const net=keep(a.BSpline()).get();
      const seq=(n:number,f:(i:number)=>number)=>Array.from({length:n},(_,i)=>f(i+1));
      const lo=a.FirstParameter(),hi=a.LastParameter();
      curves.push({degree:a.Degree(),periodic:net.IsPeriodic(),weights:seq(net.NbPoles(),i=>net.Weight(i)),
        mult:seq(net.NbKnots(),i=>net.Multiplicity(i)),knots:seq(net.NbKnots(),i=>net.Knot(i)),
        at:[0,.25,.5,.75,1].map(t=>xyz(keep(a.Value(lo+t*(hi-lo))))),
        ends:[lo,hi].map(t=>xyz(keep(a.DN(t,1))))});
    }
    return curves;
  }finally{for(const h of handles.reverse())h.delete();}
}

export function throughStep(view:View,volume:number,name:string,check:(v:View)=>void){
  const {oc,shape}=view;
  const bytes=writeStep(oc,[shape]);
  assert.match(new TextDecoder().decode(bytes),/B_SPLINE_CURVE/);
  const dir=process.env.ASA_HISTORY_KERNEL_EVIDENCE;
  if(dir)writeFileSync(join(dir,'exact-'+name+'.step'),bytes);
  const reader=new oc.STEPControl_Reader_1(),progress=new oc.Message_ProgressRange_1();
  const path='exact-profile.step';
  try{
    oc.FS.writeFile(path,bytes);
    assert.equal(reader.ReadFile(path),oc.IFSelect_ReturnStatus.IFSelect_RetDone);
    assert.equal(reader.TransferRoots(progress),1);
    const read=reader.OneShape();
    try{
      check({oc,shape:read});
      near(shapeMass(oc,read,'spans').volume,volume);
    }finally{read.delete();}
  }finally{reader.delete();progress.delete();oc.FS.unlink(path);}
}
