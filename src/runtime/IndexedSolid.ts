import type {V3} from '../contracts/spatial';

// A validated STL/OBJ shell already has an exact, paired edge graph. Reuse
// that topology in OCC instead of searching for neighbours by proximity.
export function indexedSolid(oc:any,facets:V3[][],keep:(value:any)=>any){
  // localFacets uses one shared point per source index, including after a
  // mirror. Never weld by rounded coordinates or discard a narrow feature.
  const vertices=new Map<V3,{index:number;point:any}>();
  const open=new Map<number,any>();
  const builder=keep(new oc.BRep_Builder());
  const shell=keep(new oc.TopoDS_Shell());
  builder.MakeShell(shell);
  const stride=facets.length*3;
  const handles:any[]=[];
  function local(shape:any){handles.push(shape);return shape;}
  function clear(){while(handles.length)handles.pop().delete();}
  function vertex(xyz:V3){
    let result=vertices.get(xyz);
    if(!result){
      const maker=local(new oc.BRepBuilderAPI_MakeVertex(local(new oc.gp_Pnt_3(...xyz))));
      result={index:vertices.size,point:keep(maker.Vertex())};
      vertices.set(xyz,result);
    }
    return result;
  }
  try{
    for(const face of facets){
      const v=face.map(vertex);
      const wire=local(new oc.BRepBuilderAPI_MakeWire_1());
      for(let i=0;i<3;i++){
        const a=v[i],b=v[(i+1)%3];
        const reverse=b.index*stride+a.index;
        const prior=open.get(reverse);
        // Each directed edge occurs once. The second face takes the same
        // topological edge with the opposite orientation.
        if(prior){
          open.delete(reverse);
          local(prior).Reverse();
          wire.Add_1(prior);
        }else{
          if(open.has(a.index*stride+b.index))throw Error('Повтор ребра');
          const maker=local(new oc.BRepBuilderAPI_MakeEdge_2(a.point,b.point));
          if(!maker.IsDone())throw Error('Не удалось построить ребро');
          const edge=maker.Edge();
          open.set(a.index*stride+b.index,edge);
          wire.Add_1(edge);
        }
      }
      if(!wire.IsDone())throw Error('Разрыв в грани');
      const polygon=local(new oc.BRepBuilderAPI_MakeFace_15(local(wire.Wire()),true));
      if(!polygon.IsDone())throw Error('Не удалось построить грань');
      builder.Add(shell,local(polygon.Shape()));
      clear();
    }
    if(open.size||!oc.BRep_Tool.IsClosed_1(shell))throw Error('Не удалось замкнуть грани');
    shell.Closed_2(true);
    const solid=keep(new oc.BRepBuilderAPI_MakeSolid_3(shell));
    if(!solid.IsDone()||!keep(new oc.BRepCheck_Analyzer(keep(solid.Shape()),true,false)).IsValid_2())
      throw Error('Не удалось построить корректное тело из сетки');
    return solid.Shape();
  }finally{
    clear();
    for(const edge of open.values())edge.delete();
  }
}
