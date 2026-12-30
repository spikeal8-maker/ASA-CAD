import {editComponent} from '../../src/application/commands/AssemblyComponent';
import {createEmptyCadDocument} from '../../src/contracts/document';
import type {Joint} from '../../src/contracts/assemblyJoints';
import {barSpec} from '../../src/contracts/fourBar';

export function spatialPair(){
  const loop=createEmptyCadDocument('assembly',{title:'Два контура'});
  editComponent(loop,{op:'exampleLoop'});
  const extra=createEmptyCadDocument('assembly');
  editComponent(extra,{op:'exampleLoop'});
  // The rocker of the planar stage is the carrier of a spherical 4R.
  loop.occurrences.push(...extra.occurrences.slice(1));
  const spec=barSpec(extra,extra.mates[0] as Joint);
  spec.bars[0].id=loop.occurrences[3].id;
  for(const [i,b] of spec.bars.entries()){
    const k=[60,35,65,57][i]*Math.PI/180;
    b.start={origin:[0,0,0],axis:[0,0,1]};
    b.end={origin:[0,0,0],axis:[Math.sin(k),0,Math.cos(k)]};
  }
  spec.angle=70;spec.gaps=[0,0,0,0];
  editComponent(loop,{op:'fourBar',spec});
  return loop;
}
