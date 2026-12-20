import { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { validateCadDocument, type CadDrawingDocument } from '../../contracts/document';
import { visibleEntities } from '../../contracts/draftLayers';
import { DraftInk } from '../kompas/drawing/DraftInk';
import { paperSize, SheetFrame } from '../kompas/drawing/SheetFrame';
import type { PreviewOptions } from './entry';

function Drawing({doc,options}:{doc:CadDrawingDocument;options:PreviewOptions}) {
  const [index,select]=useState(0);
  const [zoom,scaleBy]=useState(1);
  const sheet=doc.sheets[index];
  const {width,height,scale}=paperSize(sheet);
  const list=visibleEntities(sheet.entities,sheet.layers??[]);
  useLayoutEffect(()=>{options.ready();},[options]);
  return <div style={{display:'flex',height:'100%',flexDirection:'column',alignItems:'center',gap:6}}>
    <div style={{minHeight:0,flex:1,width:'100%',overflow:'auto'}} onDoubleClick={()=>scaleBy(1)}>
      <svg aria-label={'Лист '+(index+1)} width={zoom*100+'%'} height={zoom*100+'%'}
        viewBox={'-3 -3 '+(width+6)+' '+(height+6)} color="#192735">
        <rect width={width} height={height} fill="white" stroke="#c9d8e4" strokeWidth=".4"/>
        <defs><pattern id="draft-hatch" patternUnits="userSpaceOnUse" width={3/scale} height={3/scale} patternTransform="rotate(45)">
          <path d={'M0 0V'+3/scale} stroke="#20252b" strokeWidth={.4/scale}/>
        </pattern></defs>
        <SheetFrame sheet={sheet} index={index} count={doc.sheets.length}/>
        <g transform={'translate(0 '+height+') scale('+scale+' '+(-scale)+')'}>
          {list.filter(e=>e.style!=='auxiliary').map(e=><DraftInk key={e.id} value={e} list={list} u={1/scale}/>)}
        </g>
      </svg>
    </div>
    {!options.passive && <div style={{display:'flex',gap:8,alignItems:'center',paddingBottom:6}}>
      {doc.sheets.length>1 && <select aria-label="Лист чертежа" value={index} onChange={e=>{select(Number(e.target.value));scaleBy(1);}}>
        {doc.sheets.map((s,i)=><option key={s.id} value={i}>{s.name}</option>)}
      </select>}
      <button type="button" aria-label="Уменьшить лист" disabled={zoom<=1} onClick={()=>scaleBy(zoom/2)}>−</button>
      <span>{zoom*100}%</span>
      <button type="button" aria-label="Увеличить лист" disabled={zoom>=8} onClick={()=>scaleBy(zoom*2)}>+</button>
    </div>}
  </div>;
}
export function paper(element:HTMLElement, document:unknown, options:PreviewOptions) {
  validateCadDocument(document);
  if (document.kind!=='drawing'||!document.sheets.length) throw Error('No drawing');
  const root=createRoot(element);
  root.render(<Drawing doc={document} options={options}/>);
  return {dispose(){queueMicrotask(()=>root.unmount());}};
}
