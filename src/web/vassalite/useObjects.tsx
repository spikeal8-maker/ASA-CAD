import { useRef, useState, type PointerEvent } from 'react';
import { objectsOf, type Block, type Item, type Join } from '../../contracts/objects';
import { align, appearances, extent, fresh, join, measurements, paint, pivot, reshape, transform, type Axis, type Vector } from './arrange';
import type { Draft } from './Inspector';
import type { ShapeProps } from './ShapePanel';
import type { createPlacement } from './Placement';

export function useObjects(props:ShapeProps,tool:ReturnType<typeof createPlacement>,step:number) {
  const {doc,app,busy,setNotice}=props;
  const [clip,copyTo]=useState<Item[]>([]);
  const [page,tab]=useState('move');
  const [wanted,toggle]=useState(!doc.sketches.length&&!doc.features.length);
  const [keys,select]=useState<string[]>([]);
  const [multi,multiple]=useState(false);
  const [panel,open]=useState(false);
  const nodes=objectsOf(doc);
  const available=app.getCommandAvailability('feature.objects').enabled;
  const active=available&&(nodes!==undefined||wanted);
  const items=nodes??[];
  const chosen=items.filter(item=>keys.includes(item.id));
  const one=chosen.length===1?chosen[0]:undefined;
  const locked=chosen.some(c=>c.locked);
  const exact=measurements(props.model);
  const colors=active?appearances(items,keys):undefined;
  const other=items.filter(c=>!keys.includes(c.id));
  const allowed=!!chosen.length&&!locked&&!busy;

  function pick(id?:string,add=false) {
    tab('move');
    if(!id){select([]);open(false);return;}
    const next=add||multi?keys.includes(id)?keys.filter(k=>k!==id):[...keys,id]:[id];
    select(next);open(next.length>0);
  }
  async function save(objects:Item[],selected:Item[],message:string){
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
    select(selected.map(item=>item.id));open(!!selected.length);toggle(true);
    setNotice(message);
  }
  async function apply(d:Draft){
    const fields={color:d.color,shape:d.value,z:d.z??0,name:d.name!.trim()};
    if(!d.edit){
      const item:Block={id:fresh(),...fields};
      await save([...items,item],[item],item.name);
      return;
    }
    // The whole branch is one undo step. Reject stale drafts after undo or a lock change.
    if(!one||d.source!==JSON.stringify(one))throw Error('Выберите объект повторно');
    let found=false;
    function update(item:Item):Item {
      if(item.locked)return item;
      if(item.children)return {...item,children:item.children.map(update)};
      if(item.id!==d.edit)return item;
      found=true;
      return {...item,...fields};
    }
    const root=update(one);
    if(!found)throw Error('Фигура недоступна для изменения');
    await save(items.map(c=>c===one?root:c),[root],fields.name);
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
  function array(count:number,delta:Vector,origin?:{x:number;y:number}){
    if(!allowed||!Number.isInteger(count)||count<2||count>64)return;
    if(!origin&&!delta.x&&!delta.y&&!delta.z){setNotice('Задайте ненулевой шаг массива');return;}
    const copies=[...chosen];
    for(let i=1;i<count;i++){
      const offset=origin?{}:{x:i*delta.x,y:i*delta.y,z:i*delta.z};
      copies.push(...chosen.map(c=>transform(c,offset,origin?360*i/count:0,origin,true)));
    }
    change([join(copies,'group',(origin?'По кругу':'Массив')+' × '+count)],'Массив создан');
  }

  type Drag={offset:(x:number,y:number)=>{x:number;y:number}|undefined;ids:string[];dx:number;dy:number;pointer:number};
  const live=useRef<Drag|undefined>(undefined);
  function pointer(e:PointerEvent){
    if(busy||!active||!e.isPrimary||!(e.target instanceof HTMLCanvasElement))return;
    if(e.type==='pointerdown'){
      if(e.button!==0)return;
      const hit=tool.view.select(e.clientX,e.clientY);
      if(!hit){if(!multi)pick();return;}
      const {id,offset}=hit;
      e.stopPropagation();
      const add=e.shiftKey||e.ctrlKey||e.metaKey;
      const retain=keys.includes(id)&&!multi&&!add;
      if(multi||add||items.find(c=>c.id===id)?.locked||(retain&&locked)){pick(id,add);return;}
      e.target.setPointerCapture(e.pointerId);
      live.current={offset,ids:retain?keys:[id],dx:0,dy:0,pointer:e.pointerId};
    }
    const drag=live.current;
    if(!drag||drag.pointer!==e.pointerId)return;
    e.stopPropagation();
    if(e.type==='pointermove'){
      const at=drag.offset(e.clientX,e.clientY);
      if(!at)return;
      const snap=(n:number)=>step?Math.round(n/step)*step:n;
      drag.dx=snap(at.x);drag.dy=snap(at.y);
      tool.view.slide(drag.ids,drag.dx,drag.dy);
    }
    if(e.type==='pointerup'||e.type==='pointercancel'){
      live.current=undefined;
      tool.view.slide(drag.ids,0,0);
      if(e.type==='pointerup'&&!drag.dx&&!drag.dy){select(drag.ids);tab('move');open(true);}
      if(e.type==='pointerup'&&(drag.dx||drag.dy)){
        change(items.filter(c=>drag.ids.includes(c.id)).map(c=>transform(c,{x:drag.dx,y:drag.dy})),
          'Объекты перемещены',items.filter(c=>!drag.ids.includes(c.id)));
      }
    }
  }
  return {exact,page,tab,items,chosen,one,locked,allowed,colors,active,available,toggle,panel,open,multi,multiple,pick,
    apply,move,array,copy,group,ungroup,pointer,
    clipboard:clip.length>0,
    copyTo(){if(chosen.length){copyTo(structuredClone(chosen));setNotice('Скопировано фигур · '+chosen.length);}},
    paste(){if(clip.length)change(clip.map(item=>({...transform(item,{x:10},0,undefined,true),locked:false,hidden:false})),
      'Вставлено',items);},
    resize(scale:number,mirror?:'x'|'y'){
      if(!allowed)return;
      const at=pivot(chosen,exact);
      change(chosen.map(c=>reshape(c,at,scale,mirror)),mirror?'Отражение':'Изменён масштаб');
    },
    selectAll(){select(items.filter(c=>!c.hidden).map(c=>c.id));open(true);},
    remove(){if(allowed)change([],'Объекты удалены');},
    align(axis:Axis,index:number){if(allowed)change(align(chosen,axis,index,exact),'Выровнено по '+axis.toUpperCase());},
    drop(){if(allowed)change(chosen.map(c=>transform(c,{z:-extent(c,exact).z[0]})),'На плоскости XY');},
    reveal(){void props.run(()=>save(items.map(c=>({...c,hidden:false})),[],'Показаны все объекты'));},
    lock(){if(chosen.length)change(chosen.map(c=>({...c,locked:!locked})),'Блокировка изменена');},
    hide(){if(allowed)void props.run(()=>save([...other,...chosen.map(c=>({...c,hidden:true}))],[],'Скрыто'));},
    transparent(){if(allowed)change(chosen.map(c=>({...c,transparent:!c.transparent})),'Прозрачность изменена');},
    paint(color:string){if(allowed)change(chosen.map(c=>paint(c,color)),'Цвет изменён');},
    rename(name:string){if(one&&allowed)change([{...one,name:name.trim()}],'Имя изменено');},
  };
}
export type Objects=ReturnType<typeof useObjects>;
