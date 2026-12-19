import {useEffect} from 'react';
import {plus,times} from '../../contracts/spatial';
import type {useShapeTool} from './useShapeTool';
import type {CadViewportViewName} from '../CadViewport';

export function objectPlane(tool:ReturnType<typeof useShapeTool>,top=false){
  const o=tool.objects;
  if(!o.selection)return;
  const s=o.localFrame();
  tool.ruler.stop();tool.toggle(true);o.tab('move');
  const origin=top?plus(s.base,times(s.axes[2],s.size[2])):s.base;
  tool.surface.setPlane({axes:s.axes,origin});
}

export function useWorkKeys(tool:ReturnType<typeof useShapeTool>,busy:boolean,request:(v:CadViewportViewName)=>void){
  useEffect(()=>{
    function press(e:KeyboardEvent){
      const o=tool.objects;
      if(e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||busy||!o.active||
        tool.draft||tool.direct.armed||document.querySelector('dialog[open]')||
        (e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]')))return;
      if(e.code==='KeyF'){
        if(o.selection)tool.cube.focus(o.selection);else request('fit');
      }else if(e.code==='Equal'||e.code==='NumpadAdd')request('zoom-in');
      else if(e.code==='Minus'||e.code==='NumpadSubtract')request('zoom-out');
      else if(e.code==='KeyE'||(e.code==='KeyW'&&e.shiftKey)){
        objectPlane(tool,e.code==='KeyW');
      }else if(e.code==='KeyR'||e.code==='KeyW'||e.code==='KeyN'){
        const name=e.code==='KeyR'?'Линейка на плоскости':e.code==='KeyN'?'Примечания':'Рабочая плоскость';
        document.querySelector<HTMLButtonElement>('.a3-library-tools [aria-label="'+name+'"]')?.click();
      }else return;
      e.preventDefault();
    }
    window.addEventListener('keydown',press);
    return ()=>window.removeEventListener('keydown',press);
  });
}
