import type { CadDrawingSheet } from '../../../contracts/document';
import { sheetFormats } from '../../../contracts/drafting';
import { fmt } from './geometry';

export function paperSize(sheet?: CadDrawingSheet) {
  if (!sheet) return {width:300, height:200, scale:1};
  const [a,b] = sheetFormats[sheet.format];
  return sheet.orientation === 'portrait' ? {width:a,height:b,scale:sheet.scale} : {width:b,height:a,scale:sheet.scale};
}
export function scaleText(x: number) { return x>=1 ? fmt(x)+':1' : '1:'+fmt(1/x); }

export function SheetFrame({sheet, index, count}: {sheet:CadDrawingSheet; index:number; count:number}) {
  const {width:w, height:h} = paperSize(sheet);
  const s = sheet.stamp;
  const field = (x:number,y:number,width:number,size:number,text:string) => {
    const estimated = text.length*size*.59;
    return <text x={x} y={y} fontSize={size} textAnchor="middle"
      textLength={estimated>width ? width : undefined} lengthAdjust="spacingAndGlyphs">{text}</text>;
  };
  return <g stroke="#191d21" fill="none" strokeWidth=".5">
    <rect x={20} y={5} width={w-25} height={h-10}/>
    <g transform={`translate(${w-190} ${h-60})`} data-stamp="">
      <path d="M0 55V0H185M65 0V55M0 25H65M65 15H185M65 40H135M135 15V55M135 20H185M135 35H185M135 40H185M150 15V35M167 15V35M150 35V40M7 0V25M17 0V55M40 0V55M55 0V55"/>
      <path strokeWidth=".21" d="M0 5H65M0 10H65M0 15H65M0 20H65M0 30H65M0 35H65M0 40H65M0 45H65M0 50H65M140 20V35M145 20V35"/>
      <g fontFamily="Arial, sans-serif" fontSize="2.6" fontStyle="italic" stroke="none" fill="#141619">
        <text x={1} y={23.5}>Изм.</text><text x={9} y={23.5}>Лист</text>
        <text x={23} y={23.5}>№ докум.</text><text x={42} y={23.5}>Подп.</text><text x={57} y={23.5}>Дата</text>
        {['Разраб.','Пров.','Т. контр.','','Н. контр.','Утв.'].map((name,i) => <text key={i} x={1} y={28.5+5*i}>{name}</text>)}
        {field(28.5,28.5,21,2.8,s.author)}{field(28.5,33.5,21,2.8,s.checked)}
        {field(125,10,113,6,s.designation)}{field(100,29,65,5,s.name)}{field(100,49,65,4,s.material)}
        <text x={139} y={18.5}>Лит.</text><text x={154} y={18.5}>Масса</text><text x={170} y={18.5}>Масштаб</text>
        {field(176,29,16,4,scaleText(sheet.scale))}
        <text x={137} y={38.5}>Лист {index+1}</text><text x={154} y={38.5}>Листов {count}</text>
        {field(160,49,46,4,s.group)}
        <text x={w>220 ? 158:153} y={58.6}>Формат {sheet.format}</text>
      </g>
    </g>
  </g>;
}
