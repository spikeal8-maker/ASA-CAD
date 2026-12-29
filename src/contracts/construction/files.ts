import {add,num,pt,scale,type Tools,type V,type Values} from './geometry';
export const formats:Record<string,string>={svg:'.svg',dxf:'.dxf',layout:'.dxf,.svg,.obj',surfaceFile:'.obj'};

function lines(f:Values){
  const paths=JSON.parse(f.raw[0]) as V[][];
  const p=f.v(1),k=f.pos(2);
  if(!Array.isArray(paths)||!paths.length||paths.length>300)throw Error('Выберите файл с геометрией');
  return paths.map(line=>{
    if(!Array.isArray(line)||line.length<2||line.some(v=>!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite)))
      throw Error('Некорректные точки импорта');
    return line.map(v=>add(p,scale(v,k)));
  });
}

export const fileTools:Tools={};
for(const [id,title,native] of [
  ['svg','Вставить SVG','SketchImportSVG'],['dxf','Вставить DXF','ImportDxfFileCommand'],
  ['layout','Добавить компоновочную геометрию из файла'],['surfaceFile','Импортированная поверхность'],
]){
  fileTools[id]={title,native,fields:[['Файл','text',''],pt('Смещение XYZ, мм'),num('Масштаб',1)],build:f=>{
    const paths=lines(f);
    if(id!=='surfaceFile')return {paths};
    if(paths.some(p=>p.length<3))throw Error('Нет граней поверхности');
    return {faces:paths,paths:paths.map(p=>[...p,p[0]])};
  }};
}
