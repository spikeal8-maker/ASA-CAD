import { fuseExtrusion } from './OpenCascadeExtrude';
import { cutProfile } from './OpenCascadeCut';
import { profilePrism, solvedSketchProfile } from './OpenCascadeProfileSolid';
import { resolveSketchReferenceFrame } from './OpenCascadeReferenceResolver';
import {shapeBounds,shapeVolume,integrationMode} from './ShapeAnalysis';
import {limitedPrism} from './LimitedPrism';
import type {CadFeature,CadPartDocument} from '../contracts/document';

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
  return value;
}

export function runtimePrism(oc:any,part:CadPartDocument,feature:CadFeature,currentShape:any,
    featureShapes:Map<string,any>,stretched:boolean){
  const adaptive=integrationMode(part,stretched);
  const id=feature.parameters.sketchId;
  const sketch=part.sketches.find(s=>s.id===id);
  if(!sketch)throw Error(`Runtime cannot find sketch ${id}`);
  const frame=resolveSketchReferenceFrame(oc,part,sketch,featureShapes);
  const profile=solvedSketchProfile(sketch);
  if(feature.type==='cut-extrude')return cutProfile(oc,currentShape,feature,frame,profile,{
    bounds:shape=>shapeBounds(oc,shape),volume:shape=>shapeVolume(oc,shape,adaptive),
  });
  const distance = finiteNumber(feature.parameters.distance, `${feature.name}.distance`);
  if (distance <= 0) throw new Error(`${feature.name}: distance must be positive`);
  const p=feature.parameters;
  const start=finiteNumber(p.start??(p.symmetric?-distance/2:p.reverse?-distance:0),'start');
  const limited=['slopeU','slopeV','backDistance','endPlane'].some(k=>p[k]!==undefined);
  if(limited&&p.start!==undefined)throw Error('Для выдавливания со смещением доступны только исходные параметры.');
  const prism = limited?limitedPrism(oc,part,profile,frame,p,distance):profilePrism(oc,profile,frame,start,distance);
  if (!currentShape) return prism;
  return fuseExtrusion(oc,currentShape,prism,p.requireGrowth===true,adaptive);
}
