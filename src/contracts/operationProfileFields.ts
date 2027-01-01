import type {CadConstraint,CadDimension,CadPartDocument,CadSketch} from './document';
import type {CadRevolveAxis} from './commands';
import type {CadSketchEntityId} from './ids';
import {formulaRows} from './dimensionExpressions';
import type {OperationField} from './operationFields';

type Fields=OperationField[];
type Profile=Readonly<CadSketch>;

/** Use numeric select values for the form, but store the original line id.
 * The table of choices is part of the editor's stale-input check. */
export function revolutionAxis(fields:Fields,profile:Profile,current:unknown){
  const options:{value:number;label:string;axis:CadRevolveAxis}[]=[
    {value:0,label:'Горизонтальная',axis:'horizontal'},
    {value:1,label:'Вертикальная',axis:'vertical'},
  ];
  let value=options.find(o=>o.axis===current)?.value;
  for(const e of profile.entities){
    if(e.type!=='line')continue;
    const index=options.length;
    if(current&&typeof current==='object'&&'entityId' in current&&current.entityId===e.id)value=index;
    options.push({value:index,label:(e.data.construction?'Осевая ':'Отрезок ')+(index-1),axis:{entityId:e.id}});
  }
  if(value!==undefined)fields.push({key:'axis',name:'Ось вращения',unit:'direction',value,options,angle:false,signed:false});
}

function patternFields(fields:Fields,profile:Profile){
  for(const [index,p] of (profile.patterns??[]).entries()){
    const grid=p.mode==='sketch.patternGrid';
    const group=(grid?'Массив по сетке ':'Круговой массив ')+(index+1);
    const add=(key:string,name:string,extra:Partial<OperationField>,value=p.values[key])=>{
      fields.push({key:'pattern.'+p.id+'.'+key,value,name,group,angle:false,signed:false,
        pattern:{id:p.id,key},...extra});
    };
    if(grid){
      add('cols','Столбцы',{unit:'count',min:1,max:100});
      add('rows','Строки',{unit:'count',min:1,max:100});
      add('dx','Шаг X',{signed:true,min:-100000});
      add('dy','Шаг Y',{signed:true,min:-100000});
    }else{
      add('count','Количество',{unit:'count',min:2,max:100});
      add('angle','Угол массива',{signed:true,angle:true,min:-360,max:360});
      add('centerX','Центр массива X',{signed:true,min:-100000},p.anchor[0]);
      add('centerY','Центр массива Y',{signed:true,min:-100000},p.anchor[1]);
    }
  }
}

function rectangleFields(fields:Fields,s:Profile,dims:CadDimension[],constraints:CadConstraint[]){
  if(s.patterns?.length||s.projections?.length||s.entities.length!==4||
    s.entities.some((e,i)=>e.type!=='line'||e.data.construction||e.data.role!=='rectangle-edge-'+i)||
    constraints.length!==8||dims.some(d=>d.type!=='linear'||d.entityIds.length!==1))return;
  for(const [i,e] of s.entities.entries()){
    if(!constraints.some(c=>c.type===(i%2?'vertical':'horizontal')&&c.entityIds[0]===e.id)||
       !constraints.some(c=>c.type==='coincident'&&c.entityIds[0]===e.id&&
         c.entityIds[1]===s.entities[(i+1)%4].id))return;
  }
  for(const i of [0,1] as const){
    const edge=s.entities[i];
    if(edge.type!=='line')continue;
    const axis=dims.filter(d=>[edge.id,s.entities[i+2].id].includes(d.entityIds[0]));
    if(axis.length>1||axis.length&&!axis[0].driving)continue;
    const d=axis[0];
    const value=d?.value??Math.abs(edge.data.to[i]-edge.data.from[i]);
    fields.push({key:i?'profile.height':'profile.width',group:'Профиль',
      name:i?'Длина профиля':'Ширина профиля',value,angle:false,signed:false,
      edge:edge.id,dimension:d?.id});
  }
}

const names={linear:'Длина',radius:'Радиус',diameter:'Диаметр',angular:'Угол',horizontal:'По горизонтали',vertical:'По вертикали'};

export function profileFields(fields:Fields,part:Readonly<CadPartDocument>,profile:Profile,dimensions:CadDimension[],
  constraints:CadConstraint[],derived:Set<CadSketchEntityId>){
  rectangleFields(fields,profile,dimensions,constraints);
  const included=new Set(fields.map(f=>f.dimension));
  const fixed=new Set(constraints.filter(c=>c.type==='fixed').flatMap(c=>c.entityIds));
  for(const [index,d] of dimensions.entries()){
    if(!d.driving||included.has(d.id)||d.entityIds.some(id=>derived.has(id)||fixed.has(id)))continue;
    // Circle drivers are exposed with the circle above, or withheld when ambiguous.
    if((d.type==='diameter'||d.type==='radius')&&profile.entities.some(e=>e.id===d.entityIds[0]&&e.type==='circle'))continue;
    const name=d.name==='width'?'Ширина':d.name==='height'?'Высота':d.name||names[d.type];
    fields.push({key:'dimension.'+d.id,name:name+' · '+(index+1),
      group:'Размеры эскиза',value:d.value,angle:d.type==='angular',signed:false,dimension:d.id});
  }
  if(part.metadata.dimensionExpressions!==undefined){
    let expressions:Map<string,string>;
    try{expressions=new Map(formulaRows(part).map(d=>[d.id,d.expression]));}
    catch{
      // The tree must still open for inspection/export; never turn a broken
      // expression into a new independent driving dimension.
      for(const field of fields)if(field.dimension)field.formula='Повреждена таблица формул';
      patternFields(fields,profile);
      return;
    }
    const radii=new Set(dimensions.filter(d=>d.type==='radius').map(d=>d.id));
    for(const f of fields){
      const formula=f.dimension&&expressions.get(f.dimension);
      if(formula)f.formula=f.circle&&f.dimension&&radii.has(f.dimension)?'2 × ('+formula.replace(/^\s*=/,'')+')':formula;
    }
  }
  patternFields(fields,profile);
}
