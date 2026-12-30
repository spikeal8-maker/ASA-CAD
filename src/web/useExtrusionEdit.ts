import {useLayoutEffect, useState} from 'react';
import type {CadFeature,CadPartDocument} from '../contracts/document';
import type {CadSketchId} from '../contracts/ids';
import {holeWizard} from './fusion/HoleWizard';
import {partDocument} from './PartSketchWorkspaceModel';
import {getSelectedPartSketchId, selectPartSketch} from './PartSketchSelection';
import {editableExtrusion} from './ExtrusionHistory';
import type {ExtrudeDirection, ExtrudeOperationControllerOptions} from './useExtrudeOperationController';
import {cutExtrudeOptionStore} from './CutExtrudeOptions';
import {operationFields,type OperationField} from '../contracts/operationFields';
import {readLimits,type PrismLimits} from '../contracts/PrismLimits';

const circles=(f:CadFeature,p:CadPartDocument)=>operationFields(f,p).filter(field=>field.circle);

interface EditSession {
  owner: CadPartDocument['documentId'];
  feature: CadFeature;
  profileId: CadSketchId;
  previous: CadSketchId | null;
  signature: string;
  fields: OperationField[];
}

/** A history edit pins the original profile. A rollback restores a fresh
 * copy of the document, so match its unchanged feature by ID and intent. */
export function useExtrusionEdit(options: ExtrudeOperationControllerOptions,
  resetFields:()=>void, setDistance:(value:number)=>void, setDirection:(direction:ExtrudeDirection)=>void,
  limits:(value:PrismLimits)=>void) {
  const [session,setSession] = useState<EditSession|null>(null);
  const [updates,change]=useState<Record<string,number>>({});
  const part = partDocument(options.document);
  const command = session?.feature.type === 'cut-extrude' ? 'part.cutExtrude' : 'part.extrude';
  const target = session && options.activeCommand === command ? session.feature : null;
  const selected = getSelectedPartSketchId(part);
  const wizard = holeWizard.snapshot();
  const hole = wizard.stage==='cut' && wizard.documentId===part?.documentId && options.activeCommand==='part.cutExtrude'
    ? part?.sketches.find(s=>s.id===wizard.holeSketchId) : null;

  useLayoutEffect(()=>{
    if (hole && hole.id!==selected && !target) selectPartSketch(part,hole.id);
  },[hole,selected,part,target]);

  useLayoutEffect(()=>{
    if (!session) return;
    if (!target || part?.documentId !== session.owner) {
      if (getSelectedPartSketchId({documentId:session.owner}) === session.profileId) {
        selectPartSketch(session.owner,session.previous);
      }
      setSession(null);
    } else if (selected !== session.profileId) {
      selectPartSketch(part,session.profileId);
    }
  }, [session,part,target,selected]);

  function edit(feature:CadFeature) {
    if (!part || options.activeCommand || options.activeSketchId || !part.features.includes(feature) ||
        !editableExtrusion(feature)) return;
    const p = feature.parameters;
    const sketch = part.sketches.find(s => s.id === p.sketchId);
    if (!sketch) return;
    const cut = feature.type === 'cut-extrude';
    resetFields();
    options.clearTransientSelection();
    change({});
    setSession({owner:part.documentId,feature,profileId:sketch.id,previous:selected,
      signature:JSON.stringify(feature),fields:circles(feature,part)});
    selectPartSketch(part,sketch.id);
    if (cut) {
      cutExtrudeOptionStore(options.profile).set({
        end:p.end === 'blind' ? 'blind' : 'through-all', distance:Number(p.distance ?? 5),error:null
      });
    } else {
      setDistance(Number(p.distance));
      setDirection(p.symmetric ? 'symmetric' : p.reverse ? 'reverse' : 'forward');
      limits(readLimits(p));
    }
    options.setActiveWorkspace('solid');
    options.setActiveCommand(cut ? 'part.cutExtrude' : 'part.extrude');
    options.setPanel('parameters');
    options.setNotice(feature.name);
  }

  function resolve() {
    const current = part?.features.find(f=>f.id===target?.id);
    if (!session || !part || session.owner!==part.documentId || !current || JSON.stringify(current)!==session.signature ||
        JSON.stringify(circles(current,part))!==JSON.stringify(session.fields)) {
      throw Error('Операция изменилась. Выберите её заново в дереве.');
    }
    return current;
  }
  const profileFields=target&&session?session.fields.map(field=>({
    ...field,value:updates[field.key]??field.value,
    set:(value:number)=>change(old=>({...old,[field.key]:value})),
  })):[];
  return {edit, target, resolve, locked:!!(target || hole),profileFields,updates};
}
