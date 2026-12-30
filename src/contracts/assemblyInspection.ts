import type {CadAssemblyDocument,CadTransform} from './document';
import type {CadMateId} from './ids';
import type {Dof} from './assemblyJoints';

export type Travel={id:CadMateId;axis:Dof;from:number;to:number;steps:number};
export type CheckOptions={travel?:Travel;clearance:number;includeHidden:boolean};
export type InspectionRequest={assembly:CadAssemblyDocument;options:CheckOptions};
/** Occurrence indexes are valid only in this read-only snapshot. */
export type Contact={a:number;b:number;volume:number;gap:number};
export type Position={at?:number;poses:CadTransform[]};
export type InspectionFrame=Position & {pairs:Contact[]};
export type Inspection={frames:InspectionFrame[];count:number;hinge?:{checks:number;incomplete:boolean;arm:number;stationary:number[]}};
export type CheckResponse={error:string}|{result:Inspection}|{progress:number};
export type Progress=(percent:number)=>void;
export const lengthName={mm:'мм',cm:'см',m:'м',inch:'дюйм'};
export const tolerance=1e-7;
export const severity=(p:Contact)=>p.volume>0?3:p.gap<=tolerance?2:1;
export const travelUnit=(doc:CadAssemblyDocument,k:Dof)=>
  k==='distance'||k==='side'?lengthName[doc.units]:'°';
