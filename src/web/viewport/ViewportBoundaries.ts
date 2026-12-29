import type { CadRenderMesh } from '../../contracts/render';

interface Border {
  a: number;
  b: number;
  face: number;
  other?: number;
  tangent?: boolean;
}

/**
 * Remove internal triangulation edges within each OCC face before stitching
 * duplicated boundary vertices between faces. A shallow ridge on a drafted
 * block is selectable, diagonal lines across curved faces are not.
 */
export function boundarySegments(mesh: CadRenderMesh,
  visit?: (a:number,b:number,segment:number|null)=>void) {
  const { positions:p, indices, normals:n, faceGroups } = mesh;
  const size = p.length / 3;
  const vertexKeys = new Map<string,number>();
  function vertex(i: number) {
    const k = 3*i;
    const key = Math.round(p[k]*1e6)+','+Math.round(p[k+1]*1e6)+','+Math.round(p[k+2]*1e6);
    const found = vertexKeys.get(key);
    if (found !== undefined) return found;
    vertexKeys.set(key,i);
    return i;
  }
  function aligned(i: number,j: number) {
    return n[3*i]*n[3*j]+n[3*i+1]*n[3*j+1]+n[3*i+2]*n[3*j+2] > 0.999998;
  }
  const borders = new Map<number,Border>();
  for (const face of faceGroups) {
    const rim = new Set<number>();
    const add = (u:number,v:number) => {
      if (u===v) return;
      const key = Math.min(u,v)*size+Math.max(u,v);
      if (!rim.delete(key)) rim.add(key);
    };
    for (let i = face.start; i < face.start+face.count; i+=3) {
      const a=indices[i], b=indices[i+1], c=indices[i+2];
      add(a,b); add(b,c); add(c,a);
    }
    for (const pair of rim) {
      const a=Math.floor(pair/size), b=pair%size;
      const u=vertex(a), v=vertex(b);
      if (u===v) continue;
      const key=Math.min(u,v)*size+Math.max(u,v);
      const edge=borders.get(key);
      if (!edge) {
        borders.set(key,{a:u<v?a:b, b:u<v?b:a, face:face.faceIndex});
      } else {
        edge.other=face.faceIndex;
        edge.tangent=edge.face===edge.other || (!mesh.splitSeams&&aligned(edge.a,u<v?a:b) && aligned(edge.b,u<v?b:a));
      }
    }
  }

  const positions:number[]=[];
  const ends:number[][]=[];
  const links=new Map<string,number[]>();
  // The two incident face ids and the shared vertex join the chords of a
  // circular rim. Disconnected holes on the same support remain independent.
  for(const [pair,edge] of borders) {
    if(edge.other!==undefined && edge.other!==edge.face)
      visit?.(edge.face,edge.other,edge.tangent?null:positions.length/3);
    if(edge.tangent)continue;
    const i=positions.length/3;
    for(const node of [edge.a,edge.b]) {
      const k=node*3;
      positions.push(p[k],p[k+1],p[k+2]);
    }
    if(edge.other===undefined){ ends.push([],[]); continue; }
    for(const node of [Math.floor(pair/size),pair%size]){
      const key=edge.face+':'+edge.other+':'+node;
      const neighbours=links.get(key)??[];
      neighbours.push(i);
      links.set(key,neighbours);
      ends.push(neighbours);
    }
  }
  const cache = new Map<number,number[]>();
  function chain(i:number):readonly number[] {
    const prior=cache.get(i);
    if(prior)return prior;
    const result=[i];
    cache.set(i,result);
    for(const segment of result) {
      for(const endpoint of [segment,segment+1]) {
        for(const next of ends[endpoint]??[]) {
          if(cache.has(next))continue;
          result.push(next);
          cache.set(next,result);
        }
      }
    }
    return result;
  }
  return {positions:new Float32Array(positions),chain};
}
