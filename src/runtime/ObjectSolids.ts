import { profileSolid } from './ProfileSolids';
import { frontKinds } from '../contracts/formProfiles';
import {facetedSphere,hasDetails} from '../contracts/ShapeDetails';
import { compose,identity,orientation } from '../contracts/spatial';
import type { Block, Item } from '../contracts/objects';
import { elevation } from '../contracts/objects';
import { axialScale, architectureKinds, polygon, type Primitive, type XY } from '../contracts/primitive';

function scoped(make:(keep:(item:any)=>any)=>any){
  const temporaries:any[]=[];
  try{return make(obj=>{temporaries.push(obj);return obj;});}
  finally{for(const obj of temporaries.reverse())obj.delete();}
}

function combine(oc:any,op:'Cut'|'Fuse'|'Common',a:any,b:any){
  return scoped(keep=>{
    const progress=keep(new oc.Message_ProgressRange_1());
    const builder=keep(new oc['BRepAlgoAPI_'+op+'_3'](a,b,progress));
    if(!builder.IsDone())throw Error('Не удалось выполнить операцию с телами');
    const result=builder.Shape();
    if(op!=='Fuse'){
      const it=keep(new oc.TopExp_Explorer_2(result,oc.TopAbs_ShapeEnum.TopAbs_SOLID,oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
      if(!it.More()){result.delete();throw Error('Операция не оставляет объёма. Проверьте пересечение фигур');}
    }
    return result;
  });
}

function block(oc:any,{shape:p,z,construction}:Block){
  return scoped(keep=>{
    const h=p.height,r=p.archRatio?h*p.archRatio:p.width/2,d=p.length,kind=p.kind;
    function prism(){
      const front=frontKinds.includes(kind)||architectureKinds.some(k=>kind===k);
      const path=front?elevation(p):polygon({...p,angle:0});
      const pt=([x,y]:XY)=>keep(front?new oc.gp_Pnt_3(x,d/2,y):new oc.gp_Pnt_3(x,y,0));
      const wire=keep(new oc.BRepBuilderAPI_MakeWire_1());
      function edge(maker:any){
        keep(maker);
        wire.Add_1(keep(maker.Edge()));
      }
      if(kind==='arch'){
        const left:XY=[-r,h-r],right:XY=[r,h-r];
        const arc=keep(new oc.GC_MakeArcOfCircle_4(pt(right),pt([0,h]),pt(left)));
        const handle=keep(arc.Value());
        const curve=keep(new oc.Handle_Geom_Curve_2(handle.get()));
        edge(new oc.BRepBuilderAPI_MakeEdge_24(curve));
        const lower:XY[]=h===r?[left,right]:[left,[-r,0],[r,0],right];
        for(let i=1;i<lower.length;i++)edge(new oc.BRepBuilderAPI_MakeEdge_3(pt(lower[i-1]),pt(lower[i])));
      }else{
        path.forEach((v,i)=>edge(new oc.BRepBuilderAPI_MakeEdge_3(pt(v),pt(path[(i+1)%path.length]))));
      }
      const maker=keep(new oc.BRepBuilderAPI_MakeFace_15(keep(wire.Wire()),true));
      const vec=keep(front?new oc.gp_Vec_4(0,-d,0):new oc.gp_Vec_4(0,0,h));
      return keep(new oc.BRepPrimAPI_MakePrism_1(keep(maker.Shape()),vec,false,true)).Shape();
    }
    function local(){
      const custom=profileSolid(oc,p,keep);
      // Generated sections cross a triangular interchange boundary. Remove
      // coplanar seams before cutting or rounding, without altering the
      // editable mesh or merging faces of arbitrary user imports.
      if(custom&&construction&&kind==='imported'){
        keep(custom);
        const merge=keep(new oc.ShapeUpgrade_UnifySameDomain_2(custom,true,true,false));
        merge.SetSafeInputMode(true);
        merge.Build();
        const body=merge.Shape();
        if(body.IsNull()||!keep(new oc.BRepCheck_Analyzer(body,true,false)).IsValid_2()){
          body.delete();
          throw Error('Не удалось восстановить грани построенного тела');
        }
        return body;
      }
      if(custom)return custom;
      switch(kind){
        case 'cylinder':return keep(new oc.BRepPrimAPI_MakeCylinder_1(r,h)).Shape();
        case 'cone':return keep(new oc.BRepPrimAPI_MakeCone_1(r,0,h)).Shape();
        case 'sphere':return keep(new oc.BRepPrimAPI_MakeSphere_1(r)).Shape();
        case 'dome':return keep(new oc.BRepPrimAPI_MakeSphere_3(r,0,Math.PI/2)).Shape();
        case 'torus':return keep(new oc.BRepPrimAPI_MakeTorus_1(r-p.wall/2,p.wall/2)).Shape();
        case 'tube':return combine(oc,'Cut',keep(keep(new oc.BRepPrimAPI_MakeCylinder_1(r,h)).Shape()),
          keep(keep(new oc.BRepPrimAPI_MakeCylinder_1(r-p.wall,h)).Shape()));
        default:return prism();
      }
    }
    let shape=keep(local());
    if(p.independent||p.archRatio||p.deform){
      const [sx,sy,sz]=p.archRatio?[p.width/(2*r),1,1]:p.independent?axialScale(p):[1,1,1];
      if(p.deform||sx!==1||sy!==1||sz!==1){
        const g=keep(new oc.gp_GTrsf_1());
        const columns=p.deform??identity;
        for(const [col,scale] of [sx,sy,sz].entries()){
          for(let row=0;row<3;row++)g.SetValue(row+1,col+1,columns[col][row]*scale);
        }
        const stretch=keep(new oc.BRepBuilderAPI_GTransform_2(shape,g,true));
        if(!stretch.IsDone())throw Error('Не удалось растянуть тело');
        shape=keep(stretch.Shape());
      }
    }
    const tr=keep(new oc.gp_Trsf_1());
    const [u,v,w]=orientation(p);
    const lift=kind==='sphere'&&!facetedSphere(p)||kind==='torus'?(p.independent?h:kind==='sphere'?p.width:p.wall)/2:0;
    const up=p.deform?compose([u,v,w],p.deform)[2]:w;
    tr.SetValues(u[0],v[0],w[0],p.x+up[0]*lift,
      u[1],v[1],w[1],p.y+up[1]*lift,u[2],v[2],w[2],z+up[2]*lift);
    return keep(new oc.BRepBuilderAPI_Transform_2(shape,tr,false)).Shape();
  });
}

function solid(oc:any,item:Item,leaf:(body:Block)=>any):any{
  if(!item.children)return leaf(item);
  return scoped(keep=>{
    const parts=flattened(item.children);
    const tools=parts.filter(child=>child.shape?.cut);
    const solids=parts.filter(child=>!child.shape?.cut);
    if(!solids.length)throw Error('Сначала выберите тело');
    let current=solid(oc,solids[0],leaf);
    for(const child of [...solids.slice(1),...tools]){
      const left=keep(current),right=keep(solid(oc,child,leaf));
      current=combine(oc,child.shape?.cut?'Cut':item.mode==='common'?'Common':'Fuse',left,right);
    }
    return current;
  });
}

function flattened(nodes:Item[]):Item[]{
  return nodes.flatMap(item=>item.children&&item.mode==='group'?flattened(item.children):[item]);
}

// Display state belongs to the render adapter. Rebuilding a native solid on
// every colour, visibility or name change is especially costly for STL/OBJ.
function solidInput(item:Item,record:(p:Primitive)=>void):unknown{
  if(item.children)return {mode:item.mode,children:item.children.map(c=>solidInput(c,record))};
  if(hasDetails(item.shape))record(item.shape);
  return {shape:item.shape,z:item.z};
}

// One model-local prototype per detailed geometry. OCC can reuse its vertex
// graph and triangulation under rigid placements, including array members.
const intrinsic=(p:Primitive):Primitive=>({...p,x:0,y:0,angle:0,basis:undefined,cut:false});
function releaseUnused(from:Map<string,any>,to:Map<string,any>){
  for(const [key,base] of from)if(base&&base!==to.get(key))base.delete();
}

/** Native solids belong to the runtime only. Moving one object keeps its neighbours' triangulations. */
export class ObjectSolids {
  private prototypes=new Map<string,any>();
  adaptive=false;
  entries:{id:string;key:string;shape:any;tool:boolean}[]=[];
  clear(){
    this.adaptive=false;
    for(const e of this.entries)e.shape.delete();
    for(const base of this.prototypes.values())base.delete();
    this.prototypes.clear();
    this.entries=[];
  }
  build(oc:any,items:Item[],base?:any){
    const stretched=(item:Item):boolean=>item.children?item.children.some(stretched):
      !!(item.shape.independent||item.shape.archRatio||item.shape.deform||item.shape.source?.format==='step');
    this.adaptive=items.some(stretched);
    const present=new Map(this.entries.map(e=>[e.id,e]));
    const next:typeof this.entries=[];
    const prototypes=new Map<string,any>();
    const keepBase=(p:Primitive)=>{
      const key=JSON.stringify(intrinsic(p)),base=this.prototypes.get(key);
      if(base)prototypes.set(key,base);
    };
    const leaf=(item:Block)=>{
      const p=item.shape;
      if(!hasDetails(p))return block(oc,item);
      const local=intrinsic(p),key=JSON.stringify(local);
      let base=prototypes.get(key);
      if(!base){
        base=block(oc,{...item,shape:local,z:0});
        prototypes.set(key,base);
      }
      return scoped(keep=>{
        const tr=keep(new oc.gp_Trsf_1()),[u,v,w]=orientation(p);
        tr.SetValues(u[0],v[0],w[0],p.x,u[1],v[1],w[1],p.y,u[2],v[2],w[2],item.z);
        return keep(new oc.BRepBuilderAPI_Transform_2(base,tr,false)).Shape();
      });
    };
    const output=new oc.TopoDS_Compound();
    const builder=new oc.BRep_Builder();
    try{
      builder.MakeCompound(output);
      if(base)builder.Add(output,base);
      for(const item of flattened(items)){
        const key=JSON.stringify(solidInput(item,keepBase));
        const prior=present.get(item.id);
        const entry=prior?.key===key?prior:{id:item.id,key,shape:solid(oc,item,leaf),tool:!!item.shape?.cut};
        next.push(entry);
        // Loose holes are manipulators, not additive material in a Part.
        if(!entry.tool)builder.Add(output,entry.shape);
      }
      for(const entry of this.entries)if(!next.includes(entry))entry.shape.delete();
      releaseUnused(this.prototypes,prototypes);
      this.prototypes=prototypes;
      this.entries=next;
      return output;
    }catch(error){
      output.delete();
      for(const e of next)if(!this.entries.includes(e))e.shape.delete();
      releaseUnused(prototypes,this.prototypes);
      throw error;
    }finally{builder.delete();}
  }
}
