import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Objects} from './useObjects';
import type {frameBinding} from './SelectionFrame';
import {fieldGeometry} from './FieldGeometry';
import {layoutGuides} from './GuideLayout';
import './guides.css';

export function FieldGuides({o,frame}:{o:Objects;frame:ReturnType<typeof frameBinding>}){
  const mirror=o.page==='field-mirror';
  const root=useRef<HTMLDivElement>(null);
  const [pending,set]=useState<number>();
  const fixed=mirror?undefined:o.chosen.find(c=>c.id===o.anchor);
  const geom=useMemo(()=>fieldGeometry(o.chosen,o.workAxes,o.meshes,fixed?.id),[o.chosen,o.workAxes,o.meshes,fixed]);
  useLayoutEffect(()=>{
    frame.set(camera=>{if(root.current)layoutGuides(root.current,camera,geom.point,mirror);});
    set(undefined);
    return ()=>{frame.set();o.ghost();};
  },[frame,geom,mirror,o.ghost]);
  function plan(index:number){return geom.plan(mirror,Math.floor(index/3),index%3/2);}
  function commit(index:number){
    o.ghost();
    o.arrange(plan(index).next);
  }
  function preview(i:number){o.ghost(plan(i).preview);}
  return <div className="a3-guides" ref={root}>
    <svg aria-hidden="true"><polygon/><path/></svg>
    {['X','Y','Z'].map((axis,k)=>(mirror?[1]:[0,1,2]).map(j=>{
      const name=mirror?'Отразить по '+axis:'Выровнять '+axis+' · '+[['Лево','Центр','Право'],['Перед','Центр','Зад'],['Низ','Центр','Верх']][k][j];
      const index=k*3+j;
      return <button key={index} aria-label={name} title={name} className={mirror?'flip':'dot'}
        data-guide={String(k)+j} aria-pressed={pending===index}
        onPointerEnter={e=>{if(e.pointerType==='mouse')preview(index);}}
        onPointerLeave={e=>{if(e.pointerType==='mouse')o.ghost();}}
        onFocus={e=>{if(e.target.matches(':focus-visible'))preview(index);}} onBlur={()=>{if(pending==null)o.ghost();}}
        onClick={e=>{
          if((e.nativeEvent as PointerEvent).pointerType==='touch'&&pending!==index){
            preview(index);set(index);
          }else commit(index);
        }}>
        {mirror&&<svg viewBox="0 0 52 22"><path d="M1 11 12 2v7h28V2l11 9-11 9v-7H12v7Z"/></svg>}
      </button>;
    }))}
    <div className="a3-guide-tools">
      <span>{mirror?'Отражение':fixed?'Опора · '+fixed.name:'Укажите опорную фигуру или точку'}</span>
      {pending!=null&&<button onClick={()=>commit(pending)}>Применить</button>}
      <button aria-label="Закрыть инструмент" onClick={()=>o.tab('move')}>×</button>
    </div>
  </div>;
}