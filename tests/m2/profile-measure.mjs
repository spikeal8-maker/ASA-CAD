// Independent measurements for the installed Nesting samples. No production DXF reader.
import assert from 'node:assert/strict';
const tau=2*Math.PI;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const polar=([x,y],r,t)=>[x+r*Math.cos(t),y+r*Math.sin(t)];
export function measure(data){
  const tags=data.split(/\r?\n/).map(x=>x.trim());
  const records=[];
  const start=tags.indexOf('ENTITIES');
  assert.ok(start>0);
  for(let i=start+1;i<tags.length-1;i+=2){
    const value=tags[i+1];
    if(tags[i]==='0'){
      if(value==='ENDSEC')break;
      records.push({type:value,vertices:[]});
    }else{
      const e=records.at(-1);
      if(tags[i]==='10')e.vertices.push([+value,0,0]);
      else if(tags[i]==='20')e.vertices.at(-1)[1]=+value;
      else if(tags[i]==='42'&&e.type==='LWPOLYLINE')e.vertices.at(-1)[2]=+value;
      else e[tags[i]]=+value;
    }
  }
  const paths=[];
  for(const e of records){
    if(['MTEXT','INSERT'].includes(e.type))continue;
    const a=e.vertices[0].slice(0,2);
    if(e.type==='LINE')paths.push([{a,b:[e[11],e[21]]}]);
    else if(e.type==='ARC'){
      const t=e[50]*tau/360,s=((e[51]-e[50]+360)%360)*tau/360;
      const at=k=>polar(a,e[40],t+k*s);
      paths.push([{a:at(0),b:at(1),mid:at(.5),center:a,s}]);
    }else{
      assert.equal(e.type,'LWPOLYLINE');
      const path=[];
      const v=e.vertices;
      assert.equal(v.length,e[90]);
      for(let i=0;i<v.length-1+(e[70]&1);i++){
        const [x,y,h]=v[i],[u,w]=v[(i+1)%v.length];
        const seg={a:[x,y],b:[u,w]};
        if(h){
          seg.s=4*Math.atan(h);
          seg.mid=[(x+u+h*(w-y))/2,(y+w-h*(u-x))/2];
          const radius=dist(seg.a,seg.b)/(2*Math.sin(Math.abs(seg.s)/2));
          seg.center=polar(seg.a,radius,Math.atan2(w-y,u-x)+Math.sign(h)*Math.PI/2-seg.s/2);
        }
        path.push(seg);
      }
      paths.push(path);
    }
  }
  // Place the model in the clear area above the A4 title block, retaining mm.
  const box=paths.flatMap(path=>path.flatMap(({a,b,mid})=>mid?[a,b,mid]:[a,b]));
  const bounds=[0,1].map(i=>[Math.min(...box.map(p=>p[i])),Math.max(...box.map(p=>p[i]))]);
  const wide=bounds[0][1]-bounds[0][0]>1.4*(bounds[1][1]-bounds[1][0]);
  const area=wide?[253,125]:[165,195];
  const orientation=wide?'landscape':'portrait';
  const scale=[1,.5,.4,.2,.1,.05,.04,.025,.02,.01].find(k=>bounds.every(([l,h],i)=>(h-l)*k<area[i]));
  assert.ok(scale);
  const offset=bounds.map(([l,h],i)=>(wide?[156,132]:[112.5,176])[i]/scale-(l+h)/2);
  for(const seg of paths.flat())for(const k of ['a','b','mid','center']){
    if(seg[k])seg[k]=seg[k].map((x,i)=>x+offset[i]);
  }
  return {paths,scale,offset,orientation};
}
export function compare(paths,entities){
  const segments=paths.flat();
  assert.equal(entities.length,segments.length);
  let worst=0;
  for(const [i,{a,b,s,center,mid}] of segments.entries()){
    const {type,points}=entities[i];
    assert.equal(type,mid?'arc':'line');
    const [p,q,r]=points;
    if(!mid)worst=Math.max(worst,dist(p,a),dist(q,b));
    else{
      const t=Math.atan2(q[1]-p[1],q[0]-p[0]);
      const span=(Math.atan2(r[1]-p[1],r[0]-p[0])-t+tau)%tau;
      worst=Math.max(worst,dist(p,center),dist(q,s<0?b:a),dist(r,s<0?a:b),
        Math.abs(dist(p,q)-dist(center,a)),dist(polar(p,dist(p,q),t+span/2),mid));
    }
    assert.ok(worst<.00001,'Segment '+i+' error '+worst);
  }
  return worst;
}