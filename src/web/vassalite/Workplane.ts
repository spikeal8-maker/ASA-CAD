import type { ViewportReferenceLayer } from '../viewport/ViewportReferenceLayer';
import type { Frame } from '../../contracts/spatial';

export interface Mat {
  width:number; depth:number; interval:number; background:string; shadows:boolean;
  snap:number; speed:number; economy:boolean; units:'mm'|'cm'|'in'; visible:boolean;
}
export const defaultMat:Mat={width:200,depth:200,interval:1,background:'#fafafa',
  snap:1,speed:1,shadows:true,economy:false,units:'mm',visible:true};
export const unitNames={mm:'Миллиметры',cm:'Сантиметры',in:'Дюймы'};
export const unitSize={mm:1,cm:10,in:25.4};

/** Draw the whole mat as one mipmapped surface so fine lines fade out at a distance. */
export function workplane(T:typeof import('three')):ViewportReferenceLayer {
  const group=new T.Group();
  group.name='asa-workplane';
  const sheet=document.createElement('canvas');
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
    // Draw the default sheet in the opaque pass before the parts, without writing
    // depth. Imported and drawing-derived bodies can straddle the global XY plane.
    if(pad.material.transparent!==active){
      pad.material.transparent=active;
      pad.material.needsUpdate=true;
    }
    // Preserve the material under a selected support, including on mobile
    // where the active workplane spans the entire visible part.
    pad.material.opacity=active?.42:1;
    pad.position.z=active?.045:-.035;
    const compact=window.matchMedia('(max-width: 800px)').matches;
    const key=JSON.stringify([mat.width,mat.depth,mat.interval,mat.economy,mat.units,active,compact]);
    if(key===previous)return;
    previous=key;
    const {width:a,depth:b,interval}=mat;
    const size=Math.min(a,b),edge=size*.0125;
    const width=a+2*edge,depth=b+2*edge;
    pad.scale.set(width,depth,1);
    const res=mat.economy?1024:2048;
    if(sheet.width!==res){map.dispose();sheet.width=sheet.height=res;}
    pen.resetTransform();pen.clearRect(0,0,res,res);
    pen.scale(res/width,res/depth);
    pen.fillStyle=active?'#ffd797aa':'#c9e9f5';
    pen.fillRect(0,0,width,depth);
    pen.fillStyle=active?'#fffbf5ad':'#f1f8fa';
    pen.fillRect(edge,edge,a,b);
    const s=Math.min(interval,size/200);
    const colors=active?['#dfb681','#dca562','#c77e38','#b7651f']:['#c7e1e9','#b1d5e1','#a6cfdd','#82bbd1'];
    // Each tier starts at the centre, on the same lattice as point placement.
    pen.save();
    pen.translate(width/2,depth/2);
    for(let i=0;i<4;i++){
      const step=interval*[1,5,10,100][i];
      const thick=s*(compact?[.12,.2,.34,.55]:[.088,.097,.137,.245])[i];
      pen.fillStyle=colors[i];
      const limit=[a,b];
      for(let k=0;k<2;k++){
        const end=Math.floor(limit[k]/(2*step));
        const span=limit[1-k]+2*edge;
        for(let j=-end;j<=end;j++){
          if(i<3&&j%[5,2,10][i]===0)continue;
          const n=j*step-thick/2;
          if(k===0)pen.fillRect(n,-span/2,thick,span);
          else pen.fillRect(-span/2,n,span,thick);
        }
      }
    }
    pen.restore();
    pen.strokeStyle=colors[3];
    pen.lineWidth=size*.0017;
    pen.strokeRect(0,0,width,depth);
    const baseline=depth-edge*2;
    pen.fillStyle=active?'#bd6a21a9':'#83c6dfb5';
    pen.font='bold '+Math.min(b*.13,a*(compact?.075:.061))+'px Arial';
    pen.fillText('Рабоч. плоск-ть',edge*2,baseline,a*.55);
    pen.font='bold '+Math.min(b*.09,a*(compact?.048:.026))+'px Arial';
    pen.textAlign='right';
    pen.fillText(unitNames[mat.units],width-edge*2,baseline,a*.36);
    pen.textAlign='left';
    map.needsUpdate=true;
  };
  return {group,hits:()=>[],refresh:()=>{},dispose(){map.dispose();pad.geometry.dispose();pad.material.dispose();}};
}
