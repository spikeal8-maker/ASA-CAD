import {useEffect} from 'react';
import {times} from '../../contracts/spatial';
import type {Objects} from './useObjects';

export function useFieldKeys(o:Objects,busy:boolean){
  useEffect(()=>{
    function handle(e:KeyboardEvent){
      if(busy||e.defaultPrevented||e.isComposing||e.altKey||document.querySelector('dialog[open]')||
        (e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]')))return;
      const ctrl=e.ctrlKey||e.metaKey;
      const nudge=(axis:number,sign:number)=>()=>{
        const [x,y,z]=times(o.workAxes[axis],sign*(o.step||.1)*(e.shiftKey?10:1));
        o.move({x,y,z});
      };
      const actions:Record<string,()=>void>=ctrl?{
        KeyX:()=>{if(o.allowed){o.copyTo();o.remove();}},KeyC:o.copyTo,KeyV:o.paste,KeyA:o.selectAll,KeyD:o.duplicate,
        KeyL:o.lock,KeyH:e.shiftKey?o.reveal:o.hide,
        KeyG:e.shiftKey?o.ungroup:()=>o.group('union'),KeyB:()=>o.group('group'),KeyI:()=>o.group('common'),
        ArrowUp:nudge(2,1),ArrowDown:nudge(2,-1)
      }:{
        Escape:()=>o.field?o.tab('move'):o.pick(),Delete:o.remove,Backspace:o.remove,
        ...(e.shiftKey&&{KeyI:o.invert,KeyB:o.byShape}),
        KeyC:e.shiftKey?o.byColor:()=>{if(o.items.some(c=>!c.hidden&&!o.chosen.includes(c)))o.guides('cruise');},
        KeyT:o.transparent,KeyL:()=>o.guides('field-align'),KeyM:()=>o.guides('field-mirror'),KeyD:o.drop,
        KeyH:e.shiftKey?o.hideOthers:()=>o.kind(true),KeyS:()=>o.kind(false),KeyV:o.transparent,
        ArrowUp:nudge(1,1),ArrowDown:nudge(1,-1),ArrowLeft:nudge(0,-1),ArrowRight:nudge(0,1)
      };
      const action=actions[e.code];
      if(action){
        e.preventDefault();
        if(!e.repeat||e.code.startsWith('Arrow'))action();
      }
    }
    window.addEventListener('keydown',handle);
    return ()=>window.removeEventListener('keydown',handle);
  });
}
