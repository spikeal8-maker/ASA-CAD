import type {CadFeature,CadPartDocument} from './document';
import type {CadHoleModifier} from './holeModifier';
import type {CadSketchEntityId} from './ids';
import {patternCopyIds} from './sketchPatterns';

export interface OperationField {
  key:string; name:string; value:number; angle:boolean; signed:boolean;
  circle?:CadSketchEntityId; coordinate?:0|1;
}

/** Only dimensions already present on a particular generator can be changed.
 * Axis, support, extent mode and entity IDs are never accepted as numeric input. */
export function operationFields(f:CadFeature,part?:Readonly<CadPartDocument>):OperationField[]{
  if(f.suppressed)return [];
  const p=f.parameters;
  const fields:OperationField[]=[];
  const add=(key:string,name:string,angle=false,signed=false,value:unknown=p[key])=>{
    if(typeof value==='number'&&Number.isFinite(value))fields.push({key,name,value,angle,signed});
  };
  switch(f.type){
    case 'fillet':add('radius','Радиус');break;
    case 'chamfer':add('distance','Расстояние');break;
    case 'shell':add('thickness','Толщина стенки');break;
    case 'face-prism':add('offset','Смещение грани',false,true);break;
    case 'draft':add('angle','Угол уклона',true,true);break;
    case 'revolve':
    case 'cut-revolve':add('angle','Угол вращения',true);break;
    case 'extrude':
      if(!p.endPlane)add('distance','Высота выдавливания');
      if(p.backDistance)add('backDistance','Вторая сторона');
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
  if(part&&(f.type==='extrude'||f.type==='cut-extrude')){
    const profile=part.sketches.find(s=>s.id===p.sketchId);
    if(!profile)return fields;
    const derived=patternCopyIds(profile);
    for(const link of profile.projections??[])for(const id of link.outputs)derived.add(id);
    const simple=profile.entities.length-derived.size===1;
    const dimensions=part.dimensions.filter(d=>profile.dimensionIds.includes(d.id));
    const constraints=part.constraints.filter(c=>profile.constraintIds.includes(c.id));
    let number=0;
    for(const entity of profile.entities){
      if(entity.type!=='circle'||derived.has(entity.id))continue;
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
      fields.push({key:'profile.diameter'+suffix,name,value,circle,angle:false,signed:false});
      if(linked.length||dims.some(dim=>dim!==d))continue;
      for(const coordinate of [0,1] as const){
        const axis=coordinate===0?'X':'Y';
        fields.push({key:'profile.'+axis+suffix,name:simple?'Центр '+axis:'Центр '+number+' · '+axis,value:entity.data.center[coordinate],
          circle,coordinate,angle:false,signed:true});
      }
    }
  }
  return fields;
}
