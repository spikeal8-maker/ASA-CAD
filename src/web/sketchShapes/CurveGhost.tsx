import React from 'react';
import type {CadSketchEntityId as Id} from '../../contracts/ids';
import type {Edge} from '../../application/SketchShapeMath';
import {minus} from '../../application/SketchShapeMath';
import type {CurvePicker} from './CurvePicker';
import {Ghost} from './ShapeGhost';

// A transformed chord determines the similarity of the entire analytic path.
// Both paths use SVG's inverted Y. Mirror reverses the second basis vector.
function matrix(a:Edge,b:Edge,mirror:boolean){
  if(a.type!=='line'||b.type!=='line')return;
  const [x,y]=a.data.from,[u,v]=b.data.from;
  const [dx,dy]=minus(a.data.to,a.data.from),[du,dv]=minus(b.data.to,b.data.from);
  const k=mirror?-1:1,r=dx*dx+dy*dy;
  const m=(du*dx+k*dv*dy)/r,n=(dv*dx-k*du*dy)/r;
  return 'matrix('+[m,-n,k*n,k*m,u-m*x+k*n*y,-v+n*x+k*m*y].join(' ')+')';
}

export function CurveGhost({picker,ids,edges,mirror=false,stroke='#068bc2'}:{
  picker:CurvePicker;ids:Id[];edges?:Edge[];mirror?:boolean;stroke?:string;
}){
  const paths:React.ReactNode[]=[],rest:Edge[]=[];
  const series=edges??ids.map(id=>picker.entities.get(id)!);
  series.forEach((edge,i)=>{
    const id=ids[i%ids.length],curve=picker.members.get(id);
    if(!curve){if(edge)rest.push(edge);return;}
    if(id!==curve.source.id)return;
    const transform=edges?matrix(curve.source,edge,mirror):undefined;
    paths.push(<path key={i} data-curve-ghost={id} d={curve.path} transform={transform}
      vectorEffect="non-scaling-stroke" fill="none" stroke={stroke} strokeWidth="1.8" pointerEvents="none"/>);
  });
  return <>{paths}<Ghost edges={rest} stroke={stroke}/></>;
}
