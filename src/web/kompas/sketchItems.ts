import type {CadSketch} from '../../contracts/sketch';
import {profileSources} from '../../application/commands/StretchRoundProfile';

const names={line:'Отрезок',circle:'Окружность',arc:'Дуга',
  'sketch.spline':'Сплайн по точкам','sketch.controlSpline':'Управляющий сплайн','sketch.conic':'Коническая кривая','sketch.ellipse':'Эллипс'};

/** Each stored curve gets one editable row, irrespective of tessellation. */
export function* sketchItems(s:CadSketch){
  const round=new Set(profileSources(s).map(e=>e.id));
  const sources=new Map(s.curves?.map(c=>[c.outputs[0],c]));
  const chords=new Set(s.curves?.flatMap(c=>c.outputs));
  const count=new Map<string,number>();
  for(const entity of s.entities){
    const c=sources.get(entity.id);
    if(!c&&chords.has(entity.id))continue;
    const kind=c?.mode??entity.type;
    const n=(count.get(kind)??0)+1;
    count.set(kind,n);
    const icon=c?c.mode==='sketch.conic'?'conic':c.mode==='sketch.ellipse'?'circle':'spline':entity.type;
    yield {entity,kind,icon,label:names[kind]+' '+n,editable:!!c||round.has(entity.id)};
  }
}
