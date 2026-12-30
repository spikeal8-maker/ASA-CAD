import type {Item,Collection} from '../../contracts/objects';
import {minus,type V3} from '../../contracts/spatial';
import {guideOf,guideOffsets} from '../../contracts/patternGuide';
import {fresh} from '../vassalite/arrange';
import {regenerate} from '../vassalite/spatialItems';
import {boundarySegments} from '../viewport/ViewportBoundaries';
import type {CadRenderMesh,CircularEdge} from '../../contracts/render';
import {circleFor} from '../../contracts/importedArc';
import {candidates} from './SelectionGeometry';
import {routeOffsets,type RouteDoc,type RoutePiece} from '../../contracts/patternRoute';

export type Path={meshId:string;segment:number;label:string;points:V3[];distance:number;closed:boolean;
  piece?:RoutePiece;circle?:CircularEdge};
const length=(p:V3)=>Math.hypot(...p);
const same=(a:V3,b:V3)=>length(minus(a,b))<1e-5;

/** Rejoin tessellated B-Rep chords in walking order. Persist relative path
 * coordinates instead of a transient render id or tessellation index. */
export function modelPaths(entries:{mesh:CadRenderMesh;name:string}[]):Path[]{
  const paths:Path[]=[];
  for(const {mesh:source,name} of entries){
    const boundary=boundarySegments(source),xyz=boundary.positions;
    const at=(i:number):V3=>[xyz[3*i],xyz[3*i+1],xyz[3*i+2]];
    let seq=0;
    for(const p of candidates({source,boundary},['edge'])){
      if(p.kind!=='edge')continue;
      const segment=p.segmentIndex!;
      const chain=boundary.chain(segment);
      const points:V3[]=[at(segment),at(segment+1)];
      let distance=length(minus(points[1],points[0]));
      for(const index of chain.slice(1)){
        const a=at(index),b=at(index+1);
        if(same(points[0],a))points.unshift(b);
        else if(same(points[0],b))points.unshift(a);
        else if(same(points[points.length-1],a))points.push(b);
        else if(same(points[points.length-1],b))points.push(a);
        else break;
        distance+=length(minus(a,b));
      }
      if(points.length!==chain.length+1||distance<.00001)continue;
      const closed=same(points[0],points[points.length-1]);
      const circle=circleFor(points,source.circles);
      if(circle)distance=circle.radius*circle.sweep;
      paths.push({meshId:source.meshId,segment,points,closed,distance,...circle&&{circle},
        label:name+' · '+(++seq)+' · '+Number(distance.toFixed(3))+' мм'+(closed?' · контур':'')});
    }
  }
  return paths;
}

export function patternOnPath(seeds:Item[],path:Path,count:number,reverse:boolean,linked=true,items=seeds,
  source?:RouteDoc,tail:RoutePiece[]=[],spacing?:number):Collection{
  if(!Number.isInteger(count)||count<2||count>64)throw Error('Укажите от 2 до 64 экземпляров');
  const itemCount=(i:Item):number=>1+(i.children?.reduce((a,c)=>a+itemCount(c),0)??0);
  if(seeds.reduce((sum,c)=>sum+itemCount(c),0)*count>=600)throw Error('Слишком много объектов в массиве');
  const points=reverse?[...path.points].reverse():path.points;
  const body=items.find(c=>c.id===path.meshId);
  const guide=guideOf(body,points,path.circle);
  const route=path.piece&&{pieces:[path.piece,...tail],reverse};
  if(route&&!source)throw Error('Для массива выберите документ с исходной кривой');
  const offsets=route?routeOffsets(source!,route,count,spacing):
    guide?guideOffsets(guide,body,count,spacing):points.slice(1).map(p=>minus(p,points[0]));
  const group:Collection={id:fresh(),mode:'group',children:seeds.slice(),color:seeds[0].color,name:'По траектории × '+count};
  const array=regenerate(group,{kind:'positions',layout:'path',stride:seeds.length,count,
    ...(guide&&{guide}),...(route&&{route}),...(spacing!==undefined&&{spacing}),offsets});
  if(!linked)delete array.pattern;
  return array;
}
