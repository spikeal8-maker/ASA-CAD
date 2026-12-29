import type {
  CadAssemblyDocument,
  CadDocument,
  CadDocumentReference,
  CadTransform,
} from './document';
import type { CadMateId, CadOccurrenceId } from './ids';

/** A local catalogue starts at revision zero. A local pin uses a reserved
 * namespace in both IDs and can never be used to query a Lab project. */
export function validPin(source:CadDocumentReference){
  const {revision:n,projectId:key}=source;
  if(!Number.isSafeInteger(n)||typeof key!=='string'||!key)return false;
  return key.startsWith('local:')?
    n!>=0&&/^local:[\w-]{1,96}$/.test(key)&&source.versionId==='local:'+n:n!>=1;
}

export interface CadAssemblyResolvedComponent {
  occurrenceId: CadOccurrenceId;
  source: CadDocumentReference;
  document: CadDocument;
}

/** Host/runtime seam for resolving exact pinned component documents. */
export interface CadAssemblyComponentResolver {
  resolve(reference: CadDocumentReference): Promise<CadDocument>;
}

export interface CadSolvedOccurrenceTransform {
  occurrenceId: CadOccurrenceId;
  transform: CadTransform;
}

export interface CadAssemblySolveResult {
  ok: boolean;
  transforms: CadSolvedOccurrenceTransform[];
  unresolvedMateIds: CadMateId[];
  diagnostics: Array<{
    severity: 'info' | 'warning' | 'error';
    code: string;
    message: string;
  }>;
}

/**
 * Kernel/solver-neutral Assembly seam reserved in M1. M4A supplies the concrete
 * mate implementation. No server-side solving or vendor solver objects are part
 * of this contract.
 */
export interface CadAssemblySolverAdapter {
  solve(
    assembly: Readonly<CadAssemblyDocument>,
    components: readonly CadAssemblyResolvedComponent[],
  ): Promise<CadAssemblySolveResult>;
  dispose(): void;
}
