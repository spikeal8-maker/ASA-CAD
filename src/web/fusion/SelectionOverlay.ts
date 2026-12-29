import type {SceneTool} from '../ViewportPresentation';
import {strokeGeometry,strokeMaterial} from '../viewport/ViewportStroke';
import type {Target} from './SelectionGeometry';
import {snapshot,subscribeSelection} from './SelectionState';
import type {Volume} from './SelectionVolume';
import {objectsOf} from '../../contracts/objects';
import {faceGroups,point,worldFacets} from '../../application/MeshOperations';
import {getFusionMeasureHost} from './FusionMeasureState';

export function selectionOverlay(...args:Parameters<SceneTool>){
  const [three,scene,,canvas,records,render]=args;
  const layer=new three.Group();
  scene.add(layer);
  const releases:(()=>void)[]=[];
  const size=new three.Vector2();
  function screenSize(){size.set(canvas.clientWidth,canvas.clientHeight);}
  const observer=new ResizeObserver(screenSize);
  screenSize();observer.observe(canvas);
  function clear(){
    layer.clear();
    for(const release of releases)release();
    releases.length=0;
  }
  function mark(items:Target[],color:number){
    const map=new Map<string,Target[]>();
    for(const p of items){
      const list=map.get(p.meshId)??[];
      list.push(p);map.set(p.meshId,list);
    }
    const pairs:number[]=[];
    for(const {source:m,boundary} of records){
      const targets=map.get(m.meshId);
      if(!targets)continue;
      const body=targets.some(t=>t.kind==='body');
      const faces=new Set<number>();
      for(const t of targets){
        if(t.kind==='face')faces.add(t.faceIndex!);
        if(t.kind!=='edge'||!boundary)continue;
        for(const i of boundary.chain(t.segmentIndex!))pairs.push(...boundary.positions.subarray(i*3,i*3+6));
      }
      if(!body&&!faces.size)continue;
      const geometry=new three.BufferGeometry();
      geometry.setAttribute('position',new three.BufferAttribute(m.positions,3));
      geometry.setIndex(new three.BufferAttribute(m.indices,1));
      const material=new three.MeshBasicMaterial({color,transparent:true,opacity:.48,
        side:three.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
      let mesh;
      if(body)mesh=new three.Mesh(geometry,material);
      else{
        for(const group of m.faceGroups)if(faces.has(group.faceIndex))geometry.addGroup(group.start,group.count,0);
        mesh=new three.Mesh(geometry,[material]);
      }
      mesh.renderOrder=10;
      layer.add(mesh);
      releases.push(()=>{material.dispose();geometry.dispose();});
    }
    if(!pairs.length)return;
    const geometry=strokeGeometry(three,pairs);
    const material=strokeMaterial(three,size,color,4);
    const lines=new three.Mesh(geometry,material);
    lines.renderOrder=12;
    layer.add(lines);releases.push(()=>{material.dispose();geometry.dispose();});
  }
  function showVolume(v:Volume){
    const geometry=v.shape==='box'?new three.BoxGeometry(v.x,v.y,v.z):v.shape==='cylinder'?
      new three.CylinderGeometry(v.radius,v.radius,v.x,24).rotateZ(Math.PI/2):new three.SphereGeometry(v.radius,18,12);
    const edges=new three.EdgesGeometry(geometry,3);
    const ink=new three.LineBasicMaterial({color:0x1e82a8,depthTest:false,transparent:true,opacity:.54});
    const wire=new three.LineSegments(edges,ink);
    wire.position.set(...v.center);wire.renderOrder=13;
    layer.add(wire);
    releases.push(()=>{ink.dispose();geometry.dispose();edges.dispose();});
  }
  function showGroups(){
    const part=getFusionMeasureHost()?.app.getDocument();
    if(part?.kind!=='part')return;
    const visible=new Set(records.map(r=>r.source.meshId));
    const vertices:number[]=[],colors:number[]=[];
    for(const item of objectsOf(part)??[]){
      if(!visible.has(item.id)||!item.shape?.source||item.shape.source.format==='step')continue;
      const source=worldFacets(item),groups=source.groups??faceGroups(source,30);
      const color=new three.Color();
      source.indices.forEach((v,i)=>{
        vertices.push(...point(source.vertices,v));
        color.setHSL((groups[Math.floor(i/3)]*.618+.58)%1,.74,.5);
        colors.push(color.r,color.g,color.b);
      });
    }
    if(!vertices.length)return;
    const geometry=new three.BufferGeometry();
    geometry.setAttribute('position',new three.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new three.Float32BufferAttribute(colors,3));
    const material=new three.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.75,side:three.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,depthWrite:false});
    layer.add(new three.Mesh(geometry,material));
    releases.push(()=>{material.dispose();geometry.dispose();});
  }
  const originals=records.map(record=>record.materials[0].color.clone());
  const part=getFusionMeasureHost()?.app.getDocument();
  const reversed=new Set(part?.kind==='part'&&part.features.length===1?objectsOf(part)?.filter(i=>{
    const f=i.shape?.source;
    return f&&f.format!=='step'&&f.inward;
  }).map(i=>i.id):undefined);
  const update=()=>{
    clear();
    const s=snapshot();
    records.forEach(({materials},i)=>{
      if(s.colored)materials[0].color.setHSL((i*.618+.58)%1,.66,.55);
      else if(reversed.has(records[i].source.meshId))materials[0].color.setHex(0xe59039);
      else materials[0].color.copy(originals[i]);
    });
    if(s.ready){
      if(s.groups)showGroups();
      mark(s.preview??s.targets,0x2198e6);
      if(s.query==='region'){
        mark(s.barriers,0xff9500);
        if(s.seed)mark([s.seed],0x18b076);
      }
      if(s.volume)showVolume(s.volume);
    }
    render();
  };
  const unsubscribe=subscribeSelection(update);
  if(reversed.size)update();
  return ()=>{unsubscribe();observer.disconnect();clear();layer.removeFromParent();};
}
