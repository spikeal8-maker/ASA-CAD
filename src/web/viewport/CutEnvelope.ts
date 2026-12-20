import {insideLoop} from '../../application/ProfileCurves';
import type {CadSketchProfile} from '../../application/SketchProfile';

const EPS=1e-5;

/** Check every surface, including thin walls and existing holes between rays.
 * An interior vertex is a witness. A bounding box alone can only veto a
 * prediction, never send a cut to the other side of the part. */
export function cutEnvelope(profile:CadSketchProfile, removed:number) {
  const {outer,holes}=profile;
  let u0=Infinity,v0=Infinity,u1=-Infinity,v1=-Infinity;
  for (const [u,v] of outer.outline) {
    u0=Math.min(u0,u);u1=Math.max(u1,u);
    v0=Math.min(v0,v);v1=Math.max(v1,v);
  }
  if (outer.circle) {
    const {center:[u,v],radius:r}=outer.circle;
    u0=u-r; u1=u+r; v0=v-r; v1=v+r;
  }
  const forward={possible:Infinity,hit:Infinity};
  const reverse={possible:Infinity,hit:Infinity};
  const visit=(p:Float64Array,a:number,b:number,c:number)=>{
    const x=p[a], y=p[a+1], u=p[b], v=p[b+1], s=p[c], t=p[c+1];
    if (Math.max(x,u,s)<=u0+EPS || Math.min(x,u,s)>=u1-EPS ||
        Math.max(y,v,t)<=v0+EPS || Math.min(y,v,t)>=v1-EPS) return;
    const za=p[a+2],zb=p[b+2],zc=p[c+2];
    const lo=Math.min(za,zb,zc),hi=Math.max(za,zb,zc);
    // Ignore only the removed volume. At the old floor a tessellation
    // boundary is expected when changing the depth of a blind hole.
    if (hi>removed+EPS) forward.possible=Math.min(forward.possible,Math.max(removed,lo));
    if (-lo>removed+EPS) reverse.possible=Math.min(reverse.possible,Math.max(removed,-hi));
    for (const i of [a,b,c]) {
      const h=p[i+2],side=h>0?forward:reverse,depth=Math.abs(h);
      if (depth<=removed+EPS || depth>=side.hit) continue;
      const point:[number,number]=[p[i],p[i+1]];
      if (insideLoop(point,outer)&&!holes.some(hole=>insideLoop(point,hole))) side.hit=depth;
    }
  };
  return {visit,forward,reverse};
}
