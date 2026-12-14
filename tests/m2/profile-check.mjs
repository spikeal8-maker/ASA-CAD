import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {measure} from './profile-measure.mjs';

const diff=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const d=(a,b)=>Math.hypot(...diff(a,b));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
import {curve,worst} from './profile-metric.mjs';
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