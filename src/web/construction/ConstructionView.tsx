import React,{createContext,useContext,useLayoutEffect,useMemo,useRef} from 'react';
import {Vector3,type PerspectiveCamera} from 'three';
import type {CadRenderModel} from '../../contracts/render';
import type {CadPartDocument} from '../../contracts/document';
import {construct,type Construction} from '../../contracts/construction';
import type {Geometry,V} from '../../contracts/construction/geometry';
import {observeModelCamera} from '../viewport/FaceProjection';
import {mountImages,rasterTriangles} from './ImageMesh';
import {mountSurfaces} from './SurfaceLayer';
import {shellMembers,shellTopology} from '../../contracts/construction/seam';

export type Preview={tool:string;geometry:Geometry;id?:string}|null;
export const ConstructionPreview=createContext<Preview>(null);
import {planeFramePoint} from '../../contracts/sketchWorkplane';
import {resolveSketchWorkplaneProjection} from '../viewport/SketchWorkplaneProjection';

function display(item:Construction,doc:CadPartDocument,model?:CadRenderModel|null){
  let g:Geometry;
  try{
    g=construct(item.tool,item.values,model);
    if(item.shellMate&&g.surface){
      const members=shellMembers(doc.constructions!,item);
      if(members.every(s=>item.id<=s.id))g.surface.seams=shellTopology(members).joins.map(j=>j.points);
    }
  }
  catch(e){g={paths:[],labels:[[[0,0,0],e instanceof Error?e.message:'Ошибка построения']]};}
  if(item.sketchId){
    const sketch=doc.sketches.find(s=>s.id===item.sketchId);
    const plane=sketch&&resolveSketchWorkplaneProjection(sketch.support,doc,model);
    if(plane?.modelContextReady){
      const onPlane=([x,y]:V)=>planeFramePoint(plane,[x,y]);
      const map=(v:V[])=>v.map(onPlane);
      const image=g.image?{...g.image,corners:map(g.image.corners)}:undefined;
      g={paths:g.paths.map(map),tips:g.tips?.map(map),labels:g.labels?.map(([p,s])=>[onPlane(p),s]),image};
    }else g={paths:[]};
  }
  if(g.image?.decal&&model){
    try{rasterTriangles(g.image,model);}
    catch{
      g={paths:g.paths,labels:[[g.image.corners[0],'Декаль «'+item.name+'» · укажите грань заново']]};
    }
  }
  return {...g,tool:item.tool,id:item.id,name:item.name};
}
const dashed=new Set(['axis','cross','edge','direct','cone','face','centerline','autoaxis']);
export function ConstructionView({part,revision,model,imagesOnly}:{part:CadPartDocument;revision:unknown;model?:CadRenderModel|null;imagesOnly?:boolean}){
  const preview=useContext(ConstructionPreview);
  const root=useRef<SVGSVGElement>(null);
  const base=useMemo(()=>(part.constructions??[]).filter(o=>!o.hidden&&(!imagesOnly||o.tool==='canvas')).map(o=>display(o,part,model)),
    [part,part.constructions,revision,model,imagesOnly]);
  const items=useMemo(()=>{
    const saved=base.filter(o=>o.id!==preview?.id);
    if(preview)saved.push({...preview.geometry,tool:preview.tool,id:'preview' as Construction['id'],name:'Предпросмотр'});
    return saved;
  },[base,preview]);
  useLayoutEffect(()=>{
    const svg=root.current,host=svg?.parentElement;
    if(!svg||!host||!items.length)return;
    const images=items.flatMap(g=>g.image?[g.image]:[]);
    const unmount=images.length?mountImages(host,images,model):undefined;
    const surfaces=items.filter(g=>g.surface);
    const removeSurfaces=surfaces.length?mountSurfaces(host,surfaces):undefined;
    const groups=Array.from(svg.querySelectorAll<SVGGElement>('[data-construction]')).map(group=>({
      tips:Array.from(group.querySelectorAll('path[data-tip]')),lines:group.querySelector('path')!, faces:group.querySelector('path+path')!,
      points:Array.from(group.querySelectorAll('circle')),labels:Array.from(group.querySelectorAll<SVGGElement>('g')),
    }));
    let frame=0,camera:PerspectiveCamera;
    const draw=()=>{
      frame=0;
      if(!camera)return;
      const w=svg.clientWidth/2,h=svg.clientHeight/2,q=new Vector3();
      const project=(p:V)=>{
        q.set(...p).project(camera);
        return q.z>1||q.z< -1?null:[w*(q.x+1),h*(1-q.y)];
      };
      const path=(line:V[])=>{
        let fresh=true,d='';
        for(const p of line){
          const pt=project(p);
          if(!pt){fresh=true;continue;}
          d+=(fresh?'M':'L')+pt[0].toFixed(2)+' '+pt[1].toFixed(2);fresh=false;
        }
        return d;
      };
      function move(node:SVGElement,p:V){
        const point=project(p);
        node.style.display=point?'':'none';
        if(point)node.setAttribute('transform','translate('+point.join(' ')+')');
      }
      items.forEach((g,i)=>{
        const targets=groups[i];
        targets.lines.setAttribute('d',g.surface||g.image&&g.id!=='preview'?'':g.paths.map(path).join(''));
        targets.faces.setAttribute('d',g.faces?.map(path).join('')??'');
        g.tips?.forEach((line,j)=>targets.tips[j].setAttribute('d',path(line)));
        g.points?.forEach((p,j)=>move(targets.points[j],p));
        g.labels?.forEach(([p],j)=>move(targets.labels[j],p));
      });
    };
    const refresh=()=>{if(!frame)frame=requestAnimationFrame(draw);};
    const stop=observeModelCamera(host,c=>{camera=c;refresh();});
    const sizes=new ResizeObserver(refresh);sizes.observe(host);
    return ()=>{removeSurfaces?.();unmount?.();stop();sizes.disconnect();cancelAnimationFrame(frame);};
  },[items]);
  if(!items.length)return null;
  return <svg ref={root} className="construction-view" aria-label="Вспомогательная геометрия">
    {items.map(g=><g key={g.id} data-construction={g.tool} data-id={g.id} data-surface-area={g.surface?.area}
      data-seam={g.surface?.seams?.length?'joined':undefined}
      color={g.id==='preview'?'#d66c11':g.labels?'#225371':'#1574a9'}>
      <title>{g.name}</title>
      <path fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray={dashed.has(g.tool)?'12 4 2 4':undefined}
        markerStart={!g.tips&&g.labels&&g.paths.length>0&&g.tool!=='radius'&&g.tool!=='frame'?'url(#cad-ref-tip)':undefined}
        markerEnd={!g.tips&&/linear|angular|diameter|radius|arcLength|chainDim/i.test(g.tool)?'url(#cad-ref-tip)':undefined}/>
      <path fill="currentColor" opacity=".14"/>
      {g.tips?.map((_,i)=><path key={'tip'+i} data-tip="" stroke="currentColor" fill="none" strokeWidth="1.25"
        markerStart={g.surface?undefined:'url(#cad-ref-tip)'} markerEnd={g.tool==='breakDim'?undefined:'url(#cad-ref-tip)'}/>)}
      {g.points?.map((_,i)=><circle key={i} r="3.5" fill="currentColor" stroke="white"/>)}
      {g.labels?.map(([,s],i)=><g key={i}>
        {g.tool==='table'?<Grid rows={s.split('\n').map(l=>l.split('|'))}/>:
        <text y="-5" textAnchor="middle" fill="currentColor" stroke="white" paintOrder="stroke" strokeWidth="3"
          textDecoration={g.tool==='datum'?'underline':undefined}>
          {g.tool==='position'?'( '+s+' )':g.tool==='tolerance'?'│ '+s+' │':s}
        </text>}
      </g>)}
    </g>)}
    <defs><marker id="cad-ref-tip" viewBox="0 0 8 6" markerWidth="6" markerHeight="5" refX="8" refY="3" orient="auto-start-reverse"><path fill="#225371" d="M0 0L8 3L0 6Z"/></marker></defs>
  </svg>;
}

function Grid({rows}:{rows:string[][]}){
  const widths=Array.from({length:Math.max(...rows.map(r=>r.length))},(_,j)=>
    Math.max(34,...rows.map(r=>10+(r[j]?.length??0)*9)));
  return rows.map((row,i)=>widths.map((w,j)=>{
    const x=widths.slice(0,j).reduce((a,b)=>a+b,0);
    return <React.Fragment key={i+'-'+j}><rect width={w} height="21" x={x} y={i*21} stroke="currentColor" fill="white"/>
      <text x={x+w/2} y={i*21+15} textAnchor="middle" fill="currentColor">{row[j]}</text></React.Fragment>;
  }));
}
