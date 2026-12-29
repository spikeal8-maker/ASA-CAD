import type {CadPartDocument} from '../../contracts/document';
import {excludedOf,objectsOf,type Item} from '../../contracts/objects';
import {construct,type Construction} from '../../contracts/construction';
import {plus,minus,type V3} from '../../contracts/spatial';
import {objectsFeature} from './ObjectsFeature';

/** Rigid point joint with a user offset. Move every dependent instance in a
 * single source edit; reject an invalid removal instead of detaching it. */
export function updateAnchors(part:CadPartDocument,old:Construction,next?:Construction){
  const before=construct(old.tool,old.values).points![0];
  const delta=next?minus([...construct(next.tool,next.values).points![0]],[...before]):undefined;
  let changed=false;
  function move(item:Item,active=false):Item{
    if(item.children&&item.component?.anchor===old.id)active=true;
    if(active){
      if(!delta)throw Error('Начало соединения используется компонентом');
      if(item.locked)throw Error('Разблокируйте компонент перед сменой начала соединения');
      changed=true;
      if(!item.children)return {...item,z:item.z+delta[2],shape:{...item.shape,x:item.shape.x+delta[0],y:item.shape.y+delta[1]}};
    }
    if(!item.children)return item;
    const pattern=item.pattern;
    const center=active&&pattern?.kind==='circular'?{pattern:{...pattern,origin:plus(pattern.origin,delta as V3)}}:{};
    return {...item,...center,children:item.children.map(i=>move(i,active))};
  }
  const objects=objectsOf(part)?.map(i=>move(i))??[];
  const excluded=excludedOf(part).map(i=>move(i));
  if(!changed)return false;
  objectsFeature(part,{id:'feature.objects',payload:{objects,excluded}});
  return true;
}
