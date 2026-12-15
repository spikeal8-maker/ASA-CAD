import type { DrawingLink, SolidRecipe } from '../application/DrawingSolidRecipe';
import type { CadEditorMode } from '../browser/editorModes';
import { serializeCadDocument, type CadPartDocument } from '../contracts/document';
import type { DraftDocument } from '../contracts/drafting';
import { migrateCadDocument } from '../contracts/migrations';

export interface ProjectEnvelope {
  serializedDocument: string; revision: number; mutations: Record<string, number>;
  launcher?: { mode: CadEditorMode; updatedAt: string; drawingLink?: DrawingLink };
}
export type LinkInput={id:string;doc:DraftDocument;recipe:SolidRecipe};
export type RebuildGuard={link:DrawingLink;revision:number;recipe?:SolidRecipe};

/** A user can connect a pre-existing, independent extrusion without replacing its
 * geometry. Compare all fields except opaque IDs and the document title. */
export function sameSolid(a:CadPartDocument,b:CadPartDocument){
  function signature(part:CadPartDocument){
    return JSON.stringify({...part,documentId:null,title:null,
      sketches:part.sketches.map(s=>({...s,id:null,entities:s.entities.map(e=>({...e,id:null}))})),
      features:part.features.map(f=>({...f,id:null,parameters:{...f.parameters,
        sketchId:part.sketches.findIndex(s=>s.id===f.parameters.sketchId)}})),
      bodies:part.bodies.map(body=>({...body,id:null}))
    });
  }
  return signature(a)===signature(b);
}

export class LocalDrawingLinks {
  constructor(private read:(id:string)=>ProjectEnvelope|null,private write:(id:string,state:ProjectEnvelope)=>void){}
  get(id:string){return this.read(id)?.launcher?.drawingLink;}
  create(from:LinkInput):DrawingLink{
    const source=this.read(from.id);
    if(!source||serializeCadDocument(from.doc)!==serializeCadDocument(migrateCadDocument(source.serializedDocument)))
      throw Error('Чертёж изменился. Сохраните его и повторите построение.');
    return {source:from.id,documentId:from.doc.documentId,revision:source.revision,recipe:from.recipe};
  }
  attach(id:string,revision:number,preview:CadPartDocument,from:LinkInput){
    const state=this.read(id);
    if(!state?.launcher||state.revision!==revision||state.launcher.drawingLink)
      throw Error('Деталь изменилась. Выберите её заново.');
    const part=migrateCadDocument(state.serializedDocument);
    if(part.kind!=='part'||!sameSolid(part,preview))throw Error('Геометрия или история детали не совпадает с построением.');
    state.launcher.drawingLink=this.create(from);
    this.write(id,state);
  }
  unlink(id:string,link:DrawingLink){
    const state=this.read(id);
    if(!state?.launcher||JSON.stringify(state.launcher.drawingLink)!==JSON.stringify(link))
      throw Error('Связь изменилась. Откройте деталь заново.');
    delete state.launcher.drawingLink;
    this.write(id,state);
  }
  advance(id:string,revision:number,guard:RebuildGuard){
    const state=this.read(id);
    if(!state?.launcher||state.revision!==revision)throw Error('Деталь изменилась во время перестроения.');
    state.launcher.drawingLink=this.keep(id,state.serializedDocument,guard);
    this.write(id,state);
  }
  keep(id:string,data:string,rebuild?:RebuildGuard){
    const state=this.read(id),link=state?.launcher?.drawingLink;
    if(rebuild){
      const source=this.read(rebuild.link.source);
      if(!link||JSON.stringify(link)!==JSON.stringify(rebuild.link)||source?.revision!==rebuild.revision)
        throw Error('Проект изменился во время перестроения.');
      return {...link,revision:rebuild.revision,recipe:rebuild.recipe??link.recipe};
    }
    // A manual change owns the part from now on. A plain Save keeps the association.
    return link&&state?.serializedDocument===data?link:undefined;
  }
}
