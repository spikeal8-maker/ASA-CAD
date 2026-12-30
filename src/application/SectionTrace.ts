import type { CadRenderModel } from '../contracts/render';
import type { DraftGeometry,Point } from '../contracts/drafting';
import type { SectionLayout } from '../contracts/sheetSection';
import {projectDrawing} from './drawingViews';
import {meshSection} from './meshSection';

function frame([a,b]:Point[]){
  const t=Math.atan2(b[1]-a[1],b[0]-a[0]),c=Math.cos(t),s=Math.sin(t);
  const local=([x,y]:Point):Point=>[(x-a[0])*c+(y-a[1])*s,(y-a[1])*c-(x-a[0])*s];
  const global=(u:number,v:number):Point=>[a[0]+u*c-v*s,a[1]+u*s+v*c];
  return {local,global};
}

// Flatten each parallel cutting plane into (distance along the XY line,
// height on the plane). Shearing before intersection preserves straight
// edges and puts Z=0 at the same elevation for every step.
export function sectionTrace(model:CadRenderModel,trace:Point[],inclination=0){
  const {local}=frame(trace),angle=inclination*Math.PI/180;
  const tangent=Math.tan(angle),slope=1/Math.cos(angle);
  const bounds={minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity};
  const meshes=model.meshes.map(m=>{
    const p=m.positions.slice();
    for(let i=0;i<p.length;i+=3){
      const [u,v]=local([p[i],p[i+1]]),z=p[i+2];
      p[i]=u;p[i+1]=v-z*tangent;p[i+2]=z*slope;
      bounds.minX=Math.min(bounds.minX,p[i]);bounds.maxX=Math.max(bounds.maxX,p[i]);
      bounds.minY=Math.min(bounds.minY,p[i+1]);bounds.maxY=Math.max(bounds.maxY,p[i+1]);
      bounds.minZ=Math.min(bounds.minZ,p[i+2]);bounds.maxZ=Math.max(bounds.maxZ,p[i+2]);
    }
    return {...m,positions:p};
  });
  const steps=trace.map(local),edges:[Point,Point][]=[],breaks:number[]=[];
  let open='';
  for(let i=0;i<steps.length;i+=2){
    const from=i?steps[i-1][0]:-Infinity,to=i+2<steps.length?steps[i+1][0]:Infinity;
    if(i)breaks.push(from);
    const slice=meshSection({runtimeRevision:'',meshes,bounds},1,steps[i][1]);
    if(slice.open)open=slice.open;
    for(const loop of slice.contours)for(let k=1;k<loop.length;k++){
      let a=loop[k-1],b=loop[k];
      if(a[0]>b[0])[a,b]=[b,a];
      if(b[0]<=from||a[0]>=to)continue;
      const at=(u:number):Point=>[u,a[1]+(b[1]-a[1])*(u-a[0])/(b[0]-a[0])];
      edges.push([a[0]<from?at(from):a,b[0]>to?at(to):b]);
    }
  }
  return {contours:join(edges,breaks),open,low:-Infinity,high:Infinity};
}

function join(edges:[Point,Point][],breaks:number[]){
  const adj=new Map<Point,Point[]>(),index=new Map<string,Point>();
  const vertex=(p:Point)=>{
    const key=p.map(v=>Math.round(v*1e5)).join(',');
    if(!index.has(key)){index.set(key,p);adj.set(p,[]);}
    return index.get(key)!;
  };
  const connect=(a:Point,b:Point)=>{
    if(a!==b){adj.get(a)!.push(b);adj.get(b)!.push(a);}
  };
  for(const [a,b] of edges)connect(vertex(a),vertex(b));
  const fail=()=>{throw Error('Неоднозначный контур. Сместите линию или переход ступени.');};
  // Endpoints present on both sides cancel. The odd endpoints delimit
  // exposed material only, avoiding a fictitious line inside solid walls.
  const ends=[...adj].filter(([,v])=>v.length===1).map(([p])=>p);
  for(const x of breaks){
    const cut=ends.filter(p=>Math.abs(p[0]-x)<1e-5).sort((a,b)=>a[1]-b[1]);
    if(cut.length%2)fail();
    for(let i=0;i<cut.length;i+=2)connect(cut[i],cut[i+1]);
  }
  const loops:Point[][]=[];
  for(const [p,links] of adj){
    if(!links.length)continue;
    let v=p,prev:Point|undefined;
    const loop=[p];
    do{
      const next:Point[]|undefined=adj.get(v);
      if(!next||next.length!==2)throw Error('Проверьте замкнутость сечения и положение линии.');
      adj.delete(v);
      const n:Point=next[0]===prev?next[1]:next[0];
      prev=v;v=n;loop.push(v);
    }while(v!==p);
    if(loop.length<4)fail();
    loops.push(loop);
  }
  return loops;
}

export function traceMarks(model:CadRenderModel,plan:SectionLayout,trace:Point[],width:number,unit:number){
  const {minX,minY,maxX,maxY}=model.bounds;
  const center:Point=plan.anchor??[plan.origin[0]-width/2-34*unit-(maxX-minX)/2,plan.origin[1]];
  const geometry:DraftGeometry[]=plan.anchor?[]:projectDrawing(model,'top',center,0,0);
  const {local,global}=frame(trace);
  const project=(u:number,v:number):Point=>{
    const [x,y]=global(u,v);
    return [center[0]+x-(minX+maxX)/2,center[1]+y-(minY+maxY)/2];
  };
  const limits=[minX,maxX].flatMap(x=>[minY,maxY].map(y=>local([x,y])[0]));
  const steps=trace.map(local);
  for(const sign of [-1,1]){
    const pos=(sign<0?Math.min(...limits):Math.max(...limits))+sign*8*unit;
    const v=steps[sign<0?0:steps.length-1][1];
    const mark=(a:number,b:number)=>project(pos+sign*a*unit,v+(plan.flip?-1:1)*b*unit);
    geometry.push({type:'line',style:'main',points:[mark(-5,0),mark(5,0)]},
      {type:'line',style:'main',points:[mark(1,-11),mark(1,0)]},
      {type:'polyline',style:'main',solid:true,points:[mark(1,0),mark(.25,-4),mark(1.75,-4),mark(1,0)]},
      {type:'text',style:'main',points:[mark(5,-9)],text:plan.letter,lettering:{align:'middle',height:5}});
  }
  for(let i=1;i<steps.length-1;i+=2){
    const [x,y]=steps[i],z=steps[i+1][1];
    const arm=Math.min(4*unit,(x-steps[i-1][0])*.4,(steps[i+2][0]-x)*.4);
    geometry.push({type:'polyline',style:'main',points:[project(x-arm,y),project(x,y),project(x,z),project(x+arm,z)]});
  }
  return geometry;
}
