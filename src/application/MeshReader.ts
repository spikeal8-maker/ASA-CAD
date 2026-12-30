import {facetBounds,maxFaces,shells,type FacetSource} from '../contracts/importedBody';
import {repairFacets} from './MeshRepair';
import {cross,dot,minus,type V3} from '../contracts/spatial';

type Face=(a:V3,b:V3,c:V3)=>void;
const malformed='Проверьте формат и полноту файла';
export const maxReadFaces=65536;
const limit=(n:number)=>Error('В файле должно быть не более '+n+' треугольников'+
  (n===maxFaces?'. Для большей модели включите упрощение плоских участков.':''));
function point(parts:string[]):V3 {
  if(parts.length!==3||parts.some(n=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[Ee][-+]?\d+)?$/.test(n)))
    throw Error(malformed);
  const values=parts.map(Number);
  if(!values.every(Number.isFinite))throw Error(malformed);
  return values as V3;
}
function readStl(bytes:ArrayBuffer,add:Face){
  const view=new DataView(bytes);
  // Some binary producers write "solid" in the header. Use the declared size.
  if(bytes.byteLength>=84&&84+50*view.getUint32(80,true)===bytes.byteLength){
    const get=(i:number):V3=>[view.getFloat32(i,true),view.getFloat32(i+4,true),view.getFloat32(i+8,true)];
    for(let i=84;i<bytes.byteLength;i+=50)add(get(i+12),get(i+24),get(i+36));
    return;
  }
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const lines=text.split(/\r\n?|\n/).map(s=>s.trim().toLowerCase()).filter(Boolean);
  let i=0;
  const take=(word:string)=>{
    if(lines[i++]!==word)throw Error(malformed);
  };
  function vector(tag:string){
    const parts=lines[i++]?.split(/\s+/);
    if(!parts||parts.shift()!==tag)throw Error(malformed);
    if(tag==='facet'&&parts.shift()!=='normal')throw Error(malformed);
    return point(parts);
  }
  while(i<lines.length){
    if(!/^solid(?:\s|$)/.test(lines[i++]))throw Error(malformed);
    while(lines[i]?.startsWith('facet')){
      vector('facet');
      if(!/^outer\s+loop$/.test(lines[i++]))throw Error(malformed);
      add(vector('vertex'),vector('vertex'),vector('vertex'));
      take('endloop');
      take('endfacet');
    }
    if(!/^endsolid(?:\s|$)/.test(lines[i++]))throw Error(malformed);
  }
}

// A fan is exact only for a simple convex planar polygon. Refuse the rest
// instead of filling holes, triangulating across a concavity or dropping lines.
function polygon(points:V3[],add:Face){
  if(points.length<3||points.length>256)throw Error('У грани OBJ должно быть от 3 до 256 вершин');
  if(points.length>3){
    const [a,b,c]=points;
    const n=cross(minus(b,a),minus(c,a)),length=Math.hypot(...n);
    for(let i=0;i<points.length;i++){
      const u=points[i],v=points[(i+1)%points.length];
      if(Math.abs(dot(minus(u,a),n))>length*1e-7||
        points.some(w=>w!==u&&w!==v&&dot(cross(minus(v,u),minus(w,u)),n)<=0))
        throw Error('Перед экспортом OBJ разбейте невыпуклые и неплоские грани на треугольники');
    }
  }
  for(let i=1;i+1<points.length;i++)add(points[0],points[i],points[i+1]);
}
function readObj(bytes:ArrayBuffer,add:Face){
  const vertices:V3[]=[];
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  for(const raw of text.split(/\r\n?|\n/)){
    const [tag,...data]=raw.split('#',1)[0].trim().split(/\s+/);
    if(!tag||['mtllib','usemtl','o','g','s','vn','vt'].includes(tag))continue;
    if(tag==='v'){
      if(vertices.length>=maxReadFaces*3)throw limit(maxReadFaces);
      if(data.length===4&&Number(data[3])===1)data.pop();
      vertices.push(point(data));
    }else if(tag==='f'){
      polygon(data.map(token=>{
        if(!/^-?\d+(?:\/(?:-?\d+)?(?:\/-?\d+)?)?$/.test(token))throw Error(malformed);
        const index=Number(token.split('/')[0]);
        const p=vertices[index<0?vertices.length+index:index-1];
        if(!p)throw Error('Грань OBJ ссылается на неизвестную вершину');
        return p;
      }),add);
    }else throw Error('Неподдерживаемый элемент OBJ «'+tag.slice(0,24)+'»');
  }
}

/** Return one body per closed shell. Never convert nested shells (cavities)
 * to solid material by guessing their boolean relationship. */
export function readMesh(bytes:ArrayBuffer,format:FacetSource['format'],repair=false,large=false):FacetSource[]{
  const capacity=large?maxReadFaces:maxFaces;
  const ids=new Map<string,number>();
  const vertices:number[]=[],indices:number[]=[];
  const index=(p:V3)=>{
    if(p.some(n=>!Number.isFinite(n)||Math.abs(n)>100000))throw Error('Недопустимые координаты вершины');
    // Join duplicated vertices and roundoff at periodic seams within the kernel tolerance.
    const key=p.map(n=>Math.round(n*1e8)).join(',');
    let id=ids.get(key);
    if(id===undefined){
      id=vertices.length/3;
      ids.set(key,id);
      vertices.push(...p);
    }
    return id;
  };
  (format==='stl'?readStl:readObj)(bytes,(a,b,c)=>{
    if(indices.length>=3*capacity)throw limit(capacity);
    indices.push(index(a),index(b),index(c));
  });
  if(!indices.length)throw Error('Нет граней для импорта');
  if(repair)repairFacets(vertices,indices);
  const connected=shells({vertices,indices,format},capacity);
  if(connected.length>600)throw Error('В модели больше 600 отдельных оболочек');
  const sources=connected.map(({faces,volume})=>{
    const source:FacetSource={format,vertices:[],indices:[]};
    const ids=new Map<number,number>();
    for(const face of faces){
      for(const j of volume<0?[0,2,1]:[0,1,2]){
        const i=indices[3*face+j];
        if(!ids.has(i)){
          ids.set(i,source.vertices.length/3);
          source.vertices.push(vertices[3*i],vertices[3*i+1],vertices[3*i+2]);
        }
        source.indices.push(ids.get(i)!);
      }
    }
    return source;
  });
  const bounds=sources.map(s=>facetBounds(s.vertices));
  if(bounds.some(a=>bounds.some(b=>a!==b&&a.minX<=b.minX&&a.maxX>=b.maxX&&a.minY<=b.minY&&a.maxY>=b.maxY&&
    a.minZ<=b.minZ&&a.maxZ>=b.maxZ)))throw Error('Возможны вложенные оболочки. Используйте STEP или отдельные файлы.');
  return sources;
}
