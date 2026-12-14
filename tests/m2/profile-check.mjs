import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {measure} from './profile-measure.mjs';

const diff=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const d=(a,b)=>Math.hypot(...diff(a,b));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
const tau=2*Math.PI;
const angle=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
const ccw=(o,a,b)=>(angle(o,b)-angle(o,a)+tau)%tau;
function curve({points:[a,b,c]}){
  return c?{a:b,b:c,center:a,s:ccw(a,b,c)}:{a,b};
}
function at({a,b,center:o,s},k){
  if(!o)return [a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])];
  const r=d(o,a),t=angle(o,a)+k*s;
  return [o[0]+r*Math.cos(t),o[1]+r*Math.sin(t)];
}
function gap({a,b,center:o,s},p){
  if(o){
    if(ccw(o,s<0?b:a,p)<=Math.abs(s))return Math.abs(d(o,p)-d(o,a));
    return Math.min(d(a,p),d(b,p));
  }
  const v=diff(b,a);
  const k=Math.max(0,Math.min(1,dot(diff(p,a),v)/dot(v,v)));
  return d(at({a,b},k),p);
}
function worst(source,target){
  let error=0;
  for(const seg of source){
    const steps=seg.s?60:Math.ceil(d(seg.a,seg.b)/2);
    for(let i=0;i<=steps;i++){
      const p=at(seg,i/steps);
      error=Math.max(error,Math.min(...target.map(e=>gap(e,p))));
    }
  }
  return error;
}
export async function inspectProfile(entities,pitch=829.228){
  const edges=entities.slice(0,185).map(curve);
  const lines=edges.filter(e=>!e.center);
  const arcs=edges.filter(e=>e.center);
  assert.equal(arcs.length,32);
  for(const {a,b,center:o} of arcs){
    for(const p of [a,b]){
      const matches=lines.filter(l=>Math.min(d(p,l.a),d(p,l.b))<1e-6);
      assert.equal(matches.length,1);
      const {a:u,b:v}=matches[0];
      near(dot(diff(u,v),diff(o,p))/(d(u,v)*d(o,p)),0);
    }
  }
  const outer=edges.slice(0,91);
  let p=outer[0].a;
  const start=p;
  while(outer.length){
    const i=outer.findIndex(e=>Math.min(d(p,e.a),d(p,e.b))<1e-6);
    assert.ok(i>=0,'Open outline near '+p);
    const [e]=outer.splice(i,1);
    p=d(e.a,p)<1e-6?e.b:e.a;
    if(outer.length)assert.ok(d(p,start)>1e-6);
  }
  near(d(p,start),0);
  for(const [i,n] of [5495.34,1799,pitch].entries()){
    const dim=entities[185+i];
    assert.ok(dim.links?.length===2&&dim.links.every(Boolean));
    near(Math.abs(diff(...dim.points)[i===1?1:0]),n);
  }
  const dir=process.env.ASA_KOMPAS_SAMPLES;
  if(!dir||pitch!==829.228)return;
  // Read only after constructing, saving and reopening. No data feeds the UI.
  const ref=measure(await readFile(dir+'/1509-5.dxf','latin1'));
  const by=diff(ref.paths.at(-1)[0].a,start);
  const shifted=ref.paths.flat().map(({a,b,s,center})=>({
    a:diff(a,by),b:diff(b,by),s,center:center&&diff(center,by)
  }));
  const error=Math.max(worst(edges,shifted),worst(shifted,edges));
  console.log('Bidirectional sampled deviation, mm',error);
  assert.ok(error<.03);
}