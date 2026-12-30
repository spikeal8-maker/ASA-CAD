import type {CadPartDocument} from '../../contracts/document';
import {rebindObjectReferences} from './ObjectReferences';
import {objectsOf,validateObjects,type Item} from '../../contracts/objects';
import {minus,plus,dot,times,orientation,type V3} from '../../contracts/spatial';
import {stockProfile} from './ProfileReferences';

/** A support is explicitly picked on the base prism. Moving the object off it
 * or tilting the object releases the contact. Free objects never snap by proximity. */
export function hasWorkplane(doc:CadPartDocument){
  const first=doc.features[0];
  const linked=(o:Item):boolean=>o.children?o.children.some(linked):o.planeSupport===first.id;
  return first?.type==='extrude'&&!first.suppressed&&objectsOf(doc)?.some(linked);
}

export function watchWorkplane(doc:CadPartDocument){
  const first=doc.features[0];
  const inclined=()=>first?.parameters.endPlane||first?.parameters.slopeU||first?.parameters.slopeV;
  if(!hasWorkplane(doc))return;
  const before=stockProfile(doc,first.parameters);
  if(!before||inclined())return;
  return ()=>{
    const after=stockProfile(doc,doc.features[0].parameters);
    if(!after||inclined())return;
    const still:V3=[0,0,0];
    const shifts=new Map<string,V3>();
    const source=objectsOf(doc)!;
    const find=(o:Item):void=>{
      if(o.children){o.children.forEach(find);return;}
      if(o.planeSupport!==first.id||o.shape.wrapLink)return;
      const base:V3=[o.shape.x,o.shape.y,o.z],n=orientation(o.shape)[2];
      const axis=before.axes.findIndex(a=>Math.abs(dot(a,n))>1-1e-8);
      if(axis<0||axis!==2&&before.shape.kind==='cylinder')return;
      const d=dot(minus(base,before.center),n);
      if(Math.abs(Math.abs(d)-before.size[axis]/2)>1e-5)return;
      const change=dot(minus(after.center,before.center),n)+Math.sign(d)*(after.size[axis]-before.size[axis])/2;
      const delta=times(n,change);
      if(Math.abs(change)>1e-9)shifts.set(o.id,delta);
    };
    source.forEach(find);
    if(!shifts.size)return;
    // A linked inscription travels with its cylinder even if stored outside
    // the group. Descendants of a rigid group must share one displacement,
    // including descendants nested in ordinary free groups.
    const deltaFor=(o:Item):V3=>shifts.get(o.shape?.wrapLink?.host??o.id)??still;
    const uniform=(o:Item):V3=>{
      if(!o.children)return deltaFor(o);
      const deltas=o.children.map(uniform);
      if(deltas.some(d=>Math.hypot(...minus(d,deltas[0]))>1e-8))
        throw Error('Составное тело опирается на разные грани. Разгруппируйте его перед изменением опоры.');
      return deltas[0];
    };
    const move=(o:Item):Item=>{
      if(o.children){
        const delta=o.pattern||o.mode!=='group'?uniform(o):still;
        const pattern=o.pattern;
        return {...o,children:o.children.map(move),...pattern?.kind==='circular'&&
          {pattern:{...pattern,origin:plus(pattern.origin,delta)}}};
      }
      const delta=deltaFor(o);
      if(delta===still)return o;
      const [x,y,z]=plus([o.shape.x,o.shape.y,o.z],delta);
      return {...o,z,shape:{...o.shape,x,y}};
    };
    const next=source.map(move);
    validateObjects(next);
    rebindObjectReferences(doc,next,'object');
    doc.features.find(f=>f.type==='objects')!.parameters.objects=next;
  };
}
