import { createRoot } from 'react-dom/client';
import type { CadEditorMode } from '../../browser/editorModes';
import { EditorChooser,type LabChoice } from './EditorChooser';

export function pick(withKind=false) {
  return new Promise<CadEditorMode|LabChoice|null>(resolve=>{
    const container=document.createElement('div');
    document.body.append(container);
    const root=createRoot(container);
    function finish(mode:CadEditorMode|LabChoice|null) {
      root.unmount();
      container.remove();
      resolve(mode);
    }
    root.render(<EditorChooser withKind={withKind} choose={(editor,kind)=>finish(withKind?{editor,kind}:editor)} cancel={()=>finish(null)}/>);
  });
}
