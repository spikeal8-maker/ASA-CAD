import type { CadSketch } from '../contracts/document';
import { buildPrismProfiles, CadSketchProfileError } from '../application/SketchProfile';
import type { CadProfileLoop, CadSketchProfile } from '../application/SketchProfile';
import type { CadPoint2 } from '../contracts/document';
import { planeFramePoint, type CadSketchPlaneFrame } from '../contracts/sketchWorkplane';
import {splineEdgeMaker} from './OpenCascadeSketchCurve';

/**
 * OpenCascade adapter for a validated Sketch profile placed on a plane frame.
 * Produces a prism swept along the frame normal; holes are cut as separate
 * prisms so wire orientation never decides what is material. OCC objects stay
 * inside the runtime layer.
 */
export function profilePrism(
  oc: any,
  profile: Readonly<CadSketchProfile> | CadSketchProfile[],
  frame: Readonly<CadSketchPlaneFrame>,
  start: number,
  length: number,
  axis=frame.normal,
): any {
  if (!(length > 0)) throw new Error('Profile prism length must be positive');
  if(Array.isArray(profile)){
    if(!profile.length)throw Error('Эскиз не содержит замкнутых контуров');
    if(profile.length===1)return profilePrism(oc,profile[0],frame,start,length,axis);
    // Disjoint, validated regions can be swept in one compound. A single
    // Boolean with the parent stock avoids fusing copies one at a time.
    return withTools(keep=>{
      const builder=keep(new oc.BRep_Builder());
      const compound=new oc.TopoDS_Compound();
      try{
        builder.MakeCompound(compound);
        for(const region of profile)builder.Add(compound,keep(profilePrism(oc,region,frame,start,length,axis)));
        return compound;
      }catch(error){compound.delete();throw error;}
    });
  }
  let solid = loopPrism(oc, profile.outer, frame, start, length,axis);
  const margin = Math.max(length * 1e-3, 1e-3);
  for (const hole of profile.holes) {
    solid = withTools(keep => {
      const target = keep(solid);
      const tool = keep(loopPrism(oc, hole, frame, start - margin, length + 2 * margin,axis));
      const progress = keep(new oc.Message_ProgressRange_1());
      const operation = keep(new oc.BRepAlgoAPI_Cut_3(target, tool, progress));
      if (!operation.IsDone()) throw new Error('OpenCascade could not cut a profile hole');
      return operation.Shape();
    });
  }
  return solid;
}

// A Shape()/Wire() result is its own wrapper. Only temporary wrappers belong
// to this scope, including the previous result when replacing a cut solid.
function withTools(build: (keep: (object: any) => any) => any) {
  const temporary: any[] = [];
  try {
    return build(object => { temporary.push(object); return object; });
  } finally {
    for (const item of temporary.reverse()) item.delete();
  }
}

/** Planar face from one validated Sketch loop on its workplane frame. */
export function profileLoopFace(oc: any, loop: Readonly<CadProfileLoop>, frame: Readonly<CadSketchPlaneFrame>): any {
  return withTools(keep => {
    const wire = keep(loopWire(oc, loop, frame));
    const faceMaker = keep(new oc.BRepBuilderAPI_MakeFace_15(wire, true));
    if (!faceMaker.IsDone()) throw new Error('OpenCascade could not build a face from the profile contour');
    const face=faceMaker.Shape();
    if(loop.exact&&!keep(new oc.BRepCheck_Analyzer(face,true,false)).IsValid_2()){
      face.delete();
      throw Error('Некорректная граница профиля. Проверьте кривые, их пересечения и стыки.');
    }
    return face;
  });
}

function loopPrism(oc: any, loop: Readonly<CadProfileLoop>, frame: Readonly<CadSketchPlaneFrame>, start: number, length: number,axis:CadSketchPlaneFrame['normal']): any {
  return withTools(keep => {
    let face = keep(profileLoopFace(oc, loop, frame));
    const [nx, ny, nz] = axis;
    if (Math.abs(start) > 1e-12) face = keep(translate(oc, face, nx * start, ny * start, nz * start));
    const vector = keep(new oc.gp_Vec_4(nx * length, ny * length, nz * length));
    const prism = keep(new oc.BRepPrimAPI_MakePrism_1(face, vector, false, true));
    return prism.Shape();
  });
}

function loopWire(oc: any, loop: Readonly<CadProfileLoop>, frame: Readonly<CadSketchPlaneFrame>): any {
  return withTools(keep => {
    const wireMaker = keep(new oc.BRepBuilderAPI_MakeWire_1());
    const pnt = (point: CadPoint2) => keep(new oc.gp_Pnt_3(...planeFramePoint(frame, point)));
    if (loop.circle) {
      const axis = keep(new oc.gp_Ax2_2(
        pnt(loop.circle.center), keep(new oc.gp_Dir_4(...frame.normal)), keep(new oc.gp_Dir_4(...frame.u)),
      ));
      const circle = keep(new oc.gp_Circ_2(axis, loop.circle.radius));
      wireMaker.Add_1(keep(keep(new oc.BRepBuilderAPI_MakeEdge_8(circle)).Edge()));
    } else {
      for (const segment of loop.exact??loop.segments) {
        let edgeMaker;
        if (segment.kind === 'line') {
          edgeMaker = keep(new oc.BRepBuilderAPI_MakeEdge_3(pnt(segment.from), pnt(segment.to)));
        } else if(segment.kind==='spline'){
          edgeMaker=splineEdgeMaker(oc,keep,segment.net,pnt);
        } else {
          const arc = keep(new oc.GC_MakeArcOfCircle_4(pnt(segment.from), pnt(segment.mid), pnt(segment.to)));
          const curve = keep(new oc.Handle_Geom_Curve_2(keep(arc.Value()).get()));
          edgeMaker = keep(new oc.BRepBuilderAPI_MakeEdge_24(curve));
        }
        if (!edgeMaker.IsDone()) throw new Error(`OpenCascade could not build profile ${segment.kind}`);
        wireMaker.Add_1(keep(edgeMaker.Edge()));
      }
    }
    if (!wireMaker.IsDone()) throw new Error('OpenCascade could not join the profile contour into one wire');
    return wireMaker.Wire();
  });
}

function translate(oc: any, shape: any, x: number, y: number, z: number): any {
  return withTools(keep => {
    const transform = keep(new oc.gp_Trsf_1());
    const vector = keep(new oc.gp_Vec_4(x, y, z));
    transform.SetTranslation_1(vector);
    const operation = keep(new oc.BRepBuilderAPI_Transform_2(shape, transform, true));
    return operation.Shape();
  });
}

export function solvedSketchProfile(sketch: CadSketch): CadSketchProfile[] {
  try { return buildPrismProfiles(sketch); } catch (error) {
    if (error instanceof CadSketchProfileError) throw new Error(`${sketch.name}: ${error.message}`);
    throw error;
  }
}
