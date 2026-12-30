import type {DraftEntity as Entity,DraftGeometry,Point} from '../../../contracts/drafting';
import {angle,distance,polar} from '../../../contracts/drafting';
import {letteringHeights} from '../../../contracts/drawingText';
import type {Tags} from './DxfDimensions';

export type Record2d={name:string;fields:[number,string][]};
export const field=(r:Record2d,n:number)=>r.fields.find(pair=>pair[0]===n)?.[1];
const dimensions=['linear','radius','diameter','angular'];
const app='ASACAD';
// XDATA supplements ordinary interoperable geometry with ASA-CAD arrow
// anchors, the association IDs of radial dimensions and text formatting.
export function markers(g:Entity,extra:boolean):Tags{
  const {id,style,type,sides,lettering,measure,centerMark,hatch,solid,source,links,direction}=g;
  const points=dimensions.includes(type)||['polygon','leader','circle','arc','ellipse'].includes(type)?g.points:undefined;
  const raw=JSON.stringify(extra?{decoration:true}:
    {id,style,type,sides,points,lettering,measure,centerMark,hatch,solid,source,links,direction,...['leader','text'].includes(g.type)?{text:g.text}:{}});
  return [1001,app,...Array.from({length:Math.ceil(raw.length/50)},(_,i)=>[1000,'!'+raw.slice(i*50,i*50+50)
    .split('').map(v=>v.charCodeAt(0).toString(16).padStart(4,'0')).join('')]).flat()];
}
export function extension(r:Record2d){
  const first=r.fields.findIndex(([k,v])=>k===1001&&v===app);
  if(first<0)return;
  let raw='';
  for(let i=first+1;i<r.fields.length&&r.fields[i][0]===1000;i++){
    const s=r.fields[i][1];
    if(!/^!(?:[0-9a-f]{4}){1,50}$/i.test(s)||raw.length>5000)return;
    for(let j=1;j<s.length;j+=4)raw+=String.fromCharCode(parseInt(s.slice(j,j+4),16));
  }
  try{
    const data=JSON.parse(raw);
    if(data?.decoration===true)return 'decoration';
    if(typeof data?.id==='string')return data as Entity;
  }catch{/* An unrelated or corrupt XDATA record has no authority over native entities. */}
}
export function extendedGeometry(r:Record2d,meta:Entity|undefined,unit:number):DraftGeometry|undefined{
  const n=(k:number)=>Number(field(r,k));
  const xy=(i=0):Point=>[n(10+i)*unit,n(20+i)*unit];
  const a=xy(),style='main';
  if(r.name==='DIMENSION'){
    if(meta&&dimensions.includes(meta.type))return {type:meta.type,style,points:meta.points,measure:meta.measure,
      links:meta.links,direction:meta.direction,source:meta.source};
    const kind=n(70)&7;
    if(kind===0||kind===1)return {type:'linear',style,points:[xy(3),xy(4),a],direction:kind===1?'aligned':
      Math.abs(Math.sin((n(50)||0)*Math.PI/180))>.99999?'vertical':'horizontal'};
    if(kind===5)return {type:'angular',style,points:[xy(5),xy(3),xy(4),a]};
  }
  if(r.name==='TEXT'||r.name==='MTEXT'){
    const value=r.fields.filter(([k])=>k===1||k===3).map(([,s])=>s).join('');
    const multi=r.name==='MTEXT';
    const content=multi?value.replace(/\\U\+([\da-f]{4})/gi,(_,code)=>String.fromCharCode(parseInt(code,16)))
      .replace(/\\[aAcCfFHhQqTtWw][^;{}\\]{0,255};/g,'').replace(/\\P|\\~/g,' ').replace(/[{}]/g,''):value;
    const text=meta?.text?.replace(/[\u0000-\u001f]/g,' ').trim()===content?meta.text:content;
    if(!text.trim())return;
    if(meta?.type==='leader')return {type:'leader',style,text,points:[meta.points[0],a]};
    const rotation=multi&&field(r,11)!==undefined?Math.atan2(n(21),n(11))*180/Math.PI:n(50)||0;
    const h=letteringHeights.reduce((a,b)=>Math.abs(a-n(40)*unit)<Math.abs(b-n(40)*unit)?a:b);
    return {type:'text',style,text,points:[a],lettering:{rotation,height:h,upright:!n(51),
      align:multi?['start','middle','end'][(n(71)-1)%3] as 'start'|'middle'|'end':
        n(72)===1?'middle':n(72)===2?'end':'start'}};
  }
  if(r.name==='ELLIPSE'){
    const major=xy(1),r1=Math.hypot(...major),r2=r1*n(40);
    if(Math.min(...major.map(Math.abs))>1e-6||Math.abs((n(42)-n(41))-2*Math.PI)>1e-5)return;
    const [x,y]=Math.abs(major[0])>Math.abs(major[1])?[r1,r2]:[r2,r1];
    return {type:'ellipse',style,points:[a,[a[0]+x,a[1]+y]]};
  }
}

export function restore(g:DraftGeometry,meta:Entity):DraftGeometry{
  const source={...g,style:meta.style,hatch:meta.hatch,centerMark:meta.centerMark,solid:meta.solid,lettering:meta.lettering};
  const p=g.points,t=meta.type;
  if(g.type==='line'&&t==='axis')return {...source,type:t};
  if(g.type==='polyline'&&t==='rectangle'&&p.length===5&&p[0][1]===p[1][1]&&p[1][0]===p[2][0]&&
    p[2][1]===p[3][1]&&p[3][0]===p[0][0])return {...source,type:t,points:[p[0],p[2]]};
  if(g.type==='polyline'&&t==='polygon'&&meta.sides===p.length-1){
    const c=meta.points[0];
    if(p.every((q,i)=>distance(q,polar(c,distance(c,p[0]),angle(c,p[0])+2*Math.PI*i/(p.length-1)))<1e-6))
      return {...source,type:t,points:[c,p[0]],sides:meta.sides};
  }
  if(t===g.type&&['circle','ellipse','arc'].includes(t)&&distance(p[0],meta.points[0])<1e-7){
    const ok=t==='ellipse'?[0,1].every(k=>Math.abs(Math.abs(p[0][k]-meta.points[1][k])-Math.abs(p[0][k]-p[1][k]))<1e-7):
      Math.abs(distance(p[0],meta.points[1])-distance(p[0],p[1]))<1e-7;
    if(ok&&(t!=='arc'||p.every((q,i)=>distance(q,meta.points[i])<1e-7)))return {...source,points:meta.points};
  }
  return source;
}
