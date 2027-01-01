import {useTouchConfirm} from '../useTouchConfirm';
import {PressPullHandle} from './PressPullHandle';
import type {ParameterPanelProps} from '../ParameterPanelTypes';
import {KompasParameterFrame} from '../kompas/KompasParameterFrame';
import './pressPull.css';

type Props={p:ParameterPanelProps};
const format=(n:number)=>Number(n.toFixed(6)).toLocaleString('ru',{maximumFractionDigits:6});

export function PressPullFields({p}:Props){
  const x=p.pressPull;
  return <div className="press-pull" data-face-axis={x.selected?.label??''}>
    <PressPullHandle p={p}/>
    <p role="status">{x.selected
      ?'request' in x.selected
        ?<>Грань {x.selected.label} · {x.valid?(x.offset>0?'Добавить':'Вырезать'):'Смещение'} по контуру</>
        :<>Грань {x.selected.label} · {format(x.selected.size)}{x.valid?' → '+format(x.selected.size+x.offset):''} мм</>
      :'Выберите плоскую грань на модели'}</p>
    <label>Смещение
      <input aria-label="Смещение, мм" type="text" inputMode="decimal" autoComplete="off" value={x.text}
        disabled={x.busy} aria-invalid={!!x.error} onFocus={e=>e.target.select()}
        onChange={e=>x.change(e.target.value)}
        onKeyDown={e=>{
          if(e.key==='Enter'){e.preventDefault();e.stopPropagation();void x.commit();}
          if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!x.busy)p.onCancel();}
        }}/>
      <span>мм</span>
      <button type="button" title="Обратить направление" aria-label="Обратить направление"
        disabled={x.busy||!Number.isFinite(x.offset)} onClick={()=>x.change(String(-x.offset))}>±</button>
    </label>
    {x.error?<p role="alert">{x.error}</p>:<small>Плюс — наружу, минус — внутрь</small>}
  </div>;
}

export function KompasPressPull({p}:Props){
  const x=p.pressPull;
  const confirm=useTouchConfirm();
  return <KompasParameterFrame confirmRef={confirm} title="Переместить грани" icon="moveface" canCommit={x.valid}
    onCommit={()=>void x.commit()} onCancel={p.onCancel} commitLabel="Применить"
    message={x.selected&&'request' in x.selected
      ?'По контуру выбранной грани с учётом отверстий.'
      :'Противоположная грань остаётся на месте.'}>
    <PressPullFields p={p}/>
  </KompasParameterFrame>;
}

export function PressPullCompact({p}:Props){
  const x=p.pressPull;
  const confirm=useTouchConfirm();
  return <section className="live-parameters press-compact" role="dialog" aria-label="Переместить грани"
    data-command-title="Переместить грани">
    <PressPullFields p={p}/>
    <footer>
      <button type="button" className="live-commit" ref={confirm} data-param-commit="" disabled={!x.valid}
        onClick={()=>void x.commit()}>Применить</button>
      <button type="button" onClick={p.onCancel} disabled={x.busy}>Отмена</button>
    </footer>
  </section>;
}
