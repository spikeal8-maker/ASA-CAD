import { allTiles as catalog, type Tile } from './catalog';
import { previewShape } from './Placement';

let images: Promise<Map<string,string>> | undefined;

/** Render the actual tool profiles once. Release the temporary context before interaction. */
export function studio() {
  return images ??= import('three').then(T => {
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    const scene = new T.Scene();
    const result = new Map<string,string>();
    const size = 148;
    try {
      renderer.setSize(size,size,false);
      const cam = new T.OrthographicCamera(-1,1,1,-1,.01,1000);
      cam.up.set(0,0,1);
      scene.add(new T.HemisphereLight(0xffffff,0xcad7ee,1.61));
      const key = new T.DirectionalLight(0xffffff,2.22);
      key.position.set(2,-3,6);
      const rim = new T.DirectionalLight(0xc5e7ff,1.28);
      rim.position.set(3,1,1);
      scene.add(key,rim);
      function image({value, color}:Tile) {
        const p = {...value};
        if (p.kind === 'box') p.width=p.height=p.length=22;
        if (p.kind === 'cylinder') p.width=p.height;
        const cut = p.cut;
        const geometry = previewShape(T,p);
        geometry.center();
        const mat = new T.MeshStandardMaterial({ color:cut?'#b4bdc9':color, roughness:.62,
          metalness:.02, polygonOffset:true, polygonOffsetUnits:1, polygonOffsetFactor:1 });
        const mesh = new T.Mesh(geometry,mat);
        const edgeMaterial = new T.LineBasicMaterial({color:cut?'#667383':'#20324a',transparent:true,opacity:.61});
        const edges = new T.LineSegments(new T.EdgesGeometry(geometry,24),edgeMaterial);
        scene.add(mesh,edges);
        const raised = ['heart','star','cross','torus'].includes(p.kind);
        cam.position.set(53,-108,raised?110:65);
        cam.lookAt(0,0,0);
        cam.zoom=1;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        const bounds = new T.Box3(), point = new T.Vector3();
        const coords = geometry.getAttribute('position');
        for(let i=0;i<coords.count;i++) bounds.expandByPoint(point.fromBufferAttribute(coords,i).project(cam));
        mesh.position.copy(bounds.getCenter(point).unproject(cam)).negate();
        // Offset in the image plane only, keeping the model's original depth.
        mesh.position.addScaledVector(cam.position,-mesh.position.dot(cam.position)/cam.position.lengthSq());
        edges.position.copy(mesh.position);
        const extent = bounds.getSize(point);
        cam.zoom=1.77/Math.max(extent.x,extent.y);
        cam.updateProjectionMatrix();
        renderer.render(scene,cam);
        const tile = document.createElement('canvas');
        tile.width = tile.height = size;
        const ctx = tile.getContext('2d')!;
        ctx.drawImage(renderer.domElement,0,0);
        if(cut) {
          ctx.globalCompositeOperation = 'source-atop';
          ctx.strokeStyle='rgba(255,255,255,.42)';
          ctx.lineWidth=10;
          for(let offset=-size;offset<size;offset+=25){
            ctx.beginPath();ctx.moveTo(offset,0);ctx.lineTo(offset+size,size);ctx.stroke();
          }
        }
        // A fine silhouette keeps the lit edge legible on the pale library background.
        ctx.globalCompositeOperation='destination-over';
        ctx.shadowColor=cut?'#4d5768':'#192334';
        ctx.shadowBlur=1.6;
        for(let i=0;i<2;i++) ctx.drawImage(renderer.domElement,0,0);
        scene.remove(mesh,edges);
        geometry.dispose();mat.dispose();edges.geometry.dispose();edgeMaterial.dispose();
        return tile.toDataURL('image/png');
      }
      for (const tile of catalog) result.set(tile.name,image(tile));
      return result;
    } finally {
      renderer.dispose();
      renderer.forceContextLoss();
    }
  }).catch(()=>new Map<string,string>());
}
