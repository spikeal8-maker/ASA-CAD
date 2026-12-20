import {createViewportReferenceLayer as original} from '../viewport/ViewportReferenceLayer';
import type {LineBasicMaterial,Material,MeshBasicMaterial,Vector3} from 'three';
import type {ViewportReferenceScene} from '../viewport/PartReferenceGeometry';
import type {ViewportSelectionSnapshot} from '../viewport/ViewportSelectionController';
import {FUSION_VISUAL_TOKENS} from '../viewportTokens';
import {getFusionDisplay,subscribeFusionDisplay} from './fusionDisplay';
import {isPlaneHoverEnabled,subscribePlaneHover} from '../viewport/planeHoverGate';
import {cancelFusionRedraw,requestFusionRedraw} from './fusionRenderBridge';

/** Round to a 1/2/5 decade step so adaptive spacing stays legible at any size. */
function niceStep(raw:number):number{
 const power=Math.pow(10,Math.floor(Math.log10(raw)));
 const unit=raw/power;
 const snapped=unit<=1?1:unit<=2?2:unit<=5?5:10;
 return snapped*power;
}

/** Fusion origin planes: one square sheet of this size per quadrant, separated
 * from the origin by a small gap so the triad/marker stay readable. */
const ORIGIN_PLANE_SIZE=23.5;
const ORIGIN_PLANE_GAP=ORIGIN_PLANE_SIZE*.146;
const PLANE_VIEW={
 fill:0xffbb41,fillOpacity:.4,
 hoverFill:0xe9e5de,floorHoverFill:0xa6b2d9,hoverOpacity:1,
 stroke:0xf2aa5e,
 label:'#e68035',
};
/** [u, v] signs that place each origin sheet in the Fusion reference layout. */
const PLANE_QUADRANT:Readonly<Record<string,readonly [number,number]>>={XY:[1,-1],XZ:[1,1],YZ:[-1,1]};
/** Label position fractions along each sheet's signed (u, v) axes. */
const LABEL_AT:Readonly<Record<string,readonly [number,number]>>={XY:[.81,.14],XZ:[.18,.90],YZ:[.86,.18]};
/** Reference Fusion (Y-up) labels painted on the matching visual sheet, with
 * in-plane reading axes that keep each label skewed like the reference.
 * Ground sheet in the source CAD XY plane reads "ZX" in the Y-up reference
 * (sample-1 floor label ZX; upper-right wing XY; left wing YZ), so the
 * source->reference text map is intentional: XY->ZX, XZ->XY, YZ->YZ. */
const LABEL_TEXT:Readonly<Record<string,string>>={XY:'ZX',XZ:'XY',YZ:'YZ'};
const LABEL_AXES:Readonly<Record<string,{x:readonly [number,number,number];y:readonly [number,number,number]}>>={
 XY:{x:[0,1,0],y:[-1,0,0]},XZ:{x:[1,0,0],y:[0,0,1]},YZ:{x:[0,0,1],y:[0,1,0]},
};

function textTexture(THREE:typeof import('three'),text:string,font:string,color:string){
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
 const ctx=canvas.getContext('2d');
 if(!ctx)return null;
 ctx.clearRect(0,0,256,128);
 ctx.font=font;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
 ctx.fillText(text,128,68);
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;
 texture.needsUpdate=true;
 return texture;
}

function markerTexture(THREE:typeof import('three')){
 const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;
 const ctx=canvas.getContext('2d');
 if(!ctx)return null;
 ctx.clearRect(0,0,96,96);
 ctx.beginPath();ctx.arc(48,48,40,0,Math.PI*2);
 ctx.fillStyle='#fff';ctx.fill();
 ctx.lineWidth=13;ctx.strokeStyle='#b3b3b3';ctx.stroke();
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;
 texture.needsUpdate=true;
 return texture;
}

function quadGeometry(THREE:typeof import('three'),center:readonly number[],xDir:readonly number[],yDir:readonly number[],width:number,height:number){
 const hw=width/2,hh=height/2;
 const point=(sx:number,sy:number)=>[
  center[0]+xDir[0]*hw*sx+yDir[0]*hh*sy,
  center[1]+xDir[1]*hw*sx+yDir[1]*hh*sy,
  center[2]+xDir[2]*hw*sx+yDir[2]*hh*sy,
 ];
 const p0=point(-1,-1),p1=point(1,-1),p2=point(1,1),p3=point(-1,1);
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([...p0,...p1,...p2,...p0,...p2,...p3],3));
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,0,1,1,0,1],2));
 return geometry;
}

/** Keep original plane hit-testing and selection. Only origin presentation changes. */
export function createViewportReferenceLayer(THREE:typeof import('three'),reference:ViewportReferenceScene){
 const layer=original(THREE,reference);
 const span=Math.max(500,...Object.values(reference.bounds).map(Math.abs).map(n=>n*6));
 // Fusion parity (real Fusion 360 reference): an even layout grid with a
 // darker major line every N subdivisions, constant opacity across the whole
 // extent (no radial fade), X/Y axes through the origin and a small origin marker.
 const positions:number[]=[];const colors:number[]=[];
 const gridGeometry=new THREE.BufferGeometry();
 // The layout is a background, even under a solid crossing the XY plane.
 // Keep alpha blending but submit these lines before opaque faces. No extra
 // render pass, depth clear or camera-dependent displacement is needed.
 const background={
  transparent:false,depthWrite:false,blending:THREE.CustomBlending,
  blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor,
 } as const;
 const gridMaterial=new THREE.LineBasicMaterial({...background,vertexColors:true});
 const grid=new THREE.LineSegments(gridGeometry,gridMaterial);
 grid.rotation.x=Math.PI/2;grid.renderOrder=-3;
 grid.frustumCulled=false;
 const majorColor=new THREE.Color(FUSION_VISUAL_TOKENS.gridMajor),minorColor=new THREE.Color(FUSION_VISUAL_TOKENS.gridMinor);
 const half=span/2,groundExtent=half*4;
 const buildGrid=()=>{
  const display=getFusionDisplay();
  const subdivisions=display.gridMode==='fixed'?display.gridSubdivisions:5;
  const major=display.gridMode==='fixed'?display.gridMajor:niceStep(span/10);
  // Bound the rebuild: at most ~2000 lines per direction regardless of the
  // requested spacing, so a 0.1 mm fixed step cannot freeze the canvas.
  const minor=Math.max(major/subdivisions,span/2000);
  // Lines are anchored at the origin, so major lines coincide with the X/Y axes.
  // Draw to 4x the home half-span so zoom-out does not expose a square cutoff
  // while preserving the adaptive minor/major spacing; the 1000-step cap still
  // bounds extreme fixed-grid requests.
  const steps=Math.max(1,Math.min(1000,Math.floor(groundExtent/minor)));
  const extent=steps*minor;
  positions.length=0;colors.length=0;
  const vertex=(x:number,z:number,isMajor:boolean)=>{
   positions.push(x,0,z);
   const c=isMajor?majorColor:minorColor;
   colors.push(c.r,c.g,c.b,isMajor?FUSION_VISUAL_TOKENS.gridMajorOpacity:FUSION_VISUAL_TOKENS.gridMinorOpacity);
  };
  for(let k=-steps;k<=steps;k++){
   const c=k*minor,isMajor=k%subdivisions===0;
   vertex(c,-extent,isMajor);vertex(c,extent,isMajor);
   vertex(-extent,c,isMajor);vertex(extent,c,isMajor);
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
 // Axes and origin marker, sized to the same wide ground footprint as the grid.
 const axisCount=64;
 const makeAxis=(from:Vector3,to:Vector3,color:number)=>{
  const g=new THREE.BufferGeometry().setFromPoints([from,to]);
  const m=new THREE.LineBasicMaterial({...background,color,opacity:FUSION_VISUAL_TOKENS.axisOpacity});
  const line=new THREE.Line(g,m);line.frustumCulled=false;line.renderOrder=-2;return line;
 };
 const axes=[makeAxis(new THREE.Vector3(-groundExtent,0,0),new THREE.Vector3(groundExtent,0,0),FUSION_VISUAL_TOKENS.axisX),makeAxis(new THREE.Vector3(0,-groundExtent,0),new THREE.Vector3(0,groundExtent,0),FUSION_VISUAL_TOKENS.axisY)];
 // Fusion shows a bright dashed vertical third axis above the origin while
 // asking for a sketch plane; idle ground stays red/blue-violet only.
 const dashRanges:readonly [number,number][]=[[2.4,12.1],[13.6,15.9],[17.4,27.1],[28.6,30.9]];
 const dashPoints:Vector3[]=[];
 for(const offset of [-.09,0,.09])for(const [z0,z1] of dashRanges){
  dashPoints.push(new THREE.Vector3(offset,offset,z0),new THREE.Vector3(offset,offset,z1));
 }
 const verticalAxis=new THREE.LineSegments(
  new THREE.BufferGeometry().setFromPoints(dashPoints),
  new THREE.LineBasicMaterial({...background,color:0x0aff0a}),
 );
 verticalAxis.frustumCulled=false;verticalAxis.renderOrder=-1;verticalAxis.visible=false;
 // Saturated near-origin axis stubs: bright +X red and short blue -Y segment.
 const axisStub=(to:Vector3,color:number)=>{
  const line=makeAxis(new THREE.Vector3(0,0,0),to,color);
  line.material.opacity=1;line.visible=false;return line;
 };
 const redStub=axisStub(new THREE.Vector3(29,0,0),0xff0000);
 const blueStub=axisStub(new THREE.Vector3(0,-29,0),0x0000ff);
 const originRadius=Math.max(2,span*.004),originPoints:Vector3[]=[];
 for(let i=0;i<=axisCount;i++){const a=i/axisCount*Math.PI*2;originPoints.push(new THREE.Vector3(Math.cos(a)*originRadius,Math.sin(a)*originRadius,.006));}
 const originGeometry=new THREE.BufferGeometry().setFromPoints(originPoints);
 const originMaterial=new THREE.LineBasicMaterial({color:FUSION_VISUAL_TOKENS.originMarker,transparent:true,opacity:FUSION_VISUAL_TOKENS.originMarkerOpacity,depthWrite:false});
 const originMarker=new THREE.Line(originGeometry,originMaterial);originMarker.frustumCulled=false;originMarker.visible=false;
 axes.forEach(a=>layer.group.add(a));
 layer.group.add(redStub,blueStub,verticalAxis);
 layer.group.add(originMarker);
 const markerCanvasTexture=markerTexture(THREE);
 const markerMaterial=markerCanvasTexture?new THREE.SpriteMaterial({map:markerCanvasTexture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}):null;
 const markerSprite=markerMaterial?new THREE.Sprite(markerMaterial):null;
 if(markerSprite){markerSprite.position.set(0,0,.02);markerSprite.scale.set(4,4,1);markerSprite.renderOrder=6;markerSprite.visible=false;layer.group.add(markerSprite);}
 const planeMeshes=layer.group.children.filter(c=>c.userData?.cadPlaneId);
 const outlines=planeMeshes.filter((c):c is InstanceType<typeof THREE.LineLoop>=>c instanceof THREE.LineLoop);
 outlines.forEach(c=>{c.visible=false;});
 const planeFills:{id:string;material:MeshBasicMaterial}[]=[];
 const planeOutlines:{id:string;material:LineBasicMaterial;mesh:InstanceType<typeof THREE.LineLoop>}[]=[];
 const halfSize=Math.max(1,reference.halfSize||50);
 // Transform each centered reference square into one quadrant sheet whose
 // corner sits at the origin (Fusion's selectable origin plane layout). Picking
 // uses these same meshes, so hit testing follows the visuals exactly.
 for(const mesh of planeMeshes){
  const id=String(mesh.userData.cadPlaneId);
  const plane=reference.planes.find(item=>item.id===id);
  if(!plane)continue;
  const [su,sv]=PLANE_QUADRANT[id]??[1,1];
  const c0=plane.corners[0],c1=plane.corners[1],c3=plane.corners[3];
  const ux=(c1[0]-c0[0])/(2*halfSize),uy=(c1[1]-c0[1])/(2*halfSize),uz=(c1[2]-c0[2])/(2*halfSize);
  const vx=(c3[0]-c0[0])/(2*halfSize),vy=(c3[1]-c0[1])/(2*halfSize),vz=(c3[2]-c0[2])/(2*halfSize);
  const center=ORIGIN_PLANE_GAP+ORIGIN_PLANE_SIZE/2;
  const scale=ORIGIN_PLANE_SIZE/(2*halfSize),osu=su*center,osv=sv*center;
  const ox=ux*osu+vx*osv,oy=uy*osu+vy*osv,oz=uz*osu+vz*osv;
  const geometry=(mesh as unknown as {geometry?:InstanceType<typeof THREE.BufferGeometry>}).geometry;
  const position=geometry?.getAttribute('position') as unknown as {
   count:number;needsUpdate:boolean;getX(i:number):number;getY(i:number):number;getZ(i:number):number;
   setXYZ(i:number,x:number,y:number,z:number):unknown;
  }|undefined;
  if(!geometry||!position)continue;
  for(let i=0;i<position.count;i++)position.setXYZ(i,position.getX(i)*scale+ox,position.getY(i)*scale+oy,position.getZ(i)*scale+oz);
  position.needsUpdate=true;geometry.computeBoundingSphere();
  const material=(mesh as unknown as {material?:MeshBasicMaterial|LineBasicMaterial}).material;
  if(!material)continue;
  if(mesh instanceof THREE.LineLoop){
   const line=material as LineBasicMaterial;
   line.transparent=true;line.opacity=1;line.depthTest=false;line.depthWrite=false;
   mesh.renderOrder=3;
   planeOutlines.push({id,material:line,mesh});
  }else{
   const fill=material as MeshBasicMaterial;
   fill.transparent=true;fill.side=THREE.DoubleSide;fill.depthTest=false;fill.depthWrite=false;
   mesh.renderOrder=1;
   planeFills.push({id,material:fill});
  }
 }
 // In-plane orange labels near each sheet's outer corner (textured quads that
 // rotate with the plane instead of camera-facing sprites).
 const planeLabels:{material:MeshBasicMaterial;geometry:InstanceType<typeof THREE.BufferGeometry>;texture:InstanceType<typeof THREE.CanvasTexture>;mesh:InstanceType<typeof THREE.Mesh>}[]=[];
 for(const plane of reference.planes){
  const id=plane.id;
  const [su,sv]=PLANE_QUADRANT[id]??[1,1];
  const c0=plane.corners[0],c1=plane.corners[1],c3=plane.corners[3];
  const ux=(c1[0]-c0[0])/(2*halfSize),uy=(c1[1]-c0[1])/(2*halfSize),uz=(c1[2]-c0[2])/(2*halfSize);
  const vx=(c3[0]-c0[0])/(2*halfSize),vy=(c3[1]-c0[1])/(2*halfSize),vz=(c3[2]-c0[2])/(2*halfSize);
  const [au,av]=LABEL_AT[id]??[.6,.6];
  const lu=su*(ORIGIN_PLANE_GAP+au*ORIGIN_PLANE_SIZE),lv=sv*(ORIGIN_PLANE_GAP+av*ORIGIN_PLANE_SIZE);
  const center=[
   ux*lu+vx*lv,uy*lu+vy*lv,uz*lu+vz*lv,
  ];
  const axesForLabel=LABEL_AXES[id]??{x:[1,0,0],y:[0,1,0]};
  const texture=textTexture(THREE,LABEL_TEXT[id]??id,'400 104px Arial,Helvetica,sans-serif',PLANE_VIEW.label);
  if(!texture)continue;
  const geometry=quadGeometry(THREE,center,axesForLabel.x,axesForLabel.y,ORIGIN_PLANE_SIZE*.53,ORIGIN_PLANE_SIZE*.32);
  const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.renderOrder=4;mesh.frustumCulled=false;mesh.visible=false;
  layer.group.add(mesh);
  planeLabels.push({material,geometry,texture,mesh});
 }
 // The base layer draws X/Y/Z axis lines; the Fusion ground shows only the
 // grid axes we draw here, so hide the base set to avoid duplicates.
 layer.group.children.filter(c=>c.userData?.cadAxis).forEach(c=>{c.visible=false;});
 layer.group.add(grid);
 let lastSnapshot:Readonly<ViewportSelectionSnapshot>|null=null;
 const syncPlanePick=(snapshot:Readonly<ViewportSelectionSnapshot>|null)=>{
  const enabled=isPlaneHoverEnabled();
  const hover=enabled&&snapshot?.hoverCandidate?.kind==='base-plane'?snapshot.hoverCandidate.planeId:null;
  for(const outline of planeOutlines){
   const active=outline.id===hover;
   outline.mesh.visible=enabled;
   // Fusion reference: hovered vertical wings turn opaque gray without the orange
   // outline; the horizontal floor turns periwinkle while keeping the outline.
   outline.material.color.setHex(active?(outline.id==='XY'?PLANE_VIEW.stroke:PLANE_VIEW.hoverFill):PLANE_VIEW.stroke);
  }
  for(const fill of planeFills){
   if(!enabled){fill.material.opacity=0;continue;}
   const active=fill.id===hover;
   const hoverTone=fill.id==='XY'?PLANE_VIEW.floorHoverFill:PLANE_VIEW.hoverFill;
   fill.material.color.setHex(active?hoverTone:PLANE_VIEW.fill);
   fill.material.opacity=active?PLANE_VIEW.hoverOpacity:PLANE_VIEW.fillOpacity;
  }
  for(const label of planeLabels)label.mesh.visible=enabled;
  verticalAxis.visible=enabled;
  redStub.visible=enabled;blueStub.visible=enabled;
  axes[0].material.color.setHex(enabled?0xe07474:FUSION_VISUAL_TOKENS.axisX);
  axes[1].material.color.setHex(enabled?0x70ef70:FUSION_VISUAL_TOKENS.axisY);
  if(markerSprite)markerSprite.visible=enabled;
 };
 const applySnapshot=(snapshot:Readonly<ViewportSelectionSnapshot>)=>{
  // The shared base layer gates the fill; the outline follows the same store.
  layer.refresh(snapshot);
  syncPlanePick(snapshot);
 };
 let lastSignature='';
 const syncDisplay=()=>{
  const display=getFusionDisplay();
  grid.visible=display.gridVisible;
  const signature=display.gridMode+'|'+display.gridMajor+'|'+display.gridSubdivisions;
  if(signature!==lastSignature){lastSignature=signature;buildGrid();}
  // A command starting or ending must present/clear selectable planes
  // immediately, even before the pointer has produced a selection snapshot.
  if(lastSnapshot)applySnapshot(lastSnapshot);
  else syncPlanePick(null);
  requestFusionRedraw();
 };
 lastSignature=getFusionDisplay().gridMode+'|'+getFusionDisplay().gridMajor+'|'+getFusionDisplay().gridSubdivisions;
 syncDisplay();
 const unsubscribe=subscribeFusionDisplay(syncDisplay);
 const unsubscribeGate=subscribePlaneHover(syncDisplay);
 const refresh=(snapshot:Readonly<ViewportSelectionSnapshot>)=>{lastSnapshot=snapshot;applySnapshot(snapshot);};
 const dispose=()=>{
  unsubscribe();unsubscribeGate();cancelFusionRedraw();
  gridGeometry.dispose();gridMaterial.dispose();
  axes.forEach(a=>{a.geometry.dispose();(a.material as Material).dispose();});
  verticalAxis.geometry.dispose();(verticalAxis.material as Material).dispose();
  redStub.geometry.dispose();(redStub.material as Material).dispose();
  blueStub.geometry.dispose();(blueStub.material as Material).dispose();
  originGeometry.dispose();originMaterial.dispose();
  markerCanvasTexture?.dispose();markerMaterial?.dispose();
  planeLabels.forEach(label=>{label.geometry.dispose();label.material.dispose();label.texture.dispose();});
  layer.dispose();
 };
 return {...layer,refresh,dispose};
}
