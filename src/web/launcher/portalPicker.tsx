import { createRoot } from 'react-dom/client';
import type { CadEditorMode } from '../../browser/editorModes';
import { EditorChooser } from './EditorChooser';

export function pick() {
  return new Promise<CadEditorMode|null>(resolve=>{
    const container=document.createElement('div');
    document.body.append(container);
    const root=createRoot(container);
    function finish(mode:CadEditorMode|null) {
      root.unmount();
      container.remove();
      resolve(mode);
    }
    root.render(<EditorChooser choose={finish} cancel={()=>finish(null)}/>);
  });
}
