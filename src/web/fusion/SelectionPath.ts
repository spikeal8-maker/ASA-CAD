import type {Item,Collection} from '../../contracts/objects';
import {identity,minus,plus,times,type V3} from '../../contracts/spatial';
import {remapWalls} from '../../contracts/WallLinks';
import {fresh} from '../vassalite/arrange';
import {regenerate,rigid} from '../vassalite/spatialItems';
import {boundarySegments} from '../viewport/ViewportBoundaries';
import type {CadRenderMesh} from '../../contracts/render';
import {candidates} from './SelectionGeometry';

type Path={meshId:string;segment:number;label:string;points:V3[];distance:number;closed:boolean};
const length=(p:V3)=>Math.hypot(...p);
const same=(a:V3,b:V3)=>length(minus(a,b))<1e-5;

/** Rejoin tessellated B-Rep chords in walking order. Paths live in the active
 * view only. Persist a true linked linear array or explicit rigid copies. */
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
      paths.push({meshId:source.meshId,segment,points,closed,distance,
        label:name+' · '+(++seq)+' · '+Number(distance.toFixed(3))+' мм'+(closed?' · контур':'')});
    }
  }
  return paths;
}

function walk(points:V3[],position:number){
  for(let i=1;i<points.length;i++){
    const start=points[i-1],step=minus(points[i],start),size=length(step);
    if(position<=size&&size>0)return plus(start,times(step,position/size));
    position-=size;
  }
  return points[points.length-1];
}

export function patternOnPath(seeds:Item[],path:Path,count:number,reverse:boolean):Collection{
  if(!Number.isInteger(count)||count<2||count>64)throw Error('Укажите от 2 до 64 экземпляров');
  const itemCount=(i:Item):number=>1+(i.children?.reduce((a,c)=>a+itemCount(c),0)??0);
  if(seeds.reduce((sum,c)=>sum+itemCount(c),0)*count>=600)throw Error('Слишком много объектов в массиве');
  const points=reverse?[...path.points].reverse():path.points;
  const stride=path.distance/(path.closed?count:count-1);
  const group:Collection={id:fresh(),mode:'group',children:seeds.slice(),color:seeds[0].color,name:'По траектории × '+count};
  if(points.length===2)return regenerate(group,{kind:'linear',stride:seeds.length,count,step:times(minus(points[1],points[0]),1/(count-1))});
  for(let i=1;i<count;i++){
    const offset=minus(walk(points,i*stride),points[0]);
    group.children.push(...remapWalls(seeds,seeds.map(item=>rigid(item,[0,0,0],identity,offset,true,0))));
  }
  return group;
}
