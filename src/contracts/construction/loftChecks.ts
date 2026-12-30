import {cross,dot,mix,sub,unit,type V} from './geometry';

const eps=1e-7;
function triangle(p:V[]){
  const normal=unit(cross(sub(p[1],p[0]),sub(p[2],p[0])));
  const edges=p.map((a,i)=>{
    const b=p[(i+1)%3];
    return {a,b,inwards:unit(cross(normal,sub(b,a)))};
  });
  const min=[0,1,2].map(k=>Math.min(p[0][k],p[1][k],p[2][k]));
  const max=[0,1,2].map(k=>Math.max(p[0][k],p[1][k],p[2][k]));
  return {p,normal,edges,min,max};
}
type Triangle=ReturnType<typeof triangle>;

function pierces(a:Triangle,b:Triangle){
  for(const edge of a.edges){
    const d=dot(b.normal,sub(edge.a,b.p[0])),e=dot(b.normal,sub(edge.b,b.p[0]));
    if(Math.min(d,e)>eps||Math.max(d,e)<-eps)continue;
    const sharedA=b.p.includes(edge.a),sharedB=b.p.includes(edge.b);
    if(sharedA&&sharedB)continue;
    // A coplanar edge is clipped by the three inward half-planes. Shared
    // endpoints are allowed. A shared interval or interior hit is not.
    if(Math.max(Math.abs(d),Math.abs(e))<=eps){
      let lo=0,hi=1;
      for(const q of b.edges){
        const x=dot(q.inwards,sub(edge.a,q.a)),y=dot(q.inwards,sub(edge.b,q.a));
        if(x< -eps&&y< -eps){lo=2;break;}
        if(x< -eps)lo=Math.max(lo,x/(x-y));
        if(y< -eps)hi=Math.min(hi,x/(x-y));
      }
      if(lo<=hi&&(!sharedA||hi>eps)&&(!sharedB||lo<1-eps))return true;
      continue;
    }
    if(sharedA||sharedB)continue;
    const p=mix(edge.a,edge.b,Math.max(0,Math.min(1,d/(d-e))));
    if(b.edges.every(q=>dot(q.inwards,sub(p,q.a))>=-eps))return true;
  }
  return false;
}

// A manifold index buffer and a positive signed volume alone do not rule
// out a twisted loft. Compare non-neighbouring patches before publishing it.
export function checkLoft(faces:V[][]){
  const triangles=faces.map(triangle).sort((a,b)=>a.min[0]-b.min[0]);
  for(let i=0;i<triangles.length;i++){
    const a=triangles[i];
    for(let j=i+1;j<triangles.length;j++){
      const b=triangles[j];
      if(b.min[0]>a.max[0]+eps)break;
      if(a.max[1]<b.min[1]-eps||b.max[1]<a.min[1]-eps||a.max[2]<b.min[2]-eps||b.max[2]<a.min[2]-eps)continue;
      if(pierces(a,b)||pierces(b,a))
        throw Error('Самопересечение тела. Измените начальную вершину и проверьте обход каждого сечения.');
    }
  }
}
