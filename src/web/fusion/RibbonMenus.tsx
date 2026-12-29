import {useEffect,useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';
import type {CadShellTopProps} from '../CadShellTop';
import {LiveIcon} from './LiveIcon';
import {ribbonCommand,type MenuItem} from './ribbonCommands';

type Menu = {
  anchor:HTMLButtonElement; items:MenuItem[]; left:number; top:number; width:number;
  stacked:boolean; focus:boolean; parentY:number;
};
export function moveMenuFocus(menu:HTMLElement,key:string){
  const list=Array.from(menu.querySelectorAll<HTMLButtonElement>('button:enabled'));
  const i=list.indexOf(document.activeElement as HTMLButtonElement);
  if(key==='Home'||key==='End'||key==='ArrowDown'||key==='ArrowUp'){
    const next=key==='Home'?0:key==='End'?list.length-1:key==='ArrowDown'?i+1:i<0?-1:i-1;
    list[(next+list.length)%list.length]?.focus();
    return true;
  }
  return false;
}

export function useRibbonMenus(get:CadShellTopProps['getAction'],sketch:boolean){
  const [menus,setMenus]=useState<Menu[]>([]);
  const end=useRef<HTMLDivElement>(null);
  const close=()=>setMenus(prev=>prev.length?[]:prev);
  const back=(level:number)=>{
    menus[level].anchor.focus({preventScroll:true});
    setMenus(menus.slice(0,level));
  };
  useLayoutEffect(()=>{
    const last=menus.at(-1);
    if(last?.focus&&end.current){
      const first=end.current.querySelector<HTMLButtonElement>('button:enabled:not(.live-menu-back)');
      (first??end.current).focus({preventScroll:true});
    }
  },[menus]);
  useEffect(()=>{
    if(!menus.length)return;
    const outside=(e:Event)=>{
      if(!(e.target instanceof Element)||!e.target.closest('.live-ribbon-menu,[data-live-trigger]'))close();
    };
    const escape=(e:globalThis.KeyboardEvent)=>{
      if(e.key!=='Escape')return;
      e.preventDefault();e.stopImmediatePropagation();
      back(menus.length-1);
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    window.addEventListener('keydown',escape,true);
    window.addEventListener('resize',close);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('resize',close);
    };
  },[menus]);

  const open=(anchor:HTMLButtonElement,items:MenuItem[],level:number,focus:boolean)=>{
    const r=anchor.getBoundingClientRect();
    const width=Math.min(280,innerWidth-12);
    const stacked=level>0&&r.right+width>innerWidth-6&&r.left-width<6;
    const parent=menus[level-1];
    const left=stacked?parent.left:level?(r.right+width<=innerWidth-6?r.right-1:r.left-width):Math.max(6,Math.min(r.left,innerWidth-width-6));
    const top=stacked?parent.top:Math.max(6,Math.min(level?r.top:r.bottom,innerHeight-180));
    setMenus([...menus.slice(0,level),{anchor,items,left,top,width,stacked,focus,parentY:anchor.parentElement?.scrollTop??0}]);
  };
  const trigger=(key:string,items:MenuItem[])=>({
    'data-live-trigger':key,'aria-haspopup':'menu' as const,
    'aria-expanded':menus[0]?.anchor.dataset.liveTrigger===key,
    onClick:(e:React.MouseEvent<HTMLButtonElement>)=>{
      if(menus[0]?.anchor===e.currentTarget)close();
      else open(e.currentTarget,items,0,true);
    },
    onKeyDown:(e:KeyboardEvent<HTMLButtonElement>)=>{
      if(e.key==='ArrowDown'){e.preventDefault();open(e.currentTarget,items,0,true);}
    },
  });
  const layers=menus.map(({anchor,items,left,top,width,stacked},level)=>{
    const child=menus[level+1];
    const onKey=(e:KeyboardEvent<HTMLDivElement>)=>{
      if(e.key==='ArrowLeft'&&level){e.preventDefault();back(level);}
      else if(e.key==='Tab')close();
      else if(moveMenuFocus(e.currentTarget,e.key))e.preventDefault();
    };
    return <div key={level} ref={child?undefined:end} className="live-menu live-ribbon-menu"
      role="menu" tabIndex={-1} aria-label={anchor.getAttribute('aria-label')??anchor.innerText}
      data-menu-level={level} style={{left,top,width,maxHeight:innerHeight-top-8}}
      onKeyDown={onKey} onScroll={e=>{if(child&&child.parentY!==e.currentTarget.scrollTop)setMenus(menus.slice(0,level+1));}}>
      {stacked&&<button className="live-menu-back" role="menuitem" type="button" onClick={()=>back(level)}>‹ Назад</button>}
      {items.map(item=>{
        if(item.kind==='SeparatorControl')return <hr key={item.id}/>;
        const cmd=ribbonCommand(item,get,sketch);
        const sub=item.children;
        return <button key={item.id} type="button" role="menuitem" data-item={item.id}
          data-native-menu-command={item.commandId} data-command-id={item.actionId}
          disabled={!cmd.enabled} title={cmd.title} aria-haspopup={sub?'menu':undefined}
          aria-expanded={sub?child?.anchor.dataset.item===item.id:undefined}
          onPointerEnter={e=>{
            if(e.pointerType!=='mouse'||child?.anchor===e.currentTarget)return;
            if(sub)open(e.currentTarget,sub,level+1,false);
            else if(child)setMenus(menus.slice(0,level+1));
          }}
          onKeyDown={e=>{if(sub&&e.key==='ArrowRight'){e.preventDefault();open(e.currentTarget,sub,level+1,true);}}}
          onClick={e=>{if(sub)open(e.currentTarget,sub,level+1,true);else{close();cmd.execute();}}}>
          {cmd.icon&&<LiveIcon id={cmd.icon} size={20}/>}<span>{cmd.name}</span>
          <small aria-hidden="true">{sub?'›':cmd.enabled?'':'—'}</small>
        </button>;
      })}
    </div>;
  });
  return {trigger,close,layers};
}
