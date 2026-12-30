import {angle,distance,type DraftEntity as Entity,type Point} from '../../../contracts/drafting';
import {baseLayer,type DraftLayer} from '../../../contracts/draftLayers';
import {tau,vertices} from '../../../contracts/curveBase';
import {at,degrees,dimension,dxfText,type Tags} from './DxfDimensions';
import {markers} from './DxfExtras';

function tables(layers:DraftLayer[],blocks:Map<string,Tags>,owner:(s:string)=>string,id:()=>string){
  const out:Tags=[];
  const table=(kind:string,sub:string,rows:Tags[])=>{
    const ref=id();
    out.push(0,'TABLE',2,kind,5,ref,330,'0',100,'AcDbSymbolTable',70,rows.length);
    for(const [name,...fields] of rows){
      const dim=kind==='DIMSTYLE';
      out.push(0,kind,dim?105:5,kind==='BLOCK_RECORD'?owner(String(name)):id(),330,ref,100,'AcDbSymbolTableRecord',
        100,'AcDb'+sub,2,name,70,0,...fields);
    }
    out.push(0,'ENDTAB');
  };
  table('LTYPE','LinetypeTableRecord',['ByLayer','ByBlock','Continuous','DASHED','CENTER'].map((name,i)=>{
    const seq=i===3?[4,-2]:i===4?[8,-2,1,-2]:[];
    return [name,3,name,72,65,73,seq.length,40,seq.reduce((a,b)=>a+Math.abs(b),0),...seq.flatMap(n=>[49,n,74,0])];
  }));
  table('LAYER','LayerTableRecord',layers.map(l=>[l.name,62,l.visible?7:-7,6,'Continuous',370,-3]));
  table('STYLE','TextStyleTableRecord',[['Standard',40,0,41,1,50,0,71,0,42,3.5,3,'arial.ttf',4,'']]);
  table('APPID','RegAppTableRecord',[['ASACAD']]);
  table('DIMSTYLE','DimStyleTableRecord',[['Standard',40,1,41,3,140,3.5,271,2]]);
  table('BLOCK_RECORD','BlockTableRecord',[...blocks.keys()].map(name=>[name,280,1,281,0]));
  return out;
}
function ellipse([a,b]:Point[]){
  const x=Math.abs(a[0]-b[0]),y=Math.abs(a[1]-b[1]);
  return {major:(x>y?[x,0]:[0,y]) as Point,ratio:Math.min(x,y)/Math.max(x,y)};
}
function hatch(g:Entity,u:number){
  const [a,b]=g.points,fill=!!g.solid;
  const xy=([x,y]:Point,i=0)=>[10+i,x,20+i,y];
  const p=vertices(g).slice(0,-1);
  const boundary=g.type==='circle'?[92,1,93,1,72,2,...xy(a),40,distance(a,b),50,0,51,360,73,1]:
    g.type==='ellipse'?[92,1,93,1,72,3,...xy(a),...xy(ellipse(g.points).major,1),40,ellipse(g.points).ratio,50,0,51,360,73,1]:
    [92,3,72,0,73,1,93,p.length,...p.flatMap(q=>xy(q))];
  return [100,'AcDbHatch',...at([0,0]),210,0,220,0,230,1,2,fill?'SOLID':'ANSI31',70,fill?1:0,71,0,
    91,1,...boundary,97,0,75,0,76,1,...fill?[]:[52,0,41,u,77,0,78,1,53,45,43,0,44,0,45,-2.245*u,46,2.245*u,79,0],98,0];
}

export function writeDxf(list:Entity[],layers:DraftLayer[]=[],scale=1){
  if(!list.length)throw Error('Для DXF на листе нет объектов');
  const ids=new Map<string,string>();
  let seq=32;
  const id=()=>(seq++).toString(16).toUpperCase();
  const owner=(name:string)=>{if(!ids.has(name))ids.set(name,id());return ids.get(name)!;};
  const blocks=new Map<string,Tags>([['*Model_Space',[]],['*Paper_Space',[]]]);
  const body:Tags=[],unit=1/scale;
  const names=new Map([[baseLayer,'0']]);
  for(const name of [...layers.map(l=>l.name),...list.map(g=>g.layer??baseLayer)]){
    if(names.has(name))continue;
    if(name==='0'||/[<>/\\":;?*|=,`\u0000-\u001f]/.test(name)||name!==name.trim()||
      [...names.values()].some(s=>s.toLowerCase()===name.toLowerCase()))
      throw Error('Для DXF укажите уникальное допустимое имя слоя вместо «'+name+'»');
    names.set(name,name);
  }
  const header=(kind:string,block:string,layer='0')=>[0,kind,5,id(),330,owner(block),100,'AcDbEntity',8,layer];
  for(const g of list){
    const [a,b,c]=g.points;
    const emit=(kind:string,t:Tags,extra=false)=>{
      const style=g.type==='axis'?'center':g.style;
      body.push(...header(kind,'*Model_Space',names.get(g.layer??baseLayer)),6,style==='dashed'?'DASHED':
        style==='center'?'CENTER':'Continuous',370,style==='main'?50:18,...t,...markers(g,extra));
    };
    if(g.hatch||g.solid)emit('HATCH',hatch(g,unit),true);
    if(g.type==='line'||g.type==='axis')emit('LINE',[100,'AcDbLine',...at(a),...at(b,1)]);
    else if(g.type==='point')emit('POINT',[100,'AcDbPoint',...at(a)]);
    else if(g.type==='ellipse'){
      const {major,ratio}=ellipse(g.points);
      emit('ELLIPSE',[100,'AcDbEllipse',...at(a),...at(major,1),40,ratio,41,0,42,tau]);
    }else if(g.type==='arc'||g.type==='circle'){
      emit(g.type.toUpperCase(),[100,'AcDbCircle',...at(a),40,distance(a,b),
        ...c?[100,'AcDbArc',50,degrees(angle(a,b)),51,degrees(angle(a,c))]:[]]);
      if(g.centerMark)for(const d of [0,1]){
        const v=distance(a,b)+3*unit,p=(s:number):Point=>[a[0]+s*(1-d),a[1]+s*d];
        emit('LINE',[100,'AcDbLine',...at(p(v)),...at(p(-v),1)],true);
      }
    }else if(g.type==='text'||g.type==='leader'){
      if(g.type==='leader')emit('LINE',[100,'AcDbLine',...at(a),...at(b,1)],true);
      const f=g.lettering;
      emit('TEXT',dxfText(b??a,g.text!,(f?.height??3.5)*unit,f?.rotation,f?.align,f?.upright));
    }else if(['rectangle','polygon','polyline'].includes(g.type)){
      const p=[...vertices(g)],closed=distance(p[0],p.at(-1)!)<1e-6;
      if(closed)p.pop();
      emit('LWPOLYLINE',[100,'AcDbPolyline',90,p.length,70,closed?1:0,...p.flatMap(([x,y])=>[10,x,20,y])]);
    }else{
      const name='*D'+blocks.size,t:Tags=[];
      blocks.set(name,t);
      emit('DIMENSION',dimension(g,list,name,(kind,tags)=>t.push(...header(kind,name),...tags),unit));
    }
  }
  const records:Tags=[];
  for(const [name,items] of blocks){
    records.push(...header('BLOCK',name),100,'AcDbBlockBegin',2,name,70,name.startsWith('*D')?1:0,...at([0,0]),3,name,1,'',
      ...items,...header('ENDBLK',name),100,'AcDbBlockEnd');
  }
  const table=tables([...names.values()].map(name=>({name,visible:layers.find(l=>l.name===name)?.visible??true})),blocks,owner,id);
  const text=[0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1021',9,'$HANDSEED',5,id(),9,'$INSUNITS',70,4,0,'ENDSEC',
    0,'SECTION',2,'TABLES',...table,0,'ENDSEC',0,'SECTION',2,'BLOCKS',...records,0,'ENDSEC',
    0,'SECTION',2,'ENTITIES',...body,0,'ENDSEC',0,'EOF',''].join('\r\n');
  if(new TextEncoder().encode(text).length>5*1024*1024)throw Error('DXF превышает предел повторного открытия 5 МБ');
  return {text,emitted:list.length,omitted:[] as string[]};
}
