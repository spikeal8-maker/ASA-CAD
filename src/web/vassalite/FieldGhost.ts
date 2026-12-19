import type {SceneTool} from '../ViewportPresentation';
import {identity,minus} from '../../contracts/spatial';
import type {Preview} from './FieldGeometry';
import type {ObjectPaint} from './ObjectView';

/** Translucent previews share the model buffers and never enter picking. */
export function fieldGhost([T,scene,,,records,render]:Parameters<SceneTool>,paint:()=>ObjectPaint|undefined){
  const group=new T.Group();
  const face=new T.MeshBasicMaterial({color:'#ffab23',transparent:true,opacity:.29,depthWrite:false,side:T.DoubleSide});
  const line=new T.LineBasicMaterial({color:'#df820b',transparent:true,opacity:.86,depthTest:false,depthWrite:false});
  scene.add(group);
  function show(changes?:Preview){
    if(!changes&&!group.children.length)return;
    group.clear();
    if(changes)for(const r of records){
      const style=paint()?.get(r.source.meshId);
      const motion=style&&changes.get(style.root);
      if(!motion||!r.mesh.visible)continue;
      const base=motion([0,0,0]);
      const [u,v,w]=identity.map(axis=>new T.Vector3(...minus(motion(axis),base)));
      const mesh=new T.Mesh(r.mesh.geometry,face);
      const outline=new T.LineSegments(r.edges.geometry,line);
      outline.renderOrder=8;
      mesh.add(outline);
      mesh.matrixAutoUpdate=false;
      mesh.matrix.makeBasis(u,v,w).setPosition(...base);
      mesh.matrixWorldNeedsUpdate=true;
      group.add(mesh);
    }
    render();
  }
  return {show,dispose(){scene.remove(group);group.clear();face.dispose();line.dispose();}};
}