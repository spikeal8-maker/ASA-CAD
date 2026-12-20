import { useRef, useState } from 'react';
import { editorTitle, type CadEditorMode } from '../../browser/editorModes';
import './editor-previews.css';

// Actual 1152 × 720 workspaces. No project data, canvas or runtime in the chooser.
const previews = {
  kompas: [new URL('./kompas.jpg', import.meta.url).href, 'Фланец с размерами на листе чертежа'],
  fusion: [new URL('./fusion.jpg', import.meta.url).href, 'Ступенчатая опора с отверстиями и историей операций'],
  vassalite: [new URL('./asa3d.jpg', import.meta.url).href, 'Домик с деревьями из цветных фигур'],
};

export function LauncherArt({mode,choose,disabled}: {
  mode: CadEditorMode; choose():void; disabled?:boolean;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [zoom,setZoom]=useState(false);
  const [src,alt]=previews[mode];
  const title=editorTitle(mode);
  const label='Интерфейс '+title;
  const close=()=>dialog.current?.close();
  return <div className="editor-preview">
    <button type="button" className="editor-screen" data-editor={mode} disabled={disabled}
      aria-label={'Выбрать '+title} onClick={choose}>
      <img src={src} alt={alt} width="1152" height="720" decoding="async"/>
    </button>
    <button type="button" className="editor-enlarge" aria-label={'Увеличить превью — '+title}
      title="Увеличить превью" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M3 9V3h6M15 3h6v6m0 6v6h-6M9 21H3v-6"/>
      </svg>
    </button>
    <dialog ref={dialog} onClose={()=>setZoom(false)} aria-label={label} className="editor-lightbox" onClick={e=>{if(e.target===dialog.current)close();}}>
      <header>
        <strong>{title}</strong>
        <button type="button" disabled={disabled} onClick={()=>{close();choose();}}>Выбрать</button>
        <button type="button" aria-label="Закрыть превью" onClick={close}>×</button>
      </header>
      <div className="editor-image-scroll">
        <button className="editor-zoom" type="button" aria-label={zoom ? 'Показать целиком' : 'Приблизить интерфейс'}
          aria-pressed={zoom} onClick={event=>{
            const box=event.currentTarget.parentElement!;
            const center=(event.clientX-box.getBoundingClientRect().left)/box.clientWidth;
            setZoom(!zoom);
            if (!zoom)requestAnimationFrame(()=>{
              box.scrollLeft=(box.scrollWidth-box.clientWidth)*(event.detail?center:.5);
            });
          }}>
          <img src={src} alt={alt} width="1152" height="720"/>
        </button>
      </div>
    </dialog>
  </div>;
}
