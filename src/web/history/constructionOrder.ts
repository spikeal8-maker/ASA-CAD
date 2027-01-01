import type {CadPartDocument} from '../../contracts/document';

// Stable document order, with a source sketch immediately before its first use.
// Include unconsumed sketches, never emit a reused profile twice.
export function constructionOrder(part:Readonly<CadPartDocument>){
  const unused=new Set<string>(part.sketches.map(s=>s.id));
  const steps:string[]=[];
  for(const f of part.features){
    const id=f.parameters.sketchId;
    if(typeof id==='string'&&unused.delete(id))steps.push(id);
    steps.push(f.id);
  }
  for(const id of unused)steps.push(id);
  return steps;
}
