import {createViewportReferenceLayer as original} from '../viewport/ViewportReferenceLayer';
import type {ViewportReferenceScene} from '../viewport/PartReferenceGeometry';
import type {ViewportSelectionSnapshot} from '../viewport/ViewportSelectionController';
/** Keep original plane hit-testing and selection. Only origin presentation changes. */
export function createViewportReferenceLayer(THREE:typeof import('three'),reference:ViewportReferenceScene){
 const layer=original(THREE,reference);
 const span=Math.max(500,...Object.values(reference.bounds).map(Math.abs).map(n=>n*6));
 const divisions=200,step=span/divisions,half=span/2,segs=48;
 // Manual grid: GridHelper emits one full-span segment per line, so per-vertex
 // radial alpha would live only at the rim (invisible grid). Subdividing each
 // line samples the fade; per-vertex alpha (color itemSize 4) fades the grid
 // toward its rim instead of running hard to the horizon and dominating.
 const gridColor=new THREE.Color(0xd3d8dd);
 const positions:number[]=[];const colors:number[]=[];
 const fadeAt=(x:number,z:number)=>{const f=Math.max(0,1-Math.hypot(x,z)/(span*.45));return f*f;};
 const vertex=(x:number,z:number)=>{positions.push(x,0,z);colors.push(gridColor.r,gridColor.g,gridColor.b,fadeAt(x,z));};
 for(let d=0;d<=divisions;d++){
  const c=-half+d*step;
  for(let s=0;s<segs;s++){
   const t0=-half+span*s/segs,t1=-half+span*(s+1)/segs;
   vertex(c,t0);vertex(c,t1);
   vertex(t0,c);vertex(t1,c);
  }
 }
 const gridGeometry=new THREE.BufferGeometry();
 gridGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 gridGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
 const grid=new THREE.LineSegments(gridGeometry,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.55,depthWrite:false}));
 grid.rotation.x=Math.PI/2;grid.position.z=-.01;
 const materials=Array.isArray(grid.material)?grid.material:[grid.material];
 const outlines=layer.group.children.filter(c=>c instanceof THREE.LineLoop&&c.userData.cadPlaneId);
 outlines.forEach(c=>{c.visible=false;});
 layer.group.add(grid);
 const refresh=(snapshot:Readonly<ViewportSelectionSnapshot>)=>{
  layer.refresh(snapshot);
  const hover=snapshot.hoverCandidate?.kind==='base-plane'?snapshot.hoverCandidate.planeId:null;
  const selected=snapshot.selectedCommandCandidate?.kind==='base-plane'?snapshot.selectedCommandCandidate.planeId:snapshot.selectedPlaneId;
  for(const outline of outlines)outline.visible=outline.userData.cadPlaneId===hover||outline.userData.cadPlaneId===selected;
 };
 const dispose=()=>{grid.geometry.dispose();materials.forEach(m=>m.dispose());layer.dispose();};
 return {...layer,refresh,dispose};
}
