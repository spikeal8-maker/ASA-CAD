import {createViewportReferenceLayer as original} from '../viewport/ViewportReferenceLayer';
import type {Material,Vector3} from 'three';
import type {ViewportReferenceScene} from '../viewport/PartReferenceGeometry';
import type {ViewportSelectionSnapshot} from '../viewport/ViewportSelectionController';
import {FUSION_VISUAL_TOKENS} from '../viewportTokens';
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
 // darker major line every N subdivisions, a soft radial fade into the white
 // canvas, X/Y axes through the origin and a small origin marker.
 const positions:number[]=[];const colors:number[]=[];
 const gridGeometry=new THREE.BufferGeometry();
 const gridMaterial=new THREE.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
 const grid=new THREE.LineSegments(gridGeometry,gridMaterial);
 grid.rotation.x=Math.PI/2;grid.position.z=-.01;
 grid.frustumCulled=false;
 const majorColor=new THREE.Color(FUSION_VISUAL_TOKENS.gridMajor),minorColor=new THREE.Color(FUSION_VISUAL_TOKENS.gridMinor);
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
  const extent=steps*minor;
  const fadeSegments=8;
  positions.length=0;colors.length=0;
  // Radial fade removes the hard square edge and thins far perspective grids
  // into the white canvas while keeping the center around the model crisp.
  const fade=(x:number,z:number)=>{
   const ratio=Math.min(1,Math.hypot(x,z)/half);
   if(ratio<=.6)return 1;
   const t=(ratio-.6)/.4;
   return 1-t*t*(3-2*t);
  };
  const vertex=(x:number,z:number,isMajor:boolean)=>{
   positions.push(x,0,z);
   const c=isMajor?majorColor:minorColor;
   colors.push(c.r,c.g,c.b,fade(x,z)*(isMajor?FUSION_VISUAL_TOKENS.gridMajorOpacity:FUSION_VISUAL_TOKENS.gridMinorOpacity));
  };
  const spanLine=(major:boolean,alongX:boolean,at:number)=>{
   for(let s=0;s<fadeSegments;s++){
    const a=-extent+2*extent*s/fadeSegments,b=-extent+2*extent*(s+1)/fadeSegments;
    if(alongX){vertex(a,at,major);vertex(b,at,major);}
    else{vertex(at,a,major);vertex(at,b,major);}
   }
  };
  for(let k=-steps;k<=steps;k++){
   const c=k*minor,isMajor=k%subdivisions===0;
   spanLine(isMajor,false,c);
   spanLine(isMajor,true,c);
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
  const m=new THREE.LineBasicMaterial({color,transparent:true,opacity:FUSION_VISUAL_TOKENS.axisOpacity,depthWrite:false});
  const line=new THREE.Line(g,m);line.frustumCulled=false;return line;
 };
 const axes=[makeAxis(new THREE.Vector3(-half,0,.004),new THREE.Vector3(half,0,.004),FUSION_VISUAL_TOKENS.axisX),makeAxis(new THREE.Vector3(0,-half,.004),new THREE.Vector3(0,half,.004),FUSION_VISUAL_TOKENS.axisY)];
 const originRadius=Math.max(2,span*.004),originPoints:Vector3[]=[];
 for(let i=0;i<=axisCount;i++){const a=i/axisCount*Math.PI*2;originPoints.push(new THREE.Vector3(Math.cos(a)*originRadius,Math.sin(a)*originRadius,.006));}
 const originGeometry=new THREE.BufferGeometry().setFromPoints(originPoints);
 const originMaterial=new THREE.LineBasicMaterial({color:FUSION_VISUAL_TOKENS.originMarker,transparent:true,opacity:FUSION_VISUAL_TOKENS.originMarkerOpacity,depthWrite:false});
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
