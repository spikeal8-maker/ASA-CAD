import { useMemo } from 'react';
import { sheetSection } from '../../../application/SheetSection';
import type { SectionLayout } from '../../../contracts/sheetSection';
import type { DraftGeometry, Point } from '../../../contracts/drafting';
import type { CadRenderModel } from '../../../contracts/render';
import { DraftInk } from './DraftInk';
import { paperFor } from './sectionLinks';
import type { DraftController } from './useDraftCommands';

export function usePlacement(c:DraftController,model:CadRenderModel|undefined,layout:SectionLayout){
  const paper=paperFor(c);
  return useMemo(()=>{
    if(!model)return {};
    try{return {items:sheetSection(model,layout,paper,c.list)};}
    catch(e){return {warning:(e as Error).message};}
  },[model,layout,c.list,paper.width,paper.height,paper.scale,paper.stamp]);
}

export function SectionPlacement({c,items,move,group}:{c:DraftController;items?:DraftGeometry[];
  move(p:Point):void;group:string}){
  const {width:w,height:h,scale:s,stamp}=paperFor(c);
  const old=useMemo(()=>c.list.filter(e=>!group||e.sectionKey!==group).map(e=>
    <DraftInk key={e.id} value={e} list={c.list} u={1/s}/>),[c.list,group,s]);
  return <div className="kd-section-page">
    <svg data-projection={items?'':undefined} aria-label="Расположение сечения на листе"
      viewBox={'0 0 '+w+' '+h} onClick={e=>{
        const m=e.currentTarget.getScreenCTM();
        if(!m)return;
        const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
        if(p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h)move([+(p.x/s).toFixed(2),+((h-p.y)/s).toFixed(2)]);
      }}>
      <rect width={w} height={h} fill="white"/>
      {stamp&&<g stroke="#077cd7" strokeWidth=".45">
        <rect x={20} y={5} width={w-25} height={h-10} fill="none"/>
        <rect x={w-190} y={h-stamp} width={185} height={stamp-5} fill="#edf6ff"/>
      </g>}
      <g transform={'translate(0 '+h+') scale('+s+' '+(-s)+')'}>
        <g color="#8796a2">{old}</g>
        <g color="#0b3966">{items?.map((e,i)=><DraftInk key={i} value={e} list={c.list} u={1/s}/>)}</g>
      </g>
    </svg>
    <small>Укажите центр сечения на листе или введите координаты. Масштаб листа учитывается автоматически.</small>
  </div>;
}
