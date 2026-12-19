import { elevation } from '../../contracts/objects';
import { createObjectView, type ObjectPaint } from './ObjectView';
import { createRuler } from './Ruler';
import { createCube } from './ViewCube';
import { createGrips } from './ResizeHandles';
import { checkPrimitive, heightOf, polygon, turned, type Primitive } from '../../contracts/primitive';
import type { SceneTool } from '../ViewportPresentation';

type Three = typeof import('three');
type Preview = { pending: Primitive | null; tint: string; color: string; grid: boolean; colors?:ObjectPaint; edit?:string; z?:number };
type Location = { x: number; y: number };

/** Transient cursor mesh only. The committed geometry comes from the shared runtime. */
export function previewShape(T: Three, p: Primitive) {
  const r = p.width / 2;
  switch (p.kind) {
    case 'roof':case 'wedge':case 'arch':case 'lancet':case 'parapet':{
      const shape=new T.Shape(elevation(p).map(([x,y])=>new T.Vector2(x,y)));
      return new T.ExtrudeGeometry(shape,{depth:p.length,bevelEnabled:false})
        .rotateX(Math.PI/2).translate(0,p.length/2,0).rotateZ(p.angle*Math.PI/180);
    }
    case 'sphere': return new T.SphereGeometry(r, 48, 32).translate(0, 0, r);
    case 'cone': return new T.ConeGeometry(r, p.height, 48).rotateX(Math.PI/2).translate(0, 0, p.height / 2);
    case 'torus': return new T.TorusGeometry(r - p.wall/2, p.wall/2, 24, 64).translate(0, 0, p.wall/2);
    case 'dome': {
      const profile = Array.from({length:33}, (_,i) =>
        new T.Vector2(r * Math.cos(i*Math.PI/64), r * Math.sin(i*Math.PI/64)));
      return new T.LatheGeometry([new T.Vector2(0,0), ...profile], 48).rotateX(Math.PI/2);
    }
    default: {
      const shape = new T.Shape();
      if (p.kind === 'cylinder' || p.kind === 'tube') {
        shape.absarc(0, 0, r, 0, 2*Math.PI, false);
        if (p.kind === 'tube') {
          const inner = new T.Path();
          inner.absarc(0, 0, r-p.wall, 0, 2*Math.PI, true);
          shape.holes.push(inner);
        }
      } else shape.setFromPoints(polygon(p).map(([x,y]) => new T.Vector2(x,y)));
      return new T.ExtrudeGeometry(shape, { depth: heightOf(p), bevelEnabled: false, curveSegments: 32 });
    }
  }
}

/** One binding per editor. Reattach on viewport replacement without resetting the tool. */
export function createPlacement() {
  const ruler = createRuler(), view=createObjectView();
  const grips = createGrips(), cube = createCube();
  let draw: ((state: Preview) => void) | undefined;
  let locate: ((x: number, y: number) => Location | null) | undefined;
  let latest: Preview | undefined;
  const attach: SceneTool = (T, scene, camera, canvas, records, render, controls) => {
    const cleanup=view.bind(T,scene,camera,canvas,records,render,controls);
    cube.bind(camera,controls);
    const originalRender = scene.onAfterRender;
    scene.onAfterRender = ()=>{cube.sync(camera);ruler.sync(camera);};
    const plane = new T.Plane(new T.Vector3(0,0,1), 0);
    const ray = new T.Raycaster();
    const mat = new T.MeshStandardMaterial({ transparent: true, opacity: .67, depthWrite: false, side: T.DoubleSide });
    const ghost = new T.Mesh(new T.BufferGeometry(), mat);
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
      if (Math.abs(ray.ray.direction.z) < .001) return null;
      const hit = ray.ray.intersectPlane(plane, new T.Vector3());
      return hit && Math.abs(hit.x) <= 100 && Math.abs(hit.y) <= 100 ? { x: hit.x, y: hit.y } : null;
    };
    draw = ({pending, color, tint, grid: show, colors, edit, z}) => {
      if (grid) grid.visible = show;
      for (const record of records) {
        record.materials[0].color.set(tint);
        record.edgeMaterial.color.set(tint).multiplyScalar(.45);
      }
      view.paint(colors,edit);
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
        const key = JSON.stringify({ ...p, x: 0, y: 0 });
        if (key !== last) {
          ghost.geometry.dispose();
          ghost.geometry = previewShape(T,p);
          last = key;
        }
        mat.color.set(p.cut ? '#526477' : color);
        mat.depthTest = !p.cut;
        mat.opacity = p.cut ? .38 : .7;
        ghost.position.x = p.x;
        ghost.position.y = p.y;
        ghost.visible = true;
      }
      render();
    };
    if (latest) draw(latest);
    return () => {
      grips.hide();
      scene.onAfterRender = originalRender;
      cleanup?.();
      cube.unbind();
      ruler.sync();
      draw = locate = undefined;
      scene.remove(ghost);
      ghost.geometry.dispose();
      mat.dispose();
    };
  };
  return {
    attach, grips, cube, ruler, view,
    update(state: Preview) { latest = state; draw?.(state); },
    pick(x: number, y: number, step: number) {
      const hit = locate?.(x, y);
      const snap = (n: number) => +(step ? Math.round(n / step) * step : n).toFixed(3);
      return hit && { x: snap(hit.x), y: snap(hit.y) };
    },
  };
}
