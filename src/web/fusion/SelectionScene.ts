import type {SceneTool} from '../ViewportPresentation';
import {pointerHits} from '../viewport/ViewportPointerHits';
import {profileDepth} from '../viewport/ProfileDepth';
import {navigation} from './navigation';
import {allKinds,body,canonical,key,type Kind,type Target} from './SelectionGeometry';
import {byArea,rectangle,type Point} from './SelectionArea';
import {attachSelection,commit,patch,pickBoundary,snapshot} from './SelectionState';
import {selectionOverlay} from './SelectionOverlay';
import {centroid,within} from './SelectionVolume';

export const fusionLayer:SceneTool=(...args)=>{
  const depth=profileDepth(...args);
  const [three,,camera,canvas,records]=args;
  if(!records.length||!canvas.closest('.live-scene'))return depth;
  const layer=selectionOverlay(...args);
  const detach=attachSelection({records,center:m=>centroid(three,m),within:(m,v)=>within(three,m,v)});
  const ray=new three.Raycaster(),pointer=new three.Vector2(),point=new three.Vector3();
  const begin=()=>({id:0,path:[] as Point[],node:document.createElementNS('http://www.w3.org/2000/svg','svg')});
  let drag:ReturnType<typeof begin>|null=null;
  let suppress=false;
  const viewport=()=>snapshot().ready&&navigation.snapshot().mode==='select';
  const position=(e:PointerEvent):Point=>({x:e.clientX,y:e.clientY});
  const hit=(event:PointerEvent,types:readonly Kind[]):Target|undefined=>{
    const mode=types.includes('edge')&&types.length===1?'edge':types.includes('face')?'face':'none';
    const preselect=types.includes('edge')&&types.length>1;
    const result=pointerHits(event,canvas,camera,pointer,ray,records,mode,()=>[],preselect);
    const surface=result.surface;
    if(surface&&types.includes(surface.kind)){
      const record=records.find(r=>r.source.meshId===surface.meshId);
      return record&&canonical(surface,record);
    }
    const candidate=result.targets[0];
    if(types.includes('body')&&candidate&&'meshId' in candidate){
      const record=records.find(r=>r.source.meshId===candidate.meshId);
      if(record)return body(record.source);
    }
  };
  function reset(){
    if(!drag)return;
    const {id,node}=drag;
    drag=null;node.remove();
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  function down(e:PointerEvent){
    if(e.target!==canvas||e.button!==0||!e.isPrimary||!viewport())return;
    suppress=false;
    const s=snapshot();
    if(s.query&&s.query!=='boundary'&&s.query!=='region')return;
    if(!s.mode&&!s.query&&!s.append&&s.kinds===allKinds&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey){
      if(s.targets.length)patch({targets:[]});
      return;
    }
    reset();
    e.stopImmediatePropagation();
    e.preventDefault();
    suppress=true;
    drag=begin();drag.id=e.pointerId;drag.path.push(position(e));
    canvas.setPointerCapture(e.pointerId);
    if(!s.mode)return;
    const g=drag.node;
    g.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:10000';
    const shape=document.createElementNS(g.namespaceURI,'polyline');
    shape.setAttribute('stroke-width',s.mode==='paint'?'6':'1.4');
    shape.setAttribute('stroke-linecap','round');
    g.appendChild(shape);document.body.appendChild(g);
  }
  function move(e:PointerEvent){
    if(!drag||drag.id!==e.pointerId)return;
    e.stopImmediatePropagation();
    if(!viewport()){reset();return;}
    const {node,path}=drag,mode=snapshot().mode;
    if(!mode)return;
    const b=position(e),last=path[path.length-1];
    if(Math.hypot(last.x-b.x,last.y-b.y)<3)return;
    if(mode==='window'&&path.length>1)path.pop();
    path.push(b);
    const pts=mode==='window'?rectangle(path[0],b):path;
    const shape=node.firstElementChild!;
    const ink=b.x<path[0].x?'#148044':'#147ad3';
    shape.setAttribute('points',pts.concat(mode==='paint'?[]:[pts[0]]).map(v=>v.x+','+v.y).join(' '));
    shape.setAttribute('fill',mode==='paint'?'none':ink+'23');
    shape.setAttribute('stroke',mode==='paint'?'#147ad377':ink);
  }
  function paint(path:Point[],types:readonly Kind[],e:PointerEvent){
    const hits=new Map<string,Target>();
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/5));
      for(let j=i===1?0:1;j<=n;j++){
        const p=hit({clientX:a.x+(b.x-a.x)*j/n,clientY:a.y+(b.y-a.y)*j/n,pointerType:e.pointerType} as PointerEvent,types);
        if(p)hits.set(key(p),p);
      }
    }
    return [...hits.values()];
  }
  function up(e:PointerEvent){
    if(!drag||drag.id!==e.pointerId)return;
    e.stopImmediatePropagation();
    const {path}=drag;
    reset();
    if(!viewport())return;
    const {query,mode,kinds,pickSeed,append}=snapshot();
    const a=path[0],b=position(e);
    const moved=Math.hypot(b.x-a.x,b.y-a.y)>4||path.length>2;
    if(query==='boundary'){
      const at=hit(e,['body']);
      if(at&&!moved)patch({anchor:at.meshId});
      return;
    }
    if(query==='region'){
      if(!moved)pickBoundary(hit(e,pickSeed?['face']:['face','edge']));
      return;
    }
    if(query||!mode&&moved)return;
    const edit=append||e.shiftKey?'add':e.ctrlKey||e.metaKey?'toggle':'replace';
    const types:readonly Kind[]=kinds===allKinds&&mode?['body']:kinds;
    if(!moved){
      const p=hit(e,types);
      commit(p?[p]:[],edit);
      return;
    }
    path.push(b);
    if(mode==='paint'){commit(paint(path,types,e),edit);return;}
    const rect=canvas.getBoundingClientRect();
    const area=mode==='window'?rectangle(a,b):path;
    commit(byArea(records,types,area,b.x<a.x,(positions,i)=>{
      point.fromArray(positions,i*3).project(camera);
      return {x:rect.left+(point.x+1)*rect.width/2,y:rect.top+(1-point.y)*rect.height/2};
    }),edit);
  }
  function click(e:MouseEvent){
    if(e.target===canvas&&suppress&&e.button===0){
      suppress=false;e.preventDefault();e.stopImmediatePropagation();
    }
  }
  const cancel=(e:PointerEvent)=>{if(e.pointerId===drag?.id)reset();};
  const keydown=(e:KeyboardEvent)=>{if(e.key==='Escape')reset();};
  const root=canvas.closest<HTMLElement>('.live-scene')!;
  root.addEventListener('pointerdown',down,true);
  root.addEventListener('pointermove',move,true);
  root.addEventListener('pointerup',up,true);
  root.addEventListener('click',click,true);
  root.addEventListener('pointercancel',cancel,true);
  root.addEventListener('lostpointercapture',cancel,true);
  window.addEventListener('keydown',keydown,true);
  return ()=>{
    reset();
    root.removeEventListener('pointerdown',down,true);
    root.removeEventListener('pointermove',move,true);
    root.removeEventListener('pointerup',up,true);
    root.removeEventListener('click',click,true);
    root.removeEventListener('pointercancel',cancel,true);
    root.removeEventListener('lostpointercapture',cancel,true);
    window.removeEventListener('keydown',keydown,true);
    layer();detach();depth();
  };
}
