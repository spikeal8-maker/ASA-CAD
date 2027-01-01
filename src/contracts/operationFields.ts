import type {CadFeature,CadPartDocument} from './document';
import type {CadRevolveAxis} from './commands';
import type {CadHoleModifier} from './holeModifier';
import type {CadDimensionId,CadSketchEntityId} from './ids';
import {patternCopyIds} from './sketchPatterns';
import {profileFields,revolutionAxis} from './operationProfileFields';

export interface OperationField {
  key:string; name:string; value:number; angle:boolean; signed:boolean;
  circle?:CadSketchEntityId; coordinate?:0|1;
  group?:string; unit?:'count'|'ratio'|'direction';
  options?:readonly {value:number;label:string;axis?:CadRevolveAxis}[];
  min?:number; max?:number;
  dimension?:CadDimensionId; edge?:CadSketchEntityId; formula?:string;
  pattern?:{id:string;key:string};
}

/** Expose supported parameters of the existing generator. Synthetic fields use
 * stable sketch ids. Only explicitly listed numeric choices can change a mode. */
export function operationFields(f:CadFeature,part?:Readonly<CadPartDocument>):OperationField[]{
  if(f.suppressed)return [];
  const p=f.parameters;
  const fields:OperationField[]=[];
  const add=(key:string,name:string,angle=false,signed=false,value:unknown=p[key])=>{
    if(typeof value==='number'&&Number.isFinite(value))fields.push({key,name,value,angle,signed});
  };
  const direction=(symmetric=false)=>{
    const options=[{value:1,label:'Прямое'},{value:-1,label:'Обратное'}];
    if(symmetric)options.push({value:0,label:'Симметрично'});
    fields.push({key:'direction',name:'Направление',unit:'direction',angle:false,signed:true,
      value:p.reverse?-1:p.symmetric?0:1,options});
  };
  switch(f.type){
    case 'fillet':add('radius','Радиус');break;
    case 'chamfer':add('distance','Расстояние');break;
    case 'shell':add('thickness','Толщина стенки');break;
    case 'face-prism':add('offset','Смещение грани',false,true);break;
    case 'edit-faces':
      if(p.operation==='split'||p.operation==='silhouette'){
        fields.push({key:'axis',name:'Ось разделения',value:Number(p.axis),unit:'direction',angle:false,signed:false,
          options:['X','Y','Z'].map((label,value)=>({label,value}))});
        if(p.operation==='split')fields.push({key:'offset',name:'Смещение разделения',value:Number(p.offset),
          signed:true,angle:false,min:-100000,max:100000});
      }
      break;
    case 'draft':add('angle','Угол уклона',true,true);break;
    case 'revolve':
    case 'cut-revolve':add('angle','Угол вращения',true);direction();break;
    case 'extrude':
      if(!p.endPlane)add('distance','Высота выдавливания');
      if(p.start===undefined){
        direction(!p.endPlane);
        fields.push({key:'backDistance',name:'Вторая сторона',value:Number(p.backDistance??0),
          angle:false,signed:false,min:0,max:100000});
        for(const [key,name] of [['slopeU','Сдвиг U'],['slopeV','Сдвиг V']])
          fields.push({key,name,group:'Наклон',value:Number(p[key]??0),angle:false,signed:true,
            unit:'ratio',min:-100,max:100});
      }
      break;
    case 'cut-extrude':{
      if(p.end==='blind')add('distance','Глубина выреза');
      if(p.bottom==='cone')add('coneAngle','Угол конуса',true);
      const h=p.hole as CadHoleModifier|undefined;
      if(h){
        const counter=h.kind==='counterbore';
        add('hole.diameter',counter?'Диаметр цековки':'Диаметр зенковки',false,false,h.diameter);
        if(counter)add('hole.depth','Глубина цековки',false,false,h.depth);
        else add('hole.angle','Угол зенковки',true,false,h.angle);
      }
    }
  }
  if(part&&['extrude','cut-extrude','revolve','cut-revolve'].includes(f.type)){
    const profile=part.sketches.find(s=>s.id===p.sketchId);
    if(!profile)return fields;
    if(f.type==='revolve'||f.type==='cut-revolve')revolutionAxis(fields,profile,p.axis);
    const derived=patternCopyIds(profile);
    for(const link of profile.projections??[])for(const id of link.outputs)derived.add(id);
    const simple=profile.entities.length-derived.size===1;
    const dimensions=part.dimensions.filter(d=>profile.dimensionIds.includes(d.id));
    const constraints=part.constraints.filter(c=>profile.constraintIds.includes(c.id));
    let number=0;
    for(const entity of profile.entities){
      if(entity.type!=='circle'||entity.data.construction||derived.has(entity.id))continue;
      const circle=entity.id;
      number++;
      const linked=constraints.filter(c=>c.entityIds.some(id=>id===circle));
      const dims=dimensions.filter(d=>d.entityIds.some(id=>id===circle));
      const drivers=dims.filter(d=>d.driving&&(d.type==='diameter'||d.type==='radius'));
      // Never create a competing driver for a dependent or fixed curve.
      if(drivers.length>1||linked.some(c=>c.type==='fixed')||
         !drivers.length&&(linked.some(c=>c.type!=='concentric')||dims.length))continue;
      const d=drivers[0];
      const value=d?d.value*(d.type==='radius'?2:1):entity.data.diameter;
      const suffix=simple?'':'.'+circle;
      const name=simple?(f.type==='cut-extrude'?'Диаметр отверстия':'Диаметр профиля'):'Диаметр '+number;
      fields.push({key:'profile.diameter'+suffix,name,value,circle,angle:false,signed:false,dimension:d?.id});
      if(linked.length||dims.some(dim=>dim!==d))continue;
      for(const coordinate of [0,1] as const){
        const axis=coordinate===0?'X':'Y';
        fields.push({key:'profile.'+axis+suffix,name:simple?'Центр '+axis:'Центр '+number+' · '+axis,value:entity.data.center[coordinate],
          circle,coordinate,angle:false,signed:true});
      }
    }
    profileFields(fields,part,profile,dimensions,constraints,derived);
  }
  return fields;
}
