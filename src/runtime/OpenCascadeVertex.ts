import { captureVertex } from '../../vendor/toubkal/src/services/StableRef';

export function nearestVertex(oc: any, shape: any, point: readonly number[]) {
  let best = null, bestDistance = Infinity;
  for (let index = 0; index < 4096; index++) {
    const signature = captureVertex(oc, shape, index);
    if (!signature) break;
    const [x, y, z] = signature.pos;
    const distance = Math.hypot(x - point[0], y - point[1], z - point[2]);
    if (distance < bestDistance) { bestDistance = distance; best = signature; }
  }
  return best;
}
