import {captureEdge,resolveEdge,type EdgeSig} from '../../vendor/toubkal/src/services/StableRef';

/** Scores are normalized by edge length. On thin stock even the opposite
 * edge can be within the relative ambiguity margin. A line segment is
 * uniquely determined by its midpoint, length and unoriented unit axis.
 * Require that exact match and a distinct runner-up. Never relax the
 * margin for a moved edge, coincident geometry or a curved edge. */
export function resolveModelEdge(oc:any,shape:any,ref:EdgeSig){
  const best=resolveEdge(oc,shape,ref);
  if(!best.rejected||best.index<0||ref.curve!=='line'||!ref.axis||
    best.score>1e-12||best.runnerUp<=1e-7)return best;
  const edge=captureEdge(oc,shape,best.index);
  if(!edge?.axis||edge.curve!=='line'||Math.abs(edge.length-ref.length)>1e-8||
    edge.mid.some((v,i)=>Math.abs(v-ref.mid[i])>1e-8))return best;
  const axis=ref.axis;
  if(![1,-1].some(sign=>edge.axis!.every((v,i)=>Math.abs(v-sign*axis[i])<=1e-10)))return best;
  return {...best,rejected:false,reason:undefined};
}
