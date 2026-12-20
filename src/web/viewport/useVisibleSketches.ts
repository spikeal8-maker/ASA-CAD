import {useEffect, useMemo, useState} from 'react';
import type {CadPartDocument, CadSketch} from '../../contracts/document';
import {createSharedBrowserSketchSolverClient} from '../../browser/SharedBrowserSketchSolver';

/** The same PlaneGCS cache supplies both the active feature and all other
 * visible sketches. Raw entity dimensions can predate a driving constraint. */
export function useVisibleSketches(doc: CadPartDocument, revision: number, current: string | null, visible: boolean) {
  const request = useMemo(() => {
    if (!visible) return [];
    const used = new Set(doc.features.filter(f => !f.suppressed).map(f => f.parameters.sketchId));
    return doc.sketches.filter(s => s.entities.length && (!used.has(s.id) || s.id === current));
  }, [doc,revision,current,visible]);
  const solver = useMemo(createSharedBrowserSketchSolverClient, []);
  const [result,setResult] = useState<{request:CadSketch[]; items:CadSketch[]}>();
  useEffect(() => {
    if (!request.length) return;
    let cancelled = false;
    void solver.init().then(() => {
      if (cancelled) return;
      const items = request.map(sketch => {
        if (!sketch.dimensionIds.length && !sketch.constraintIds.length) return sketch;
        try {
          const solved = solver.solve(doc,sketch.id);
          if (solved.ok && solved.converged && !solved.diagnostics.some(d => d.severity === 'error')) {
            return {...sketch,entities:structuredClone(solved.entities)};
          }
        } catch {
          // A broken sketch must remain accessible for repair.
        }
        return sketch;
      });
      setResult({request,items});
    }, () => { if (!cancelled) setResult({request,items:request}); });
    return () => { cancelled = true; };
  }, [solver,request,doc]);
  return result?.request === request ? result.items : null;
}
