import {actionId,constructionTools} from '../../contracts/construction';
import {inspectionLabels} from './inspectionLabels';

const ids=new Map(Object.entries(constructionTools).map(([id,t])=>[t.title,actionId(id)]));
for(const [id,title] of Object.entries(inspectionLabels))ids.set(title,id);
ids.set('МЦХ модели','part.measure');
ids.set('Паз','sketch.slot');
ids.set('Скругление','part.datum.corner');
ids.set('Коническая кривая','sketch.conic');

export function kompasGeometryId(label:string):string|null{
  return ids.get(label)??null;
}
