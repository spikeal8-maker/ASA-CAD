import { buildSketchProfile, CadSketchProfileError, type CadSketchProfile } from '../application/SketchProfile';
import type { CadSketch } from '../contracts/document';

/** Profile from solved Sketch geometry (SolvedSketchPartRuntimeAdapter runs the solver first). */
export function solvedSketchProfile(sketch: CadSketch): CadSketchProfile {
  try {
    return buildSketchProfile(sketch);
  } catch (error) {
    if (error instanceof CadSketchProfileError) throw new Error(`${sketch.name}: ${error.message}`);
    throw error;
  }
}
