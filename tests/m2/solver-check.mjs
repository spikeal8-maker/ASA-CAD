import assert from 'node:assert/strict';
const dist=([a,b])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' != '+y);
function joints(entities){
  const ends=entities.flatMap((e,i)=>e.type==='circle'?[]:e.points.slice(-2).map((p,j)=>({id:i+'-'+j,p})));
  return ends.flatMap(({id,p},i)=>ends.slice(i+1).filter(t=>dist([p,t.p])<1e-5).map(t=>[id,t.id]));
}
export function checkProfile(original,before,partial,changed,[arc,radius,line,length,other]){
  const size=(s,i)=>dist(s.entities[i].points);
  const links=joints(original.entities);
  for(const s of [before,partial,changed]){
    assert.deepEqual(s.entities.map(e=>e.id),original.entities.map(e=>e.id));
    assert.deepEqual(joints(s.entities),links);
    const find=id=>s.entities.find(e=>e.id===id);
    const tangent=s.equations.rules.filter(r=>r.kind==='tangent');
    assert.ok(tangent.length);
    for(const rule of tangent){
      const [{points:[a,b]},{points:[o,p,q]}]=rule.ids.map(find);
      near(dist([o,p]),dist([o,q]));
      const foot=[p,q].find(t=>Math.min(dist([a,t]),dist([b,t]))<1e-5);
      assert.ok(foot);
      near(((a[0]-b[0])*(o[0]-foot[0])+(a[1]-b[1])*(o[1]-foot[1]))/dist([a,b])/dist([o,p]),0);
    }
    if(other)near(size(s,arc),size(s,other));
  }
  near(size(partial,line),length);near(size(partial,arc),size(before,arc));
  near(size(changed,arc),radius);near(size(changed,line),length);
  assert.notEqual(size(before,line),length);assert.notEqual(size(before,arc),radius);
}