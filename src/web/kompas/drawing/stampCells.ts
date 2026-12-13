import type { CadDrawingSheet } from '../../../contracts/document';
import type { Lettering, TitleBlock } from '../../../contracts/drawingText';
import { fmt } from './geometry';

export function scaleText(x: number) { return x>=1 ? fmt(x)+':1' : '1:'+fmt(1/x); }
const legacy=['name','designation','author','checked','material','group'] as const;
export type Cell = { key:string; label:string; x:number; y:number; w:number; h:number; value:string; size:number; fixed:boolean; format:Lettering };
export function updateCell(stamp:TitleBlock,key:string,text:string) {
  if(legacy.some(k=>k===key)) return {...stamp,[key]:text};
  return {...stamp,fields:{...stamp.fields,[key]:text}};
}
export function stampCells(sheet:CadDrawingSheet,index:number,count:number) {
  const s=sheet.stamp, short=s.form==='2a', cells:Cell[]=[];
  const place=(key:string,label:string,x:number,y:number,w:number,h:number,size=2.5,fallback='',fixed=false)=>{
    const main=legacy.find(k=>k===key);
    const value=main?s[main]:fixed?fallback:s.fields?.[key]??fallback;
    cells.push({key,label,x,y,w,h,size,value,fixed,format:s.lettering?.[key]??{}});
  };
  const top=short?10:20;
  const columns=[0,7,17,40,55,65];
  ['Изм.','Лист','№ докум.','Подп.','Дата'].forEach((label,i)=>{
    const x=columns[i], w=columns[i+1]-x;
    place('header'+i,label,x,top,w,5,1.8,label,true);
    for(let j=0;j<top/5;j++) place('rev'+j+i,'Изменение '+(j+1)+' · '+label,x,top-5-j*5,w,5,1.8);
  });
  if(short) {
    place('designation','Обозначение',65,0,110,15,5);
    place('pageLabel','Лист',175,0,10,5,2.5,'Лист',true);
    place('page','Лист',175,5,10,10,3.5,String(index+1),true);
    return cells;
  }
  ['Разраб.','Пров.','Т. контр.','','Н. контр.','Утв.'].forEach((role,i)=>{
    const y=25+i*5;
    place('role'+i,'Должность '+(i+1),0,y,17,5,2.5,role);
    const who=['Разработал','Проверил','Технический контроль','Согласовал','Нормоконтроль','Утвердил'][i];
    place(['author','checked','technical','approved','norm','chief'][i],who,17,y,23,5);
    place('sign'+i,who+' · подпись',40,y,15,5);
    place('date'+i,who+' · дата',55,y,10,5,1.8);
  });
  place('designation','Обозначение',65,0,120,15,5);
  place('name','Наименование',65,15,70,25,5);
  place('material','Материал',65,40,70,15,3.5);
  place('group','Организация / класс',135,40,50,15,3.5);
  const xs=[135,150,167,185];
  ['Лит.','Масса','Масштаб'].forEach((v,i)=>place('head'+i,v,xs[i],15,xs[i+1]-xs[i],5,2.5,v,true));
  for(let i=0;i<3;i++) place('letter'+i,'Литера '+(i+1),135+5*i,20,5,15,3.5);
  place('mass','Масса',150,20,17,15,3.5);
  place('scale','Масштаб',167,20,18,15,3.5,scaleText(sheet.scale),true);
  place('page','Лист',135,35,20,5,2.5,count===1?'Лист':'Лист '+(index+1),true);
  place('pages','Листов',155,35,30,5,2.5,'Листов '+count,true);
  return cells;
}

export function additionalCells(sheet:CadDrawingSheet):Cell[] {
  const full=sheet.orientation==='portrait'&&sheet.format==='A4'||sheet.format!=='A4';
  const labels=['Инв. № подл.','Подп. и дата','Взам. инв. №','Инв. № дубл.','Подп. и дата','Справ. №','Перв. примен.'];
  const widths=full?[25,35,25,25,35,60,60]:[25,35,25,25,35];
  let x=0;
  return widths.map((w,i)=>{
    const start=x, key='inventory'+i;x+=w;
    return {key,label:labels[i],x:start,y:5,w,h:7,value:sheet.stamp.fields?.[key]??'',size:2.5,fixed:false,
      format:sheet.stamp.lettering?.[key]??{}};
  });
}
