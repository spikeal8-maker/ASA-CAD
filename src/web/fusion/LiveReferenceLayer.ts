import {createViewportReferenceLayer as original} from '../viewport/ViewportReferenceLayer';
import type {Material,Vector3} from 'three';
import type {ViewportReferenceScene} from '../viewport/PartReferenceGeometry';
import type {ViewportSelectionSnapshot} from '../viewport/ViewportSelectionController';
import {getFusionDisplay,subscribeFusionDisplay} from './fusionDisplay';
import {isPlaneHoverEnabled,subscribePlaneHover} from '../viewport/planeHoverGate';

/** Round to a 1/2/5 decade step so adaptive spacing stays legible at any size. */
function niceStep(raw:number):number{
 const power=Math.pow(10,Math.floor(Math.log10(raw)));
 const unit=raw/power;
 const snapped=unit<=1?1:unit<=2?2:unit<=5?5:10;
 return snapped*power;
}

/** Keep original plane hit-testing and selection. Only origin presentation changes. */
export function createViewportReferenceLayer(THREE:typeof import('three'),reference:ViewportReferenceScene){
 const layer=original(THREE,reference);
 const span=Math.max(500,...Object.values(reference.bounds).map(Math.abs).map(n=>n*6));
 // Fusion parity (real Fusion 360 reference): an even layout grid with a
 // darker major line every N subdivisions, no radial fade, X/Y axes through
 // the origin and a small origin marker.
 const positions:number[]=[];const colors:number[]=[];
 const gridGeometry=new THREE.BufferGeometry();
 const gridMaterial=new THREE.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
 const grid=new THREE.LineSegments(gridGeometry,gridMaterial);
 grid.rotation.x=Math.PI/2;grid.position.z=-.01;
 grid.frustumCulled=false;
 const majorColor=new THREE.Color(0xc4c4c4),minorColor=new THREE.Color(0xdedede);
 const half=span/2;
 const buildGrid=()=>{
  const display=getFusionDisplay();
  const subdivisions=display.gridMode==='fixed'?display.gridSubdivisions:10;
  const major=display.gridMode==='fixed'?display.gridMajor:niceStep(span/50);
  // Bound the rebuild: at most ~2000 lines per direction regardless of the
  // requested spacing, so a 0.1 mm fixed step cannot freeze the canvas.
  const minor=Math.max(major/subdivisions,span/2000);
  // Lines are anchored at the origin, so major lines coincide with the X/Y axes.
  const steps=Math.max(1,Math.min(1000,Math.floor(half/minor)));
  positions.length=0;colors.length=0;
  const vertex=(x:number,z:number,isMajor:boolean)=>{
   positions.push(x,0,z);
   const c=isMajor?majorColor:minorColor;
   colors.push(c.r,c.g,c.b,isMajor?.42:.22);
  };
  for(let k=-steps;k<=steps;k++){
   const c=k*minor,isMajor=k%subdivisions===0;
   vertex(c,-steps*minor,isMajor);vertex(c,steps*minor,isMajor);
   vertex(-steps*minor,c,isMajor);vertex(steps*minor,c,isMajor);
  }
  const positionAttr=gridGeometry.getAttribute('position') as InstanceType<typeof THREE.Float32BufferAttribute>|undefined;
  if(positionAttr&&positionAttr.array.length===positions.length){
   // Same vertex count: update the existing buffers without touching `count`.
   positionAttr.copyArray(positions);positionAttr.needsUpdate=true;
   const colorAttr=gridGeometry.getAttribute('color') as InstanceType<typeof THREE.Float32BufferAttribute>;
   colorAttr.copyArray(colors);colorAttr.needsUpdate=true;
  }else{
   // Different vertex count: copyArray cannot grow a typed array or update
   // `count` in three 0.170, so replace the attributes instead.
   gridGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
   gridGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  }
  gridGeometry.computeBoundingSphere();
 };
 buildGrid();
 // Axes and origin marker, sized to the same span as the grid.
 const axisCount=64;
 const makeAxis=(from:Vector3,to:Vector3,color:number)=>{
  const g=new THREE.BufferGeometry().setFromPoints([from,to]);
  const m=new THREE.LineBasicMaterial({color,transparent:true,opacity:.85,depthWrite:false});
  const line=new THREE.Line(g,m);line.frustumCulled=false;return line;
 };
 const axes=[makeAxis(new THREE.Vector3(-half,0,.004),new THREE.Vector3(half,0,.004),0xdf7575),makeAxis(new THREE.Vector3(0,-half,.004),new THREE.Vector3(0,half,.004),0x7f61cb)];
 const originRadius=Math.max(2,span*.004),originPoints:Vector3[]=[];
 for(let i=0;i<=axisCount;i++){const a=i/axisCount*Math.PI*2;originPoints.push(new THREE.Vector3(Math.cos(a)*originRadius,Math.sin(a)*originRadius,.006));}
 const originGeometry=new THREE.BufferGeometry().setFromPoints(originPoints);
 const originMaterial=new THREE.LineBasicMaterial({color:0x9a9a9a,transparent:true,opacity:.85,depthWrite:false});
 const originMarker=new THREE.Line(originGeometry,originMaterial);originMarker.frustumCulled=false;
 axes.forEach(a=>layer.group.add(a));
 layer.group.add(originMarker);
 const outlines=layer.group.children.filter(c=>c instanceof THREE.LineLoop&&c.userData.cadPlaneId);
 outlines.forEach(c=>{c.visible=false;});
 // The base layer draws X/Y/Z axis lines; the Fusion ground shows only the
 // grid axes we draw here, so hide the base set to avoid duplicates.
 layer.group.children.filter(c=>c.userData?.cadAxis).forEach(c=>{c.visible=false;});
 layer.group.add(grid);
 let lastSnapshot:Readonly<ViewportSelectionSnapshot>|null=null;
 const applySnapshot=(snapshot:Readonly<ViewportSelectionSnapshot>)=>{
  // The shared base layer gates the fill; the outline follows the same store.
  layer.refresh(snapshot);
  const enabled=isPlaneHoverEnabled();
  const hover=enabled&&snapshot.hoverCandidate?.kind==='base-plane'?snapshot.hoverCandidate.planeId:null;
  const selected=snapshot.selectedCommandCandidate?.kind==='base-plane'?snapshot.selectedCommandCandidate.planeId:snapshot.selectedPlaneId;
  for(const outline of outlines)outline.visible=outline.userData.cadPlaneId===hover||outline.userData.cadPlaneId===selected;
 };
 let lastSignature='';
 const syncDisplay=()=>{
  const display=getFusionDisplay();
  grid.visible=display.gridVisible;
  const signature=display.gridMode+'|'+display.gridMajor+'|'+display.gridSubdivisions;
  if(signature!==lastSignature){lastSignature=signature;buildGrid();}
  // A command ending must clear a hovered plane immediately, without waiting
  // for the next pointer move.
  if(lastSnapshot)applySnapshot(lastSnapshot);
 };
 lastSignature=getFusionDisplay().gridMode+'|'+getFusionDisplay().gridMajor+'|'+getFusionDisplay().gridSubdivisions;
 syncDisplay();
 const unsubscribe=subscribeFusionDisplay(syncDisplay);
 const unsubscribeGate=subscribePlaneHover(()=>{if(lastSnapshot)applySnapshot(lastSnapshot);});
 const refresh=(snapshot:Readonly<ViewportSelectionSnapshot>)=>{lastSnapshot=snapshot;applySnapshot(snapshot);};
 const dispose=()=>{
  unsubscribe();unsubscribeGate();
  gridGeometry.dispose();gridMaterial.dispose();
  axes.forEach(a=>{a.geometry.dispose();(a.material as Material).dispose();});
  originGeometry.dispose();originMaterial.dispose();
  layer.dispose();
 };
 return {...layer,refresh,dispose};
}
