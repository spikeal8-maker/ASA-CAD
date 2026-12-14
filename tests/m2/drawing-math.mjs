import assert from 'node:assert/strict';
import {applyDocumentEdit} from '../../src/application/commands/DocumentEdits';
import {dimensionChain,gridCopies} from '../../src/web/kompas/drawing/dimensionChain';
import {curveDistance} from '../../src/web/kompas/drawing/pickTarget';
import {defaultOptions,transform} from '../../src/web/kompas/drawing/operations';
import {baseLayer} from '../../src/contracts/draftLayers';
import {compute} from '../../src/web/kompas/drawing/extraTools';
import {cutRound,crossings} from '../../src/web/kompas/drawing/curveIntersections';
import {common,tangentSolution} from '../../src/web/kompas/drawing/curveMath';
import {readDxf,writeDxf} from '../../src/web/kompas/drawing/dxf';
import {distance,validateGeometry} from '../../src/contracts/drafting';

let n=0;
const entity=(type,...points)=>({type,points,id:'e'+ ++n,style:'main'});
const line=(a,b)=>entity('line',a,b);
const circle=(x,y,r)=>entity('circle',[x,y],[x+r,y]);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
const equal=(p,q)=>near(distance(p,q),0);
const run=(id,points,refs=[])=>{
  const result=compute(id,points,refs,refs,5,6,'main');
  result.add.forEach(g=>validateGeometry(g));return result.add;
};
const axis=line([-80,0],[80,0]),side=line([0,-80],[0,80]),edge=line([40,-80],[40,80]);
const a=circle(0,0,10),b=circle(40,0,10);
for(const key of ['solid','hatch']){
  const options={...defaultOptions,count:4};
  assert.throws(()=>transform({...a,[key]:true},'divide',options));
  const parts=transform({...a,[key]:false},'divide',options);
  assert.equal(parts.length,4);parts.forEach(g=>validateGeometry(g));
}
const explicit={...line([0,0],[10,0]),layer:baseLayer};
const implicit=line([10,0],[10,10]);
const different={...line([10,0],[12,7]),layer:'Контур'};
const joined=compute('joinChain',[[5,0]],[explicit],[explicit,implicit,different],5,6,'main');
assert.deepEqual(joined.remove,[explicit.id,implicit.id]);
assert.equal(joined.add[0].points.length,3);
const guides=[explicit,implicit,different].map(e=>({...e,style:'auxiliary'}));
assert.deepEqual(compute('removeGuides',[[5,0]],[guides[0]],guides,5,6,'main').remove,joined.remove);
const [top,bottom,left,right]=run('slot',[[0,0],[70,0],[35,10]]);
equal(top.points[0],[0,10]);equal(bottom.points[1],[70,-10]);
equal(left.points[2],bottom.points[0]);equal(right.points[2],top.points[1]);
const slot=run('arcSlot',[[0,0],[50,0],[0,50],[55,0]]);
assert.deepEqual(slot.map(e=>Math.round(distance(...e.points))),[55,45,5,5]);
assert.throws(()=>run('slot',[[0,0],[10,0],[20,0]]));
assert.throws(()=>run('arcSlot',[[0,0],[10,0],[0,10],[25,0]]));
const [x,y]=common(a,b,[20,10]);
equal(x,[0,10]);equal(y,[40,10]);
const touching=tangentSolution([axis,side,edge],[21,21]);
near(touching.r,20);equal(touching.o,[20,20]);
const pair=tangentSolution([a,b],[20,16],16);
near(pair.r,16);near(distance(pair.o,[0,0]),26);near(distance(pair.o,[40,0]),26);
const triple=tangentSolution([a,b,circle(20,30,10)],[20,8]);
for(const p of [[0,0],[40,0],[20,30]])near(distance(triple.o,p),triple.r+10);
assert.throws(()=>tangentSolution([axis,line([0,5],[90,5])],[20,7],9));
assert.equal(crossings(a,[axis,side]).length,4);
const [trim]=cutRound(a,[0,10],[axis],false);
equal(trim.points[1],[-10,0]);equal(trim.points[2],[10,0]);
const curved=entity('arc',[0,0],[10,0],[-10,0]);
const parts=cutRound(curved,[0,10],[line([-5,0],[-5,20]),line([5,0],[5,20])],false);
assert.equal(parts.length,2);
near(parts[0].points[2][0],5);near(parts[1].points[1][0],-5);
const atLength=(e,cut)=>transform(e,'divide',{...defaultOptions,byLength:true,cut});
const diagonal=line([3,5],[9,13]);
equal(atLength(diagonal,2.5)[0].points[1],[4.5,7]);
const quarter=entity('arc',[0,0],[0,-10],[10,0]);
near(curveDistance(diagonal,[0,1]),5);
near(curveDistance(quarter,[0,10]),Math.sqrt(200));
near(curveDistance(quarter,[3,-4]),5);
near(curveDistance(circle(0,0,10),[0,11]),1);
for(const [e,p] of [[quarter,[Math.sqrt(50),-Math.sqrt(50)]],[circle(0,0,10),[Math.sqrt(50),Math.sqrt(50)]]]){
  const pair=atLength(e,Math.PI*2.5);
  equal(pair[0].points[2],p);equal(pair[1].points[1],p);
  for(const g of pair)validateGeometry(g);
}
for(const cut of [0,-1,10,11,NaN])assert.throws(()=>atLength(diagonal,cut));
assert.throws(()=>atLength(quarter,5*Math.PI));
assert.throws(()=>atLength({...circle(0,0,10),solid:true},2));
const leg=(u,v,radius=0)=>({u,v,radius,polar:false});
const chain=(...legs)=>dimensionChain([1,2],[5,7],legs,'thin','test');
for(const y of [20,-20]){
  const {shapes}=chain(leg(20,0),leg(0,y,5));
  equal(shapes[1].points[0],[21,9+Math.sign(y)*5]);
  equal(shapes[0].points[1],[21,9]);
  equal(shapes[2].points[0],[26,9+Math.sign(y)*5]);
  for(const g of shapes){validateGeometry(g);assert.equal(g.layer,'test');}
}
assert.throws(()=>chain(leg(20,0),leg(0,10,7),leg(20,0,4)));
assert.throws(()=>chain(leg(20,0),leg(10,0,2)));
const grid={...defaultOptions,nx:3,ny:2,y:50};
const source=[diagonal,quarter];
const {add:copies}=gridCopies(source,grid,'20,5; 30');
assert.equal(copies.length,10);
equal(copies[1].points[0],[53.5,5]);
equal(copies[9].points[0],[50.5,50]);
const measured=line([10,20],[60,20]);
const size={...entity('linear',...measured.points,[20,30]),direction:'horizontal',
  links:['start','end'].map(role=>({id:measured.id,role}))};
const ring=circle(20,50,5);
const radius={...entity('radius',[25,60]),source:ring.id};
const group=[size,measured,ring,radius];
const fragment={kind:'fragment',entities:group.slice()};
assert.throws(()=>gridCopies([size],grid,''),/измеряемый/);
assert.throws(()=>gridCopies([radius],grid,''),/измеряемый/);
applyDocumentEdit(fragment,{id:'draft.batch',payload:{remove:[],...gridCopies(group,{...grid,ny:1,x:80},'')}});
const [, , , ,s1,s2,l1,l2,r1,r2,d1,d2]=fragment.entities;
for(const [dim,segment,round,radial,x] of [[s1,l1,r1,d1,90],[s2,l2,r2,d2,170]]){
  equal(dim.points[0],[x,20]);equal(dim.points[1],[x+50,20]);
  assert.ok(dim.links.every(ref=>ref.id===segment.id));
  assert.equal(radial.source,round.id);
}
for(const original of [measured,ring])applyDocumentEdit(fragment,{id:'draft.delete',payload:{entityId:original.id}});
assert.equal(fragment.entities.length,8);
assert.ok([s1,s2,d1,d2].every(e=>fragment.entities.includes(e)));
for(const text of ['20;0','20;-30','20;','5','a;b'])assert.throws(()=>gridCopies(source,grid,text));
assert.throws(()=>gridCopies(source,{...grid,nx:130},''));
for(const k of [-2,-1,-0.5,0.5,1,2]){
  for(const records of [['LWPOLYLINE',90,2,70,0,10,0,20,0,42,k,10,20,20,0],
    ['POLYLINE',70,0,0,'VERTEX',10,0,20,0,42,k,0,'VERTEX',10,20,20,0,0,'SEQEND']]){
    const raw=[0,'SECTION',2,'ENTITIES',0,...records,0,'ENDSEC',0,'EOF'].join('\n');
    const doc=readDxf(raw,'profile').doc;
    for(const g of [doc.entities[0],readDxf(writeDxf(doc.entities).text,'repeat').doc.entities[0]]){
      assert.equal(g.type,'arc');equal(g.points[0],[10,5*(1/k-k)]);
      equal(g.points[1],k>0?[0,0]:[20,0]);equal(g.points[2],k>0?[20,0]:[0,0]);
    }
  }
}
console.log('Curve construction, tangency, trimming and DXF arc round-trip PASS');
