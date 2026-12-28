import type { CadPartDocument, CadSketch } from '../../contracts/document';
import { plus, times, type V3 } from '../../contracts/spatial';
import { rebindProfileReferences } from './ObjectReferences';
import { stockProfile } from './ProfileReferences';
import { bore, failed, usedReferences } from './StockBoundary';

/** Shift a single unconstrained sketch circle in its own workplane. Keep
 * the opposite rim of a through cut on the same axial level as before. */
export function shiftCircleReferences(part:CadPartDocument,sketch:CadSketch,axis:0|1,delta:number){
  if(!part.stableReferences.length||!delta)return;
  const owners=part.features.filter(f=>f.parameters.sketchId===sketch.id);
  if(owners.length!==1)throw Error(failed);
  const owner=owners[0];
  if(owner===part.features[0]&&owner.type==='extrude'){
    const stock=stockProfile(part,owner.parameters);
    if(!stock)throw Error(failed);
    const center=plus(stock.center,times(stock.axes[axis],delta));
    rebindProfileReferences(part,stock,{...stock,center});
    return;
  }
  const downstream=new Set(part.features.slice(part.features.indexOf(owner)).map(f=>f.id));
  const used=usedReferences(part);
  part.stableReferences=part.stableReferences.map(ref=>{
    if(!used.has(ref.id))return ref;
    if(!ref.ownerFeatureId||!downstream.has(ref.ownerFeatureId))return ref;
    const l=ref.locator;
    if(l.curve!=='circle'&&l.surf!=='cylinder')return ref;
    // A counterbore, a later blend or another solid can also expose circular
    // edges. Never transfer their references to the moving through hole.
    const rim=bore(part,ref);
    if(!rim||ref.ownerFeatureId!==owner.id)throw Error(failed);
    const direction=(axis===0?rim.frame.u:rim.frame.v) as V3;
    const mid=plus(l.mid as V3,times(direction,delta));
    return {...ref,locator:{...l,mid}};
  });
}
