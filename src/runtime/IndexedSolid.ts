import {cross,dot,minus,unit,type V3} from '../contracts/spatial';

// Imports and generated planar facets have an exact, paired edge graph. Reuse
// that topology in OCC instead of searching for neighbours by proximity.
export function indexedSolid(oc:any,facets:V3[][],keep:(value:any)=>any){
  // localFacets uses one shared point per source index, including after a
  // mirror. Never weld by rounded coordinates or discard a narrow feature.
  const vertices=new Map<V3,{index:number;point:any}>();
  const open=new Map<number,any>();
  const builder=keep(new oc.BRep_Builder());
  const shell=keep(new oc.TopoDS_Shell());
  builder.MakeShell(shell);
  const stride=facets.reduce((total,face)=>total+face.length,0);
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
      const wire=local(new oc.TopoDS_Wire());
      builder.MakeWire(wire);
      for(let i=0;i<v.length;i++){
        const a=v[i],b=v[(i+1)%v.length];
        const reverse=b.index*stride+a.index;
        const prior=open.get(reverse);
        // Each directed edge occurs once. The second face takes the same
        // topological edge with the opposite orientation.
        if(prior){
          open.delete(reverse);
          local(prior).Reverse();
          builder.Add(wire,prior);
        }else{
          if(open.has(a.index*stride+b.index))throw Error('Повтор ребра');
          const maker=local(new oc.BRepBuilderAPI_MakeEdge_2(a.point,b.point));
          if(!maker.IsDone())throw Error('Не удалось построить ребро');
          const edge=maker.Edge();
          open.set(a.index*stride+b.index,edge);
          builder.Add(wire,edge);
        }
      }
      // Winding and shared endpoints already determine a closed loop and its
      // outward plane. Avoid refitting a support surface on every flat face.
      const n=unit(cross(minus(face[1],face[0]),minus(face[2],face[0])));
      if(!n.every(Number.isFinite))throw Error('Вырожденная грань');
      const surface=local(new oc.Handle_Geom_Surface_2(new oc.Geom_Plane_4(...n,-dot(n,face[0]))));
      const panel=local(new oc.TopoDS_Face());
      builder.MakeFace_2(panel,surface,1e-7);
      wire.Closed_2(true);
      builder.Add(panel,wire);
      builder.Add(shell,panel);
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
