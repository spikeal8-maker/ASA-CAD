import type {Item} from '../../contracts/objects';
import type {CadRenderMesh} from '../../contracts/render';
import {apply,compose,dot,identity,minus,plus,times,type Basis,type V3} from '../../contracts/spatial';
import {asymmetric} from '../../contracts/primitive';
import {reflectedLayout} from '../../contracts/patternGuide';
import {support} from './PlaneContact';
import {rigid} from './spatialItems';
import type {Motion} from './ObjectView';

export type Preview=Map<string,Motion>;
const flipX:Basis=[[-1,0,0],[0,1,0],[0,0,1]];

/** Arbitrary world-space mirrors of a label alone can put its support
 * outside the unchanged wall. Require the support in the same operation. */
export function mirrorReason(items:Item[]){
  const hosts=new Set<string>(),links:string[]=[];
  function visit(c:Item):void{
    if(c.children)return c.children.forEach(visit);
    hosts.add(c.id);
    if(c.shape.wrapLink)links.push(c.shape.wrapLink.host);
  }
  items.forEach(visit);
  if(links.some(id=>!hosts.has(id)))return 'Для отражения выделите надпись вместе с опорой или снимите привязку';
}

/** S * B * Rz(a) = (S * B * flipX) * Rz(-a) * flipX.
 * Keep local frames right handed. Reflect the primitive's local X profile
 * only when it lacks that symmetry. A circular axis is a pseudovector. */
export function reflect(item:Item,origin:V3,S:Basis):Item{
  const reason=mirrorReason([item]);
  if(reason)throw Error(reason);
  return reflectMember(item,origin,S);
}

function reflectMember(item:Item,origin:V3,S:Basis):Item{
  const vector=(v:V3)=>apply(S,v);
  const point=(v:V3)=>plus(origin,vector(minus(v,origin)));
  if(item.children){
    const p=item.pattern;
    const pattern=!p?undefined:p.kind==='linear'?{...p,step:vector(p.step)}:
      p.kind==='positions'?reflectedLayout(p,vector):
      {...p,origin:point(p.origin),axis:times(vector(p.axis),-1)};
    return {...item,...(pattern&&{pattern}),children:item.children.map(c=>reflectMember(c,origin,S))};
  }
  const p=item.shape;
  const [x,y,z]=point([p.x,p.y,item.z]);
  const basis=compose(S,compose(p.basis??identity,flipX));
  const stretch=p.deform&&{deform:compose(flipX,compose(p.deform,flipX))};
  // The mirrored host keeps right-handed axes by reversing local X.
  // The contact's azimuth is measured from that same axis.
  const contact=p.wrapLink&&{wrapLink:{...p.wrapLink,azimuth:Math.PI-p.wrapLink.azimuth}};
  return {...item,z,shape:{...p,...stretch,...contact,x,y,basis,angle:-p.angle,...(asymmetric(p.kind)&&{flip:!p.flip})}};
}

export function fieldGeometry(items:Item[],axes:Basis,meshes:Map<string,CadRenderMesh>,anchor?:string){
  const limits=items.map(item=>axes.map(a=>[support(item,a,meshes),-support(item,times(a,-1),meshes)]));
  const fixed=items.findIndex(c=>c.id===anchor);
  const box=axes.map((_,j)=>[Math.min(...limits.map(b=>b[j][0])),Math.max(...limits.map(b=>b[j][1]))]);
  const at=(span:number[],t:number)=>span[0]*(1-t)+span[1]*t;
  const point=(x:number,y:number,z:number)=>apply(axes,box.map((span,j)=>at(span,[x,y,z][j])) as V3);
  function plan(mirror:boolean,j:number,t:number){
    const reason=mirror&&mirrorReason(items);
    if(reason)throw Error(reason);
    const target=at((fixed<0?box:limits[fixed])[j],t);
    const a=axes[j];
    const S=identity.map(e=>{
      const d=dot(a,e);
      return minus(e,times(a,2*d));
    }) as Basis;
    const center=point(.5,.5,.5);
    const preview:Preview=new Map();
    const next=items.map((item,i)=>{
      if(mirror){
        preview.set(item.id,p=>plus(center,apply(S,minus(p,center))));
        return reflectMember(item,center,S);
      }
      const offset=target-at(limits[i][j],t);
      if(Math.abs(offset)<1e-7)return item;
      const shift=times(a,offset);
      preview.set(item.id,p=>plus(p,shift));
      return rigid(item,[0,0,0],identity,shift,false,0);
    });
    return {preview,next};
  }
  return {point,plan};
}
