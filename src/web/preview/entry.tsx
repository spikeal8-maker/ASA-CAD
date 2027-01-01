import type { CadTransform } from '../../contracts/document';
import type { V3 } from '../../contracts/spatial';
import { acquireMesh } from './meshLease';

export interface PreviewOptions {
  passive: boolean;
  snapshot?: boolean;
  ready(): void;
  unavailable(reason: 'empty' | 'failed',detail?:string): void;
}
export interface AssemblyHit { occurrence:number;origin:V3;axis:V3 }
export interface PreviewHandle {
  dispose(): void;
  point?(x:number, y:number): void;
  pose?(transforms:CadTransform[],marks?:CadTransform[],highlight?:number[]): void;
  pick?(x:number,y:number):AssemblyHit|undefined;
}

// Keep both the modelling kernel and the editor out of the portal's page load.
function mount(element: HTMLElement, document: unknown, options: PreviewOptions): PreviewHandle {
  let disposed = false;
  let view: PreviewHandle | undefined;
  let lease: ReturnType<typeof acquireMesh> | undefined;
  function fail(error:unknown) {
    if(disposed)return;
    const message=(error as {detail?:unknown})?.detail;
    if((document as {kind?:string})?.kind==='operation-preview'&&typeof message==='string')
      options.unavailable('failed',message);
    else options.unavailable('failed');
  }
  if ((document as {kind?:unknown})?.kind === 'drawing') {
    void import('./paper').then(({paper})=>{
      if (!disposed) view = paper(element, document, options);
    }).catch(fail);
  } else {
    lease = acquireMesh(document,options.passive?'hover':'open');
    void Promise.all([lease.result,import('./solid')]).then(([meshes,{solid}])=>{
      if (disposed) return;
      if (!meshes.length) {options.unavailable('empty');return;}
      view=solid(element,meshes,options);
    }).catch(fail);
  }
  return {
    point(x,y) { view?.point?.(x,y); },
    pose(transforms,marks,highlight){ view?.pose?.(transforms,marks,highlight); },
    pick(x,y){ return view?.pick?.(x,y); },
    dispose() { disposed=true; lease?.release(); view?.dispose(); }
  };
}

// No argument prepares only the display code. A model must have passed
// the portal's access check before the caller can warm its exact contents.
function warm(document?:unknown){
  const paper=(document as {kind?:unknown})?.kind==='drawing';
  const code=paper?import('./paper'):import('./solid');
  const lease=!paper&&document?acquireMesh(document,'warm'):undefined;
  const release=lease?.release??(()=>{});
  const done=Promise.all([code,lease?.result]).then(release,release);
  return Object.assign(release,{done});
}

export default Object.assign(mount,{warm});
