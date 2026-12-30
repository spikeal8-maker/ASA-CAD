import {angle,distance,polar,type DraftEntity as Entity,type Point} from '../../../contracts/drafting';
import {delta,dot,midpoint} from '../../../contracts/curveBase';
export type Tags=(number|string)[];
export const at=(p:Point,i=0)=>[10+i,p[0],20+i,p[1],30+i,0];
export const degrees=(rad:number)=>rad*180/Math.PI;
export const clean=(s:string)=>s.replace(/[\u0000-\u001f]/g,' ');
export function dxfText(p:Point,caption:string,h:number,rotation=0,align='start',upright=false):Tags{
  const side=align==='middle'?1:align==='end'?2:0;
  return [100,'AcDbText',...at(p),40,h,1,clean(caption),50,rotation,51,upright?0:15,7,'Standard',72,side,
    ...side?at(p,1):[],100,'AcDbText',73,0];
}

// The anonymous block provides dimensions in readers that cannot regenerate
// them. The primary DIMENSION entity retains the measured definition points.
export function dimension(g:Entity,list:Entity[],name:string,emit:(kind:string,t:Tags)=>void,unit:number){
  const [a,b,c,d]=g.points;
  const line=(x:Point,y:Point)=>emit('LINE',[100,'AcDbLine',...at(x),...at(y,1)]);
  const arrow=(p:Point,t:number)=>{
    const l=polar(p,3.8*unit,t+.15),r=polar(p,3.8*unit,t-.15);
    emit('SOLID',[100,'AcDbTrace',...at(p),...at(l,1),...at(r,2),...at(r,3)]);
  };
  const h=(g.lettering?.height??3.5)*unit,m=g.measure??{};
  function result(code:number,p:Point,label:Point,n:number,tail:Tags,prefix='',suffix='',rotation=0){
    const value=m.decimals===undefined?String(+n.toFixed(3)):n.toFixed(m.decimals);
    const tol=(v=0)=>(v>0?'+':'')+String(v).replace('.',',');
    const caption=(m.prefix??'')+prefix+value.replace('.',',')+suffix+(m.suffix??'')+
      (m.upper!==undefined||m.lower!==undefined?' '+tol(m.upper)+'/'+tol(m.lower):'');
    emit('TEXT',dxfText(label,caption,h,rotation,'middle',g.lettering?.upright));
    return [100,'AcDbDimension',2,name,...at(p),...at(label,1),70,32+code,1,clean(caption),3,'Standard',...tail];
  }
  if(g.type==='linear'){
    const t=g.direction==='horizontal'?0:g.direction==='vertical'?Math.PI/2:angle(a,b),n=t+Math.PI/2;
    const project=(p:Point)=>polar(p,dot(delta(p,c),polar([0,0],1,n)),n);
    const x=project(a),y=project(b),dir=angle(x,y);
    line(a,polar(x,2*unit,angle(a,x)));line(b,polar(y,2*unit,angle(b,y)));
    line(x,y);arrow(x,dir);arrow(y,dir+Math.PI);
    const aligned=!g.direction||g.direction==='aligned';
    return result(aligned?1:0,y,polar(midpoint(x,y),unit,n),distance(x,y),
      [100,'AcDbAlignedDimension',...at(a,3),...at(b,4),...aligned?[]:[50,degrees(t),100,'AcDbRotatedDimension']],
      '','',degrees(t)+(Math.cos(t)<-1e-8?180:0));
  }
  if(g.type==='angular'){
    const t=angle(a,b),s=angle(a,c)-t,sweep=Math.atan2(Math.sin(s),Math.cos(s));
    const r=distance(a,d),v=t+sweep,mid=t+sweep/2;
    line(a,polar(a,r+2*unit,t));line(a,polar(a,r+2*unit,v));
    emit('ARC',[100,'AcDbCircle',...at(a),40,r,100,'AcDbArc',50,degrees(Math.min(t,v)),51,degrees(Math.max(t,v))]);
    arrow(polar(a,r,t),t+Math.sign(sweep)*Math.PI/2);arrow(polar(a,r,v),v-Math.sign(sweep)*Math.PI/2);
    return result(5,polar(a,r,mid),polar(a,r+3*unit,mid),Math.abs(degrees(sweep)),
      [100,'AcDb3PointAngularDimension',...at(sweep<0?c:b,3),...at(sweep<0?b:c,4),...at(a,5)],'','°');
  }
  const src=list.find(e=>e.id===g.source);
  if(!src)throw Error('Для радиального размера нужна исходная окружность или дуга');
  const [o,edge]=src.points,r=distance(o,edge),t=angle(o,a),dia=g.type==='diameter';
  const far=dia?polar(o,-r,t):o,tip=polar(o,r,t);
  line(far,tip);line(tip,a);arrow(tip,t+Math.PI);
  if(dia)arrow(far,t);
  return result(dia?3:4,far,a,dia?2*r:r,[100,dia?'AcDbDiametricDimension':'AcDbRadialDimension',
    ...at(tip,5),40,distance(a,tip)],dia?'Ø':'R');
}
