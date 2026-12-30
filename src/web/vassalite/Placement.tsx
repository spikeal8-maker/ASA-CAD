import {previewShape} from './PrimitiveGeometry';
export {previewShape} from './PrimitiveGeometry';
import {pendingShapes} from './PendingShapes';
import {ink,previewEdges} from './ShapeEdges';
import type { Draft } from './Inspector';
import { tableView } from './TableView';
import { frameBinding } from './SelectionFrame';
import { floor, project, minus, type Frame, type V3 } from '../../contracts/spatial';
import type { Mat } from './Workplane';
import { createObjectView, type ObjectPaint } from './ObjectView';
import { createRuler } from './Ruler';
import { createCube } from './ViewCube';
import { createGrips } from './ResizeHandles';
import { checkPrimitive, turned, type Primitive } from '../../contracts/primitive';
import type { SceneTool } from '../ViewportPresentation';

type Preview = { waiting:Draft[]; plane:Frame;mat:Mat;pending: Primitive | null; tint: string; color: string; grid: boolean; colors?:ObjectPaint; edit?:string; z?:number };
type Location = { x: number; y: number };

/** One binding per editor. Reattach on viewport replacement without resetting the tool. */
export function createPlacement() {
  const frame=frameBinding(),ruler = createRuler(), view=createObjectView();
  const grips = createGrips(), cube = createCube();
  let draw: ((state: Preview) => void) | undefined;
  let locate: ((x: number, y: number) => Location | null) | undefined;
  let latest: Preview | undefined;
  const attach: SceneTool = (T, scene, camera, canvas, records, render, controls) => {
    const pendingTools=pendingShapes(T,scene,previewShape);
    const cleanup=view.bind(T,scene,camera,canvas,records,render,controls);
    const table=tableView([T,scene,camera,canvas,records,render,controls],()=>latest!.mat);
    const sceneNear=camera.near;
    cube.bind(camera,controls,render);
    const originalRender = scene.onAfterRender;
    const before=scene.onBeforeRender;
    scene.onBeforeRender=renderer=>{
      // Recover the original depth precision when zooming back out.
      const distance=camera.position.distanceTo(controls.target);
      const near=Math.min(sceneNear,Math.max(.00001,distance*.01));
      if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix();}
      table.before(renderer);
      if('syncDistance' in camera&&typeof camera.syncDistance==='function')
        camera.syncDistance(distance);
    };
    scene.onAfterRender = ()=>{cube.sync(camera);frame.sync(camera,view.pose());ruler.sync(camera);};
    const plane = new T.Plane(new T.Vector3(0,0,1), 0);
    const ray = new T.Raycaster();
    const mat = new T.MeshStandardMaterial({ transparent: true, opacity: .67, depthWrite: false, side: T.DoubleSide });
    const ghost = new T.Mesh(new T.BufferGeometry(), mat);
    let releaseEdges:(()=>void)|undefined;
    ghost.visible = false;
    ghost.onAfterRender = () => { if (latest?.pending) grips.project(T, camera, latest.pending,latest.z); };
    ghost.renderOrder = 5;
    scene.add(ghost);
    const grid = scene.getObjectByName('asa-workplane');
    let last = '';
    locate = (x,y) => {
      const rect = canvas.getBoundingClientRect();
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
      ray.setFromCamera(new T.Vector2((x-rect.left)*2/rect.width-1, 1-(y-rect.top)*2/rect.height), camera);
      if(!latest)return null;
      const f=latest.plane;
      plane.setFromNormalAndCoplanarPoint(new T.Vector3(...f.axes[2]),new T.Vector3(...f.origin));
      if(Math.abs(plane.normal.dot(ray.ray.direction))<.001)return null;
      const hit = ray.ray.intersectPlane(plane, new T.Vector3());
      if(!hit)return null;
      // In a side view the camera may lie on the workplane. A zero-distance
      // intersection would drop every object at the camera itself.
      const depth=hit.clone().project(camera).z;
      if(!Number.isFinite(depth)||depth< -1||depth>1)return null;
      const [u,v]=project(f.axes,minus(hit.toArray() as V3,f.origin));
      // The grid is a visual reference. Only the ray and the document's coordinate range limit placement.
      return hit.toArray().every(v=>Number.isFinite(v)&&Math.abs(v)<=100000)?{x:u,y:v}:null;
    };
    let painted:Preview|undefined;
    draw = ({pending, color, tint, grid: show, colors, edit, z}) => {
      if(latest&&(!painted||painted.mat!==latest.mat||painted.plane!==latest.plane)){
        if(grid){
          grid.visible=show;
          grid.userData.configure(latest.mat,latest.plane,latest.plane!==floor);
        }
        view.plane(latest.plane.axes[2]);
        table.apply(latest.mat);
      }
      if(!painted||painted.colors!==colors||painted.edit!==edit||painted.tint!==tint){
        for(const record of records)if(!colors?.has(record.source.meshId)){
          record.materials[0].color.set(record.source.color??tint);
          record.edgeMaterial.color.set(ink);
        }
        view.paint(colors,edit);
      }
      if(latest&&painted?.waiting!==latest.waiting)pendingTools(latest.waiting);
      painted=latest;
      grips.hide();
      ghost.visible = false;
      if (pending) {
        const p = { ...pending };
        try { checkPrimitive(p,!!colors); } catch { render(); return; }
        if (!colors && p.cut && !turned(p.kind)) {
          const bounds = new T.Box3();
          for (const record of records) bounds.expandByObject(record.mesh);
          if (!bounds.isEmpty()) { p.height = bounds.max.z - bounds.min.z + 2; ghost.position.z = bounds.min.z - 1; }
        } else ghost.position.z = z??0;
        const key = JSON.stringify({ ...p, x: 0, y: 0, basis:undefined });
        if (key !== last) {
          releaseEdges?.();
          ghost.geometry.dispose();
          ghost.geometry = previewShape(T,p);
          releaseEdges = p.cut ? undefined : previewEdges(T,ghost,!!p.radius);
          last = key;
        }
        mat.color.set(p.cut ? '#526477' : color);
        // A solid preview writes its own front surface before the outline.
        // Hole tools must still show the intersection with an existing body.
        mat.depthWrite = mat.depthTest = !p.cut;
        mat.opacity = p.cut ? .38 : .88;
        ghost.position.x = p.x;
        ghost.position.y = p.y;
        ghost.quaternion.identity();
        if(p.basis){
          const [u,v,w]=p.basis.map(axis=>new T.Vector3(...axis));
          ghost.setRotationFromMatrix(new T.Matrix4().makeBasis(u,v,w));
        }
        ghost.visible = true;
      }
      render();
    };
    if (latest) draw(latest);
    return () => {
      grips.hide();
      scene.onAfterRender = originalRender;
      scene.onBeforeRender=before;
      pendingTools([]);
      cleanup?.();
      cube.unbind();table.dispose();
      ruler.sync();
      draw = locate = undefined;
      scene.remove(ghost);
      releaseEdges?.();
      ghost.geometry.dispose();
      mat.dispose();
    };
  };
  return {
    attach, frame, grips, cube, ruler, view,
    float(next?:Draft){
      if(latest)draw?.(next?{...latest,pending:next.value,z:next.z,color:next.color}:latest);
    },
    update(state: Preview) { latest = state; draw?.(state); },
    pick(x: number, y: number, step: number) {
      const hit = locate?.(x, y);
      const snap = (n: number) => +(step ? Math.round(n / step) * step : n).toFixed(3);
      return hit && { x: snap(hit.x), y: snap(hit.y) };
    },
  };
}
