import { useMemo } from 'react';
import type { PartModelStageProps } from './PartModelStage';
import { planarDirection } from './fusion/PressPullPrism';
import type { CadUiAction } from './CadUiAction';
import { useEditorMode } from './EditorMode';
import { LiveIcon } from './fusion/LiveIcon';
import { KIcon } from './kompas/KompasIcon';
import './surfaceActions.css';

const tools = {
  curved: [['part.measureArea','Площадь грани','MeasureFaceAreaCommand','measure']],
  edge: [
    ['part.fillet','Скругление','FusionFilletEdgesCommand','fillet'],
    ['part.chamfer','Фаска','FusionChamferCommand','chamfer3d'],
  ],
  face: [
    ['part.offsetFace','Сместить','FusionPressPullCommand','moveface'],
    ['part.sketch.create','Эскиз','SketchCreate','ts_sketch'],
    ['part.draft','Уклон','FusionDraftCommand','draft'],
  ],
} as const;

export function SurfaceActions({stage, getAction}: {
  stage: PartModelStageProps;
  getAction: (id:string) => CadUiAction;
}) {
  const fusion = useEditorMode() === 'fusion';
  const {selectedPick:pick,renderModel:model}=stage;
  const kind=useMemo(()=>{
    if(pick?.kind==='edge')return 'edge';
    const mesh=model?.meshes.find(m=>m.meshId===pick?.meshId);
    const patch=mesh?.faceGroups.find(g=>g.faceIndex===pick?.faceIndex);
    return mesh && patch && planarDirection(mesh,patch) ? 'face' : 'curved';
  },[pick,model]);
  const buttons = tools[kind].flatMap(([id,label,icon,kIcon]) => {
    const command = getAction(id);
    if (!command.enabled) return [];
    return <button key={id} type="button" title={command.label} data-surface-action={id}
      onClick={() => void command.execute()}>
      {fusion ? <LiveIcon id={icon} size={21}/> : <KIcon name={kIcon} size={19}/>}
      {label}
    </button>;
  });
  return buttons.length ? <div role="group" className="cad-surface-actions"
    aria-label={kind === 'edge' ? 'Действия с ребром' : 'Действия с гранью'}>{buttons}</div> : null;
}
