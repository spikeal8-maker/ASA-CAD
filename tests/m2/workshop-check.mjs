import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {curve,worst} from './profile-metric.mjs';
import {measure} from './profile-measure.mjs';

const diff=(a,b)=>a.map((n,i)=>n-b[i]);
const d=(a,b)=>Math.hypot(...diff(a,b));
function joins(list){
  const ends=list.flatMap((e,i)=>e.points.slice(-2).map((p,j)=>({i,j,p})));
  const all=[],tangents=[];
  for(const [k,{p,i,j}] of ends.entries()){
    for(const t of ends.slice(k+1)){
      if(i===t.i||d(p,t.p)>1e-5)continue;
      const key=[i,j,t.i,t.j].join(':');
      all.push(key);
      const a=list[i],b=list[t.i];
      if(a.type===b.type)continue;
      const [line,arc]=a.type==='line'?[a,b]:[b,a];
      const u=diff(...line.points),v=diff(p,arc.points[0]);
      const cos=Math.abs((u[0]*v[0]+u[1]*v[1])/(Math.hypot(...u)*Math.hypot(...v)));
      if(cos<1e-5)tangents.push(key);
    }
  }
  return {all,tangents};
}

export async function checkWorkshop(name,plan,before,after){
  assert.equal(before.features.length,plan.parts.length);
  assert.equal(before.track.steps.length,plan.parts.reduce((n,p)=>n+p.steps.length,0)+(before.repeats?.length??0));
  assert.equal(after.track.steps.length,before.track.steps.length+2);
  assert.deepEqual(before.entities.map(e=>e.id),after.entities.map(e=>e.id));
  const links=joins(before.entities);
  assert.equal(links.tangents.length,({'1509-1':8,'1509-2':14,'1509-7':10,'1509-608':1,
    '1509-701':6,'1509-702':6,'Open loop test':8})[name]);
  assert.deepEqual(joins(after.entities),links);
  const target=plan.change[0];
  const get=(s,id)=>s.entities.find(e=>e.id===id);
  const objects=sheet=>sheet.features[target].ids.map(id=>get(sheet,id));
  assert.notDeepEqual(objects(before),objects(after));
  for(const s of [before,after]){
    const path=s.features[0],start=path.plan.origin;
    const last=get(s,path.ids.at(-1)).points;
    const gap=Math.min(...last.slice(-2).map(p=>d(p,start)));
    if(name==='Open loop test')assert.ok(gap>.001&&gap<.02,'unexpected gap '+gap);
    else assert.ok(gap<1e-6,'closure '+gap);
  }
  const stats={entities:after.entities.length,steps:after.track.cursor,tangent:links.tangents.length,joints:links.all.length};
  // Independent read only after the blank-sheet workflow, reload, edit and replay.
  if(process.env.ASA_KOMPAS_SAMPLES){
    const ref=measure(await readFile(process.env.ASA_KOMPAS_SAMPLES+'/'+name+'.dxf','latin1'));
    const pts=ref.paths.flatMap(p=>p.flatMap(e=>[e.a,e.b]));
    const move=plan.origin.map((v,i)=>v-Math.min(...pts.map(p=>p[i])));
    const shift=p=>p&&p.map((x,i)=>x+move[i]);
    const expected=ref.paths.flat().map(({a,b,s,center})=>({a:shift(a),b:shift(b),center:shift(center),s}));
    const model=before.entities.map(curve);
    assert.equal(model.length,expected.length);
    stats.mm=Math.max(worst(model,expected),worst(expected,model));
    assert.ok(stats.mm<.01,'deviation '+stats.mm);
  }
  return stats;
}