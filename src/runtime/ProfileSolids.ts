import {cylindricalLetter} from './CylindricalLetters';
import {indexedSolid} from './IndexedSolid';
import {stepSolid} from './StepExchange';
import { solidFacets } from '../contracts/formProfiles';
import {cylinderProfile,facetedCylinder,hasDetails} from '../contracts/ShapeDetails';
import type { Primitive,XY } from '../contracts/primitive';
import type { V3 } from '../contracts/spatial';

export function profileSolid(oc:any,p:Primitive,keep:(object:any)=>any){
  if(p.source?.format==='step')return stepSolid(oc,p,p.source);
  // Keep a true circular wall for engraving. Only the bevel is segmented.
  if(p.kind==='cylinder'&&p.bevel&&!facetedCylinder(p)){
    const section=cylinderProfile(p).map(([r,h]):V3=>[r,0,h]);
    if(section[0][0]>0){
      section.unshift([0,0,0]);
      section.push([0,0,p.height]);
    }
    const face=keep(new oc.BRepBuilderAPI_MakeFace_15(wire(section),true));
    const axis=keep(new oc.gp_Ax1_2(keep(new oc.gp_Pnt_3(0,0,0)),keep(new oc.gp_Dir_4(0,0,1))));
    const turn=keep(new oc.BRepPrimAPI_MakeRevol_2(keep(face.Shape()),axis,false));
    if(!turn.IsDone())throw Error('Не удалось построить скос цилиндра');
    return turn.Shape();
  }
  const facets=solidFacets(p);
  if(p.kind==='imported'||hasDetails(p)){
    if(!facets)throw Error('Отсутствует исходная геометрия');
    return indexedSolid(oc,facets,keep);
  }
  if(!facets&&p.kind!=='text')return;
  function wire(points:V3[]){
    const ring=keep(new oc.BRepBuilderAPI_MakePolygon_1());
    for(const v of points)ring.Add_1(keep(new oc.gp_Pnt_3(...v)));
    ring.Close();
    if(!ring.IsDone())throw Error('Незамкнутый контур');
    return keep(ring.Wire());
  }
  const progress=keep(new oc.Message_ProgressRange_1());
  if(facets){
    const sew=keep(new oc.BRepBuilderAPI_Sewing(1e-7,true,true,true,false));
    for(const path of facets){
      const face=keep(new oc.BRepBuilderAPI_MakeFace_15(wire(path),true));
      if(!face.IsDone())throw Error('Не удалось построить грань');
      sew.Add(keep(face.Shape()));
    }
    sew.Perform(progress);
    const skin=keep(sew.SewedShape());
    if(sew.NbFreeEdges()||skin.ShapeType()!==oc.TopAbs_ShapeEnum.TopAbs_SHELL)throw Error('Не удалось замкнуть грани');
    const maker=keep(new oc.BRepBuilderAPI_MakeSolid_3(keep(oc.TopoDS.Shell_1(skin))));
    return maker.Shape();
  }
  const ring=(path:XY[])=>wire((p.flip?[...path].reverse():path).map(([x,y])=>[x*p.width*(p.flip?-1:1),y*p.length,0]));
  const builder=keep(new oc.BRep_Builder());
  const text=new oc.TopoDS_Compound();
  try{
    builder.MakeCompound(text);
    const depth=keep(new oc.gp_Vec_4(0,0,p.height));
    for(const g of p.outlines!){
      if(p.wrapRadius){
        const wrapped=cylindricalLetter(oc,p,g,keep);
        if(!keep(new oc.BRepCheck_Analyzer(wrapped,true,false)).IsValid_2())throw Error('Проверьте форму букв на цилиндре');
        builder.Add(text,wrapped);
        continue;
      }
      const profile=keep(new oc.BRepBuilderAPI_MakeFace_15(ring(g.outline),true));
      for(const hole of g.holes)profile.Add(ring(hole));
      if(!profile.IsDone())throw Error('Ошибка контура символа');
      const letter=keep(new oc.BRepPrimAPI_MakePrism_1(keep(profile.Shape()),depth,false,true));
      const shape=keep(letter.Shape());
      if(!keep(new oc.BRepCheck_Analyzer(shape,true,false)).IsValid_2())
        throw Error('Замените нечитаемый символ в надписи');
      builder.Add(text,shape);
    }
    return text;
  }catch(e){text.delete();throw e;}
}
