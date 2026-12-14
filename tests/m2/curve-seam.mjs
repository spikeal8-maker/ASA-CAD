import assert from 'node:assert/strict';
import {clipAt} from '../../src/contracts/curveClip';
import {trimAt} from '../../src/contracts/trimPlan';
import {at} from '../../src/contracts/curveBase';
import {profiles} from '../../src/contracts/drawingFeatures';

export async function checkSeam({add,build,find,edit,move,sheet,reopen}){
  const ellipse=y=>({kind:'curve',mode:'ellipseTilt',controls:[[0,y],[10,y],[0,y+5]],lo:0,hi:1});
  const wall=y=>({type:'line',points:[[-20,y],[20,y]],style:'main'});
  const curve=y=>({kind:'curve',mode:'bezier',controls:[[-20,y],[-8,y],[8,y],[20,y]],lo:0,hi:1});
  const key=id=>sheet().features.find(f=>f.ids.includes(id)).key;
  const byId=id=>new Map([[id,find(id)]]);
  const all=()=>profiles(sheet().features,new Map(sheet().entities.map(e=>[e.id,e])));
  for(const complex of [false,true])for(const initial of [1,0,-1]){
    const [e]=await build(ellipse(0));
    const cutter=complex?(await build(curve(initial)))[0]:await add(wall(initial));
    const plan=clipAt(ellipse(0),byId(cutter),[0,5],all(),e);
    await edit(key(e),plan);reopen();
    for(const y of [initial,-1,0,1]){
      if(complex)await edit(key(cutter),curve(y));else await move(cutter,wall(y));
      reopen();
      const p=find(e).points;
      assert.ok(Math.abs(p[0][1]-y)<1e-6&&Math.abs(p.at(-1)[1]-y)<1e-6);
      assert.ok(p[0][0]<0&&p.at(-1)[0]>0&&Math.abs(p[64][1]+5)<1e-6);
    }
    if(complex)await edit(key(cutter),curve(8),false);else await move(cutter,wall(8),false);
  }
  // Old files kept intersections with the display polygon. Reopening must
  // preserve the recorded point exactly instead of silently shifting it.
  const [wallId]=await build({...curve(0),controls:[[30,-20],[5,0],[20,10],[30,20]]});
  for(const precise of [false,true]){
    const rod=await add({type:'line',points:[[0,5],[45,5]],style:'main'});
    const trim=trimAt(find(rod),[2,5],[find(wallId)],undefined,precise?all():undefined);
    await build(trim);reopen();
    const expected=precise?17.313189900987844:17.314255131888416;
    assert.ok(Math.abs(find(rod).points[0][0]-expected)<1e-8);
  }
  const [cut]=await build(ellipse(-.2));
  const ring=await add({type:'circle',points:[[5,4],[10,0]],style:'main'});
  await build(trimAt(find(ring),[5,11],[find(cut)],undefined,all()));reopen();
  for(const y of [.2,0,-.2]){
    await edit(key(cut),ellipse(y));reopen();
    assert.ok(at(find(ring),.5)[1]<0);
  }
}
