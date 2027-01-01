import type {CadSketchEntityId} from '../../contracts/ids';
import type {profileNets} from '../../application/ProfileNets';
import {curveRenderer} from '../sketchShapes/CurvePath';

type Props={
  nets:ReturnType<typeof profileNets>;
  span:number;
  selected?:CadSketchEntityId;
  linked?:Set<CadSketchEntityId>;
  remove?:boolean;
};

/** One path per authored curve or pattern instance, including adjoining
 * curves whose poles moved with the edited tangent. */
export function ProfileCurves({nets,span,selected,linked,remove}:Props){
  return <g fill="none" strokeWidth="1.8" pointerEvents="none">
    {[...new Set(nets.values())].map(({net,ids:[id]})=>
      <path key={id} data-profile-curve={id} vectorEffect="non-scaling-stroke"
        d={curveRenderer(net,span/4000)()}
        stroke={id===selected?(remove?'#bf3218':'#0679bf'):linked?.has(id)?'#0a9283':'#8396a3'}/>)}
  </g>;
}
