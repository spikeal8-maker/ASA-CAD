import {fieldGeometry} from './FieldGeometry';
import {useRepeat} from './useRepeat';
import {planeBounds,resizeProfile,sizing,stretching} from './Stretch';
import { support } from './PlaneContact';
import { useObjectPointer } from './useObjectPointer';
import { useMemo, useState } from 'react';
import { objectsOf, type Block, type Item, type Join } from '../../contracts/objects';
import { rigid, regenerate, replaceSource } from './spatialItems';
import { floor,dot,times,type Frame, compose, spin, identity, type V3, type Pattern } from '../../contracts/spatial';
import { align, appearances, extent, fresh, join, measurements, paint, pivot, reshape, transform, type Axis, type Vector } from './arrange';
import type { Draft } from './Inspector';
import type { ShapeProps } from './ShapePanel';
import type { createPlacement } from './Placement';

export function useObjects(props:ShapeProps,tool:ReturnType<typeof createPlacement>,step:number,plane:Frame) {
  const {doc,app,busy,setNotice}=props;
  const repeat=useRepeat();
  const [clip,copyTo]=useState<Item[]>([]);
  const [page,tab]=useState('move');
  const [anchor,pin]=useState<string>();
  const [wanted,toggle]=useState(!doc.sketches.length&&!doc.features.length);
  const [keys,select]=useState<string[]>([]);
  const [multi,multiple]=useState(false);
  const [panel,open]=useState(false);
  const nodes=objectsOf(doc);
  const available=app.getCommandAvailability('feature.objects').enabled;
  const active=available&&(nodes!==undefined||wanted);
  const items=useMemo(()=>nodes??[],[nodes]);
  const chosen=useMemo(()=>items.filter(item=>keys.includes(item.id)),[items,keys]);
  const one=chosen.length===1?chosen[0]:undefined;
  const locked=chosen.some(c=>c.locked);
  const exact=useMemo(()=>measurements(props.model),[props.model]);
  const meshes=useMemo(()=>new Map([...props.model?.meshes??[],...props.model?.objectTools??[]].map(m=>[m.meshId,m])),[props.model]);
  const selection=useMemo(()=>chosen.length?planeBounds(chosen,meshes,plane.axes):undefined,[chosen,meshes,plane.axes]);
  const colors=useMemo(()=>active?appearances(items,keys):undefined,[active,items,keys]);
  const other=items.filter(c=>!keys.includes(c.id));
  const allowed=!!chosen.length&&!locked&&!busy;

  function pick(id?:string,add=false) {
    tab('move');repeat.clear();
    if(!id){select([]);open(false);multiple(false);return;}
    const next=add||multi?keys.includes(id)?keys.filter(k=>k!==id):[...keys,id]:[id];
    select(next);
  }
  async function save(objects:Item[],selected:Item[],message:string,details=panel){
    const result=await app.execute({id:'feature.objects',payload:{objects}});
    if(!result.ok)throw Error(result.error?.message??'Не удалось изменить объекты');
    const owner=app.getDocument();
    const rebuilt=await app.execute({id:'document.rebuild',payload:{}});
    if(owner!==app.getDocument())return;
    if(!rebuilt.ok){
      if(!(await app.discardLastChange?.())?.ok)throw Error('Ошибка перестроения. Отмените операцию');
      throw Error(rebuilt.error?.message??'Проверьте пересечение выбранных фигур');
    }
    tab('move');
    select(selected.map(item=>item.id));open(details&&!!selected.length);toggle(true);
    setNotice(message);
  }
  async function apply(d:Draft,details=true){
    const fields={color:d.color,shape:d.value,z:d.z??0,name:d.name!.trim()};
    if(!d.edit){
      const latest=app.getDocument();
      if(latest.kind!=='part'||latest.documentId!==doc.documentId)throw Error('Документ изменился');
      const current=objectsOf(latest)??[];
      if(!details)fields.name=fields.name.replace(/ \d+$/, ' '+(current.length+1));
      const item:Block={id:fresh(),...fields};
      await save([...current,item],[item],details?item.name:'',details);
      return;
    }
    // The whole branch is one undo step. Reject stale drafts after undo or a lock change.
    if(!one||d.source!==JSON.stringify(one))throw Error('Выберите объект повторно');
    const root=replaceSource(one,d.edit,source=>{
      if(source.children)throw Error('Выберите фигуру');
      return {...source,...fields};
    });
    await save(items.map(c=>c===one?root:c),[root],fields.name,details);
  }
  function change(next:Item[],label:string,rest=other){
    if(busy)return;
    void props.run(()=>save([...rest,...next],next,label));
  }
  function group(mode:Join) {
    if(!allowed||chosen.length<2)return;
    const title={group:'Группа',union:'Слияние',common:'Пересечение'}[mode];
    change([join(chosen,mode,title+' · '+chosen.length)],title);
  }
  function ungroup(){
    if(allowed&&one?.children)change(one.children,'Группа разобрана');
  }
  function move(delta:Partial<Vector>,angle=0){
    if(!allowed)return;
    const at=pivot(chosen,exact);
    change(chosen.map(c=>transform(c,delta,angle,at)),'Объекты перемещены');
  }
  function copy(delta:Partial<Vector>={x:10}){
    if(!allowed)return;
    change(chosen.map(c=>({...transform(c,delta,0,undefined,true),name:c.name.slice(0,75)+' · копия'})),'Копия',items);
  }
  function array(pattern:Pattern,linked:boolean,target?:string){
    if(!allowed)return;
    try{
      const edit=(c:Item)=>{
        if(!c.children)throw Error('Сначала выберите массив');
        const result=regenerate(c,pattern);
        if(!linked)delete result.pattern;
        return result;
      };
      if(target&&one)change([replaceSource(one,target,edit)],'Массив перестроен');
      else change([edit(join(chosen,'group',(pattern.kind==='circular'?'По кругу':'Массив')+' × '+pattern.count))],'Массив создан');
    }catch(e){setNotice((e as Error).message);}
  }
  function detach(){
    if(!allowed||!one?.children||!one.pattern)return;
    const {pattern,...group}=one;
    change([group],'Связь между копиями снята');
  }
  function rotate(x:number,y:number,z:number,duplicate=false){
    if(!allowed)return;
    const {center}=selection!;
    const axes=plane.axes;
    const m=compose(spin(axes[2],z),compose(spin(axes[1],y),spin(axes[0],x)));
    const next=chosen.map(c=>rigid(c,center,m,[0,0,0],duplicate,x||y||axes!==identity?undefined:z));
    if(duplicate)repeat.remember(chosen[0],next);
    change(next,duplicate?'Копия с поворотом':'Поворот применён',duplicate?items:other);
  }

  const {pointer,marquee}=useObjectPointer(tool.view,items,keys,multi,step,plane,active&&!busy,
    ids=>{
      select(ids);open(false);tab('move');
      if(!ids.length)multiple(false);
    },
    (ids,[x,y,z],duplicate)=>{
      if(duplicate){
        const originals=items.filter(c=>ids.includes(c.id));
        const next=originals.map(c=>transform(c,{x,y,z},0,undefined,true));
        repeat.remember(originals[0],next);
        change(next,'Копия',items);return;
      }
      void props.run(async()=>{
        const next=items.map(c=>ids.includes(c.id)?transform(c,{x,y,z}):c);
        await save(next,next.filter(c=>ids.includes(c.id)),'',false);
      });
    });
  const field=allowed&&!panel&&((page==='field-align'&&chosen.length>1)||page==='field-mirror'||page==='cruise');
  function guides(mode:'field-align'|'field-mirror'|'cruise'){
    if(!allowed||chosen.some(c=>c.hidden)||(mode==='field-align'&&chosen.length<2))return;
    pin(undefined);open(false);tab(page===mode?'move':mode);
  }
  return {field,guides,meshes,anchor,step,ghost:tool.view.ghost,
    destination(x:number,y:number){return tool.view.select(x,y,chosen.map(c=>c.id))?.frame;},
    reference(x:number,y:number){
      const id=tool.view.select(x,y)?.id;
      if(page==='field-align'&&id&&chosen.some(c=>c.id===id))pin(anchor===id?undefined:id);
      else tab('move');
    },
    arrange(next:Item[]){
      if(!field||!allowed)return;
      if(next.every((c,i)=>c===chosen[i])){tab('move');return;}
      change(next,page==='cruise'?'На грани':page==='field-align'?'Выровнено':'Отражение');
    },
    localFrame:()=>sizing(chosen,exact,meshes),
    selection,workAxes:plane.axes,preview:tool.view.preview,marquee,exact,page,tab,items,chosen,one,locked,allowed,colors,active,available,toggle,panel,open,multi,multiple,pick,
    apply,move,array,rotate,detach,copy,group,ungroup,pointer,
    duplicate(){
      if(!allowed)return;
      const next=repeat.repeat(chosen);
      repeat.remember(chosen[0],next);
      change(next,'Создана копия',items);
    },
    clipboard:clip.length>0,
    copyTo(){if(chosen.length){copyTo(structuredClone(chosen));setNotice('Скопировано фигур · '+chosen.length);}},
    paste(){if(clip.length)change(clip.map(item=>({...transform(item,{x:10},0,undefined,true),locked:false,hidden:false})),
      'Вставлено',items);},
    setText(shape:Block['shape']){
      if(allowed&&one?.shape&&one.shape.kind==='text')change([{...one,shape}],'Надпись изменена');
    },
    profile(i:number,value:number){
      if(allowed&&one?.shape)change([resizeProfile(one,i,value)],'Изменён размер фигуры');
    },
    stretch(k:number,target:V3){
      if(!allowed)return;
      try{
        const {resize}=stretching(selection!,k,target);
        change(chosen.map(resize),'Размер обновлён');
      }catch(error){setNotice((error as Error).message);}
    },
    resize(scale:number,mirror?:Axis){
      if(!allowed)return;
      if(mirror){
        const plan=fieldGeometry(chosen,plane.axes,meshes).plan(true,'xyz'.indexOf(mirror),.5);
        change(plan.next,'Отражение');return;
      }
      const at=pivot(chosen,exact);
      change(chosen.map(c=>reshape(c,at,scale)),'Изменён масштаб');
    },
    selectAll(){tab('move');select(items.filter(c=>!c.hidden).map(c=>c.id));},
    remove(){if(allowed)change([],'Объекты удалены');},
    align(axis:Axis,index:number){
      if(!allowed)return;
      const next=plane===floor?align(chosen,axis,index,exact):
        fieldGeometry(chosen,plane.axes,meshes).plan(false,'xyz'.indexOf(axis),index/2).next;
      change(next,'Выровнено по '+axis.toUpperCase());
    },
    drop(){
      if(!allowed)return;
      if(plane===floor){
        change(chosen.map(c=>transform(c,{z:-extent(c,exact).z[0]})),'На плоскости XY');return;
      }
      const n=plane.axes[2];
      const moved=chosen.map(item=>{
        const min=support(item,n,meshes);
        if(!Number.isFinite(min))return item;
        const [x,y,z]=times(n,dot(n,plane.origin)-min);
        return transform(item,{x,y,z});
      });
      change(moved,'На рабочей плоскости');
    },
    reveal(id?:string){
      const show=(c:Item)=>c.hidden&&(!id||c.id===id);
      if(items.some(show))void props.run(()=>save(items.map(c=>show(c)?{...c,hidden:false}:c),[],id?'Фигура показана':'Показаны все объекты'));
    },
    lock(){if(chosen.length)change(chosen.map(c=>({...c,locked:!locked})),'Блокировка изменена');},
    hide(){if(allowed)void props.run(()=>save([...other,...chosen.map(c=>({...c,hidden:true}))],[],'Скрыто'));},
    transparent(){if(allowed)change(chosen.map(c=>({...c,transparent:!c.transparent})),'Прозрачность изменена');},
    paint(color:string){if(allowed)change(chosen.map(c=>paint(c,color)),'Цвет изменён');},
    kind(cut:boolean){
      if(!allowed||!chosen.some(c=>c.shape&&c.shape.cut!==cut))return;
      change(chosen.map(c=>c.shape?{...c,shape:{...c.shape,cut}}:c),cut?'Отверстие':'Тело');
    },
    combine(mode:Join){
      if(!one?.children||!allowed||one.pattern||one.mode===mode)return;
      change([{...one,mode}],'Тип группы изменён');
    },
    annotate(text:string){if(one&&allowed)change([{...one,note:text.trim()}],'Примечание сохранено');},
    rename(name:string){if(one&&allowed)change([{...one,name:name.trim()}],'Имя изменено');},
  };
}
export type Objects=ReturnType<typeof useObjects>;
