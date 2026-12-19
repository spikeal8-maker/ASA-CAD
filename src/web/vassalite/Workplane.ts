import type { ViewportReferenceLayer } from '../viewport/ViewportReferenceLayer';
import type { Frame } from '../../contracts/spatial';

export interface Mat { width:number; depth:number; interval:number }
export const defaultMat:Mat={width:200,depth:200,interval:1};

/** The scale, ticks and three line weights share one mipmapped texture. */
export function workplane(T:typeof import('three')):ViewportReferenceLayer {
  const group=new T.Group();
  group.name='asa-workplane';
  const sheet=document.createElement('canvas');
  sheet.width=sheet.height=2048;
  const pen=sheet.getContext('2d')!;
  const map=new T.CanvasTexture(sheet);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const pad=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map,side:T.DoubleSide,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:1
  }));
  pad.renderOrder=-2;
  group.add(pad);
  let previous='';
  group.userData.configure=(mat:Mat,plane:Frame,active:boolean)=>{
    const [u,v,w]=plane.axes.map(a=>new T.Vector3(...a));
    group.position.set(...plane.origin);
    group.setRotationFromMatrix(new T.Matrix4().makeBasis(u,v,w));
    pad.position.z=active?.045:-.035;
    const compact=window.matchMedia("(max-width: 800px)").matches;
    const key=JSON.stringify([mat,active,compact]);
    if(key===previous)return;
    previous=key;
    const {width:a,depth:b,interval}=mat;
    const font=a/(compact?16:26);
    const margin=font*1.34;
    const width=a+2*margin,depth=b+2*margin;
    pad.scale.set(width,depth,1);
    pen.resetTransform();pen.clearRect(0,0,2048,2048);
    pen.scale(2048/width,2048/depth);
    pen.translate(margin,margin);
    const ink=active?'#b85b0e':'#147fa8';
    pen.fillStyle=active?'#ffedc999':'#caedf8';
    pen.fillRect(0,0,a,b);
    for(let n=0;n<3;n++){
      const step=interval*[1,5,10][n];
      const thickness=Math.min(interval*.4,Math.max(a,b)*[.00052,.0011,.00186][n]);
      pen.fillStyle=(active?['#e3bf815c','#d08c417d','#bf6d1fa8']:['#96d6e9','#77c5de','#42a4cc'])[n];
      for(let x=0;x<=a+.0001;x+=step)pen.fillRect(x-thickness/2,0,thickness,b);
      for(let y=0;y<=b+.0001;y+=step)pen.fillRect(0,b-y-thickness/2,a,thickness);
    }
    pen.strokeStyle=pen.fillStyle=ink;
    const k=Math.min(a,b)/200;
    pen.lineWidth=.58*k;pen.strokeRect(0,0,a,b);
    pen.lineWidth=.18*k;pen.strokeRect(-k,-k,a+2*k,b+2*k);
    for(let i=0;i<=Math.max(a,b);i++){
      const tick=(i%10===0?2:i%5===0?1.35:.6)*k;
      if(i<=a)pen.fillRect(i,-k-tick,.19*k,tick);
      if(i<=b)pen.fillRect(-k-tick,b-i,tick,.19*k);
    }
    pen.font='600 '+font+'px Segoe UI, Arial';
    pen.fillText('Рабочая плоскость',0,b+font*1.02,a*.64);
    pen.textAlign='right';
    pen.fillText(a+' × '+b+' мм',a,b+font*1.02,a*.35);
    pen.textAlign='left';
    map.needsUpdate=true;
  };
  return {group,hits:()=>[],refresh:()=>{},dispose(){map.dispose();pad.geometry.dispose();pad.material.dispose();}};
}
