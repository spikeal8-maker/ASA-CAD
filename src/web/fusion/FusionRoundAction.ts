import {createCadUiActions,type CadUiAction} from '../CadUiAction';
import {objectsOf} from '../../contracts/objects';
import {activeSession,openFusionBox} from './FusionBoxSession';
import {closeFusionMeasurePanel} from './FusionMeasurePanelActions';
import {closeFusionShell} from './FusionShell';
import {closeFusionParameters} from './FusionParametersStore';
import {roundDraft,type PrimitiveId} from './FusionRound';

export function roundAction(nativeId:PrimitiveId,name:string,placement:CadUiAction){
  const session=activeSession();
  const part=session?.app.getDocument();
  const free=part?.kind==='part'&&(!part.sketches.length||!!objectsOf(part))
    &&!!session?.app.getCommandAvailability('feature.objects').enabled;
  const id=free?'feature.objects':'feature.primitive';
  const availability=session?.app.getCommandAvailability(id);
  const disabledReason=!placement.enabled?placement.disabledReason:
    session?.pending?'Дождитесь завершения расчёта':availability?.reason;
  const [action]=createCadUiActions([
    {id,labelRu:name,milestone:'U2',status:'implemented',backendCommand:id},
  ],{[id]:{
    enabled:placement.enabled&&!!availability?.enabled&&!session?.pending,
    disabledReason,
    execute:()=>{
      if(!session||session!==activeSession()||part!==session.app.getDocument())return;
      closeFusionShell(part);
      closeFusionParameters(part);
      closeFusionMeasurePanel();
      openFusionBox(part,roundDraft(nativeId,name,free));
    },
  }});
  return action;
}
