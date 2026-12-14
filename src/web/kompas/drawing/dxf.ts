import { angle, distance, polar, type DraftEntity, type DraftGeometry, type Point, validateDraft } from '../../../contracts/drafting';
import { createEmptyCadDocument } from '../../../contracts/document';
import { createCadId, type CadDraftId } from '../../../contracts/ids';
import { vertices } from './geometry';

/** Small, explicit ASCII DXF subset. Coordinates are model millimetres, independent of plot scale. */
export function writeDxf(list:DraftEntity[]) {
  const data:(string|number)[]=[0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1009',9,'$MEASUREMENT',70,1,0,'ENDSEC',0,'SECTION',2,'ENTITIES'];
  const skip=new Set<string>();
  const xy=(p:Point)=>data.push(10,p[0],20,p[1],30,0);
  let emitted=0;
  for(const g of list) {
    if(g.style==='auxiliary')continue;
    const [a,b,c]=g.points;
    const header=(name:string)=>data.push(0,name,8,'0');
    if(g.type==='line'||g.type==='axis'){
      header('LINE');xy(a);data.push(11,b[0],21,b[1],31,0);
    }else if(g.type==='circle'||g.type==='arc'){
      header(g.type.toUpperCase());xy(a);data.push(40,distance(a,b));
      if(c)data.push(50,(360+angle(a,b)*180/Math.PI)%360,51,(360+angle(a,c)*180/Math.PI)%360);
    }else if(g.type==='point'){
      header('POINT');xy(a);
    }else if(['rectangle','polygon','polyline'].includes(g.type)){
      const v=vertices(g), closed=distance(v[0],v.at(-1)!)<1e-6;
      header('POLYLINE');data.push(66,1);xy([0,0]);data.push(70,closed?1:0);
      for(const p of closed?v.slice(0,-1):v){header('VERTEX');xy(p);data.push(70,0);}
      header('SEQEND');
    }else{skip.add(g.type==='ellipse'?'эллипсы':'размеры и надписи');continue;}
    if(g.centerMark||g.hatch||g.solid)skip.add('заливка, штриховка и центры');
    emitted++;
  }
  if(!emitted)throw Error('Для DXF на видимых слоях нет поддерживаемой геометрии');
  data.push(0,'ENDSEC',0,'EOF');
  return {text:data.join('\r\n')+'\r\n',omitted:[...skip],emitted};
}

type Record2d={name:string; fields:[number,string][]};
export function readDxf(raw:string,title:string) {
  const lines=raw.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
  if(lines.length%2 || raw.includes('\0'))throw Error('Нужен текстовый DXF с парными строками кода и значения');
  const records:Record2d[]=[];
  let active:Record2d|undefined, unit=1;
  for(let i=0;i<lines.length;i+=2){
    const code=Number(lines[i]), value=lines[i+1].trim();
    if(value==='$INSUNITS' && code===9){
      unit=({0:1,1:25.4,2:304.8,4:1,5:10,6:1000} as Record<number,number>)[Number(lines[i+3])];
      if(!unit)throw Error('Неизвестные единицы DXF');
    }
    if(code===0){ active={name:value,fields:[]};records.push(active); }
    else if(active)active.fields.push([code,value]);
  }
  const doc=createEmptyCadDocument('fragment',{title}), skipped=new Set<string>();
  function insert(g:DraftGeometry) {
    if(doc.entities.length>=8000)throw Error('Лимит импорта — 8000 объектов');
    doc.entities.push({...g,id:createCadId<CadDraftId>('draft')});
  }
  const field=(r:Record2d,n:number)=>r.fields.find(pair=>pair[0]===n)?.[1];
  const pt=(r:Record2d,n=0):Point=>[Number(field(r,10+n))*unit,Number(field(r,20+n))*unit];
  let i=records.findIndex(r=>r.name==='SECTION' && field(r,2)==='ENTITIES');
  if(i<0) throw Error('Раздел ENTITIES не найден');
  while(++i<records.length && records[i].name!=='ENDSEC') {
    const r=records[i], type=r.name, n=(k:number)=>Number(field(r,k)), a=pt(r);
    const style='main';
    if(r.fields.some(([k,v])=>[30,31,38,210,220].includes(k)&&Number(v)!==0||k===230&&Number(v)!==1))
      throw Error('Доступна только геометрия в плоскости XY');
    if(type==='LINE')insert({type:'line',style,points:[a,pt(r,1)]});
    else if(type==='POINT')insert({type:'point',style,points:[a]});
    else if(type==='CIRCLE'||type==='ARC') {
      const radius=n(40)*unit;
      if(!(radius>0))throw Error('Проверьте радиус в DXF');
      const p=(deg:number)=>polar(a,radius,deg*Math.PI/180);
      insert(type==='CIRCLE'?{type:'circle',style,points:[a,p(0)]}:{type:'arc',style,points:[a,p(n(50)),p(n(51))]});
    }else if(type==='POLYLINE'||type==='LWPOLYLINE'){
      const points:Point[]=[];
      const bulges:number[]=[];
      const check=(v:Record2d)=>{
        if(v.fields.some(([k,x])=>(k===30||k===38)&&Number(x)!==0))throw Error('Полилиния с высотой не поддерживается');
      };
      if(type==='POLYLINE'){
        if(n(70)&(8|16|64))throw Error('Объёмные полилинии не поддерживаются');
        while(records[i+1]?.name==='VERTEX'){const v=records[++i];check(v);bulges.push(Number(field(v,42)??0));points.push(pt(v));}
        if(records[++i]?.name!=='SEQEND')throw Error('Нет конца полилинии');
      }else{
        check(r);let x=NaN;
        for(const [code,value] of r.fields){if(code===10){x=Number(value);bulges.push(0);}if(code===42)bulges[bulges.length-1]=Number(value);if(code===20)points.push([x*unit,Number(value)*unit]);}
      }
      if(points.length && n(70)&1 && distance(points[0],points.at(-1)!)>1e-6)points.push(points[0]);
      if(bulges.some(v=>v!==0)){
        for(let j=1;j<points.length;j++){
          const a=points[j-1],b=points[j],k=bulges[j-1]??0;
          if(!Number.isFinite(k))throw Error('Неверная кривизна полилинии');
          if(distance(a,b)<1e-8)continue;
          if(Math.abs(k)<1e-10){insert({type:'line',style,points:[a,b]});continue;}
          // DXF bulge = tan(sweep/4). Our circular arcs run counterclockwise.
          const h=(1/k-k)/4;
          const o:Point=[(a[0]+b[0])/2-(b[1]-a[1])*h,(a[1]+b[1])/2+(b[0]-a[0])*h];
          insert({type:'arc',style,points:k>0?[o,a,b]:[o,b,a]});
        }
      }else insert({type:'polyline',style,points});
    }else skipped.add(type);
  }
  if(!doc.entities.length||!records[i]||records.at(-1)?.name!=='EOF')throw Error('Нет доступных объектов или файл неполный');
  validateDraft(doc);
  return {doc,skipped:[...skipped]};
}
