import {add,num,pt,sample,type V,type Values,type Geometry,type Tools} from './geometry';
import {strip} from './sheets';
const dimensions=[num('Наружный диаметр, мм',8),num('Шаг, мм',1.25),num('Глубина профиля, мм',.65)];
function helical(f:Values,bolt:boolean):Geometry{
  const p=f.v(0),d=f.pos(1),pitch=f.pos(2),h=f.pos(3),length=f.pos(4),r=d/2;
  const n=24;
  if(h>=r||h>=pitch||length/pitch>24)throw Error('До 24 витков. Глубина меньше шага и радиуса.');
  const at=(i:number,z:number,radius:number)=>{
    const a=2*Math.PI*i/n;
    return add(p,[radius*Math.cos(a),radius*Math.sin(a),z]);
  };
  // Sample the helical thread on rings at the two end planes and at
  // intermediate heights. The profile includes a small flat crest and root.
  const nt=Math.max(2,Math.ceil(length/pitch*6));
  const rows=sample(nt,t=>sample(n,i=>{
    const distance=Math.abs((t*length/pitch+1-i)%1-.5);
    return at(i*n,t*length,r-h*Math.min(1,Math.max(0,(distance-.055)/.39)));
  }));
  let top=length;
  if(bolt){
    const across=f.pos(5);
    if(across<=d)throw Error('Головка должна быть шире резьбы');
    const hex=(z:number)=>sample(n,i=>at(i*n,z,across/2/Math.cos((i*6%1-.5)*Math.PI/3)));
    top+=f.pos(6);
    rows.push(hex(length),hex(top));
  }
  const g=strip(rows.slice(0,Math.min(rows.length,40)));
  // Chunk long threads on a shared ring to respect the per-strip face budget.
  for(let i=39;i<rows.length-1;i+=39){
    const next=strip(rows.slice(i,i+40));
    g.faces!.push(...next.faces!);g.paths.push(...next.paths);
  }
  for(const [i,z] of [[0,0],[rows.length-1,top]]){
    const row=rows[i];
    for(let j=0;j<n;j++){
      const cap=[add(p,[0,0,z]),row[j],row[j+1]];
      g.faces!.push(i?cap:cap.reverse());
    }
  }
  return g;
}
const thread=[pt('Центр торца'),...dimensions,num('Длина резьбы, мм',8)];
export const hardware:Tools={
  screwThread:{title:'Наружная резьба',native:'FusionThreadCommand',fields:thread,build:f=>helical(f,false)},
  bolt:{title:'Вставить крепёж',native:'FusionFastenersCommand',fields:[...thread,num('Размер под ключ, мм',13),
    num('Высота головки, мм',5.3)],build:f=>helical(f,true)},
  emboss:{title:'Тиснение на цилиндре',native:'EmbossCmd',fields:[pt('Основание оси цилиндра'),num('Радиус, мм',15),
    num('Угол начала, °',0),num('Длина по дуге, мм',14),num('Высота полосы, мм',6),num('Рельеф, мм',1)],build:f=>{
    const p=f.v(0),r=f.pos(1),start=f.rad(2),span=f.pos(3)/r,h=f.pos(4),d=f.pos(5);
    if(span>=2*Math.PI)throw Error('Длина должна быть меньше окружности');
    const rows=sample(32,t=>{
      const a=start+t*span;
      const at=(b:number,z:number)=>add(p,[b*Math.cos(a),b*Math.sin(a),z]);
      return [at(r,0),at(r+d,0),at(r+d,h),at(r,h),at(r,0)];
    });
    const g=strip(rows);
    g.faces!.push(rows[0].slice(0,4).reverse(),rows.at(-1)!.slice(0,4));
    return g;
  }},
};
const rules:Record<string,[string,string,ReturnType<typeof num>[]]>={
  threadRule:['Библиотека резьбы','FusionManageThreadsLibraryCommand',dimensions],
  bendRule:['Библиотека правил листового металла','FusionSheetMetalRulesLibraryCommand',[
    num('Толщина, мм',1),num('Внутренний радиус, мм',2),num('K-фактор',.44)]],
  plasticRule:['Правила для пластика','FusionManagePlasticRuleCommand',[
    num('Толщина стенки, мм',2),num('Толщина ребра, мм',1.2),num('Толщина защёлки, мм',1.5)]],
};
export const ruleTools:Tools={};
for(const [id,[title,native,fields]] of Object.entries(rules)){
  ruleTools[id]={title,native,fields:[...fields],build:f=>{
    const a=f.pos(0),b=f.pos(1),c=f.n(2);
    if(id==='bendRule'&&(c<0||c>1))throw Error('K-фактор от 0 до 1');
    if(id==='threadRule'&&(c<=0||c>=Math.min(a/2,b)))throw Error('Глубина должна быть меньше радиуса и шага');
    if(id==='plasticRule'&&c<=0)throw Error('Толщина должна быть положительной');
    return {paths:[]};
  }};
}
export const ruleSlots:Record<string,Record<string,number[]>>={
  threadRule:{screwThread:[1,2,3],bolt:[1,2,3]},
  bendRule:{fold:[2,3,7],flange:[2,3,7],hem:[2,3,7],joinBend:[2,3,7],sheetCorner:[3],sheet:[3],sheetLoft:[4],flatSheet:[2,3,7],unbend:[2,3,7]},
  plasticRule:{wall:[2],rib:[-1,1],snapFit:[-1,-1,2]},
};
