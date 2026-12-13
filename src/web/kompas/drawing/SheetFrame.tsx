import type { CadDrawingSheet } from '../../../contracts/document';
import { sheetFormats } from '../../../contracts/drafting';
import { InkText } from './Lettering';
import { additionalCells, stampCells, type Cell } from './stampCells';
export { scaleText } from './stampCells';

export function paperSize(sheet?: CadDrawingSheet) {
  const [a,b]=sheet?sheetFormats[sheet.format]:[200,300];
  return {width:sheet?.orientation==='portrait'?a:b,height:sheet?.orientation==='portrait'?b:a,scale:sheet?.scale??1};
}

export function CellInk({cell:c}:{cell:Cell}) {
  const align=c.format.align, h=Math.min(c.format.height??c.size,c.h-1);
  const x=align==='start'?c.x+.6:align==='end'?c.x+c.w-.6:c.x+c.w/2;
  const lines=c.value.split('\n'), step=Math.min(1.5*h,(c.h-.5)/lines.length);
  return <g stroke="none" color="#15181d">
    {lines.map((line,i)=><InkText key={i} value={line} x={x} y={c.y+c.h/2+step*(i-(lines.length-1)/2)}
      h={lines.length===1?h:Math.min(h,step*.78)} max={c.w-1} centered format={c.format}/>)}
  </g>;
}
export function SheetFrame({sheet,index,count}: {sheet:CadDrawingSheet;index:number;count:number}) {
  const {width:w, height:h} = paperSize(sheet), short=sheet.stamp.form==='2a';
  return <g data-frame="" stroke="#191d21" fill="none" strokeWidth=".55">
    <rect x={20} y={5} width={w-25} height={h-10}/>
    <g transform={'translate(8 '+(h-5)+') rotate(-90)'}>
      {additionalCells(sheet).map(c=><g key={c.key} data-cell={c.key}>
        <rect x={c.x} width={c.w} y={0} height={12}/>
        <path strokeWidth=".2" d={'M'+c.x+' 5h'+c.w}/>
        <InkText h={2.5} value={c.label} centered x={c.x+c.w/2} y={2.5} max={c.w-1}/>
        <CellInk cell={c}/>
        <rect data-pick="" x={c.x} width={c.w} height={12} fill="transparent" stroke="none"><title>{c.label}</title></rect>
      </g>)}
    </g>
    <g data-duplicate="designation" transform="translate(90 19) rotate(180)">
      <rect x={0} y={0} width={70} height={14}/><InkText value={sheet.stamp.designation} x={35} y={7} h={5} max={68} centered/>
      <rect data-pick="" width={70} height={14} fill="transparent" stroke="none"/>
    </g>
    <g transform={'translate('+(w-190)+' '+(h-(short?20:60))+')'} data-stamp="">
      <path d={short?'M0 15V0H185M65 0V15M175 0V15M0 10H65M175 5H185':
        'M0 55V0H185M65 0V55M0 25H65M65 15H185M65 40H185M135 15V55M135 20H185M135 35H185M150 15V35M167 15V35M155 35V40M0 20H65'}/>
      <path strokeWidth=".22" d={short?'M0 5H65':'M0 5H65M0 10H65M0 15H65M0 30H65M0 35H65M0 40H65M0 45H65M0 50H65M140 20V35M145 20V35'}/>
      <path d={'M7 0V'+(short?15:25)+'M17 0V'+(short?15:55)+'M40 0V'+(short?15:55)+'M55 0V'+(short?15:55)}/>
      {stampCells(sheet,index,count).map(c=><g key={c.key} data-cell={c.fixed?undefined:c.key}>
        <CellInk cell={c}/>
        {!c.fixed && <rect data-pick="" x={c.x} y={c.y} width={c.w} height={c.h} stroke="none" fill="transparent">
          <title>{c.label} · Дважды щёлкните для ввода</title>
        </rect>}
      </g>)}
    </g>
    <InkText value={'Формат '+sheet.format} x={w-15} y={h-1.6} h={2.5}/>
  </g>;
}
