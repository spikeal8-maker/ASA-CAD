import React from 'react';
import type { Edge } from '../../application/SketchShapeMath';
import { sketchArcGeometry } from '../viewport/SketchArcGeometry';

export function Ghost({edges,stroke='#068bc2'}: {edges:Edge[];stroke?:string}) {
  return <g fill="none" stroke={stroke} strokeWidth="1.8" pointerEvents="none">
    {edges.map((e,i)=>{
      const attrs={vectorEffect:'non-scaling-stroke'};
      if (e.type==='line') return <line key={i} {...attrs} x1={e.data.from[0]} y1={-e.data.from[1]} x2={e.data.to[0]} y2={-e.data.to[1]}/>;
      if (e.type==='circle') return <circle key={i} {...attrs} cx={e.data.center[0]} cy={-e.data.center[1]} r={e.data.diameter/2}/>;
      const {center,radius,startAngle,endAngle}=e.data;
      return <path key={i} {...attrs} d={sketchArcGeometry(center,radius,startAngle,endAngle)?.path}/>;
    })}
  </g>;
}
