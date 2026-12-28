import {useEffect,useMemo} from 'react';
import type {CadPartDocument} from '../../contracts/document';
import type {CadRenderModel} from '../../contracts/render';
import {useFusionMeasureHost} from './FusionMeasureState';
import {holeWizard} from './HoleWizard';
import {planarDirection} from './PressPullPrism';

export type HoleStageProps={activeWorkspace:string;renderModel:CadRenderModel|null};

/** Availability depends on the evaluated body, not the last feature type.
 * Meshes are a hint only. The kernel captures the actual support on pick. */
export function useHoleSync(part:Readonly<CadPartDocument>|null,stage:HoleStageProps|null|undefined,
  command:string|null,activeSketchId?:string|null){
  const host=useFusionMeasureHost();
  const model=stage?.renderModel,workspace=stage?.activeWorkspace;
  const ready=!!part && host?.app.getDocument()===part && host.state.recompute.status==='clean' && !!model;
  const visible=part?.bodies.some(b=>b.visible)&&part.features.some(f=>!f.suppressed);
  const planar=useMemo(()=>ready&&visible&&model.meshes.some(mesh=>
    (!mesh.bodyId||part.bodies.some(b=>b.visible&&b.id===mesh.bodyId))&&
      mesh.faceGroups.some(group=>planarDirection(mesh,group))),
    [part,model,ready,visible]);
  const supportError=!visible?'Нужно видимое тело с плоской гранью'
    :!ready?'Дождитесь перестроения модели':!planar?'На теле нет плоской грани для отверстия':'';
  useEffect(()=>{
    holeWizard.sync({
      documentId:part?.documentId??null,activeWorkspace:workspace??'solid',
      activeCommand:command,activeSketchId:activeSketchId??null,supportError,
      sketches:(part?.sketches??[]).map(s=>({id:s.id,entities:s.entities.map(e=>({
        id:e.id,type:e.type,diameter:e.type==='circle'?e.data.diameter:undefined,
        construction:e.type==='line'?e.data.construction:undefined,
      }))})),
      features:(part?.features??[]).map(f=>({
        id:f.id,type:f.type,sketchId:(f.parameters as {sketchId?:string}).sketchId,
      })),
    });
  },[part,workspace,command,activeSketchId,supportError]);
}
