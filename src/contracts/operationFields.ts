import type {CadFeature,CadPartDocument} from './document';
import type {CadHoleModifier} from './holeModifier';

export interface OperationField {
  key:string; name:string; value:number; angle:boolean; signed:boolean;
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
    case 'extrude':add('distance','Высота выдавливания');break;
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
    const circle=profile?.entities[0];
    if(profile&&profile.entities.length===1&&circle?.type==='circle'&&!profile.constraintIds.length){
      const ids=profile.dimensionIds;
      const d=ids.length===1&&part.dimensions.find(v=>v.id===ids[0]);
      if(!ids.length||d&&d.driving&&d.type==='diameter'&&d.entityIds[0]===circle.id)
        add('profile.diameter',f.type==='cut-extrude'?'Диаметр отверстия':'Диаметр профиля',false,false,d?d.value:circle.data.diameter);
    }
  }
  return fields;
}
