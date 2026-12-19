import { useRef, useState, type PointerEvent } from 'react';
import { objectsOf, type Block, type Item, type Join } from '../../contracts/objects';
import { rigid, regenerate, replaceSource } from './spatialItems';
import { floor,dot,times,apply as toWorld, project, type Frame, compose, spin, identity, type V3, type Pattern } from '../../contracts/spatial';
import { align, bounds, mid, appearances, extent, fresh, join, measurements, paint, pivot, reshape, transform, type Axis, type Vector } from './arrange';
import type { Draft } from './Inspector';
import type { ShapeProps } from './ShapePanel';
import type { createPlacement } from './Placement';

export function useObjects(props:ShapeProps,tool:ReturnType<typeof createPlacement>,step:number,plane:Frame) {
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
    const root=replaceSource(one,d.edit,source=>{
      if(source.children)throw Error('Выберите фигуру');
      return {...source,...fields};
    });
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
  function rotate(x:number,y:number,z:number){
    if(!allowed)return;
    const b=bounds(chosen,exact);
    const center:V3=[mid(b.x),mid(b.y),mid(b.z)];
    const m=compose(spin(identity[2],z),compose(spin(identity[1],y),spin(identity[0],x)));
    change(chosen.map(c=>rigid(c,center,m,[0,0,0],false,x||y?undefined:z)),'Поворот применён');
  }

  type Drag={offset:(x:number,y:number)=>Vector|undefined;ids:string[];dx:number;dy:number;dz:number;pointer:number};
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
      live.current={offset,ids:retain?keys:[id],dx:0,dy:0,dz:0,pointer:e.pointerId};
    }
    const drag=live.current;
    if(!drag||drag.pointer!==e.pointerId)return;
    e.stopPropagation();
    if(e.type==='pointermove'){
      const at=drag.offset(e.clientX,e.clientY);
      if(!at)return;
      const snap=(n:number)=>step?Math.round(n/step)*step:n;
      [drag.dx,drag.dy,drag.dz]=toWorld(plane.axes,project(plane.axes,[at.x,at.y,at.z]).map(snap) as V3);
      tool.view.slide(drag.ids,drag.dx,drag.dy,drag.dz);
    }
    if(e.type==='pointerup'||e.type==='pointercancel'){
      live.current=undefined;
      tool.view.slide(drag.ids,0,0);
      if(e.type==='pointerup'&&!drag.dx&&!drag.dy&&!drag.dz){select(drag.ids);tab('move');open(true);}
      if(e.type==='pointerup'&&(drag.dx||drag.dy||drag.dz)){
        change(items.filter(c=>drag.ids.includes(c.id)).map(c=>transform(c,{x:drag.dx,y:drag.dy,z:drag.dz})),
          'Объекты перемещены',items.filter(c=>!drag.ids.includes(c.id)));
      }
    }
  }
  return {exact,page,tab,items,chosen,one,locked,allowed,colors,active,available,toggle,panel,open,multi,multiple,pick,
    apply,move,array,rotate,detach,copy,group,ungroup,pointer,
    clipboard:clip.length>0,
    copyTo(){if(chosen.length){copyTo(structuredClone(chosen));setNotice('Скопировано фигур · '+chosen.length);}},
    paste(){if(clip.length)change(clip.map(item=>({...transform(item,{x:10},0,undefined,true),locked:false,hidden:false})),
      'Вставлено',items);},
    dimension(index:number,n:number){
      if(!one?.shape||!allowed)return;
      const field=['width','length','height'][index];
      change([{...one,shape:{...one.shape,[field]:n}}],'Размер обновлён');
    },
    resize(scale:number,mirror?:'x'|'y'){
      if(!allowed)return;
      const at=pivot(chosen,exact);
      change(chosen.map(c=>reshape(c,at,scale,mirror)),mirror?'Отражение':'Изменён масштаб');
    },
    selectAll(){select(items.filter(c=>!c.hidden).map(c=>c.id));open(true);},
    remove(){if(allowed)change([],'Объекты удалены');},
    align(axis:Axis,index:number){if(allowed)change(align(chosen,axis,index,exact),'Выровнено по '+axis.toUpperCase());},
    drop(){
      if(!allowed)return;
      if(plane===floor){
        change(chosen.map(c=>transform(c,{z:-extent(c,exact).z[0]})),'На плоскости XY');return;
      }
      const n=plane.axes[2];
      const moved=chosen.map(item=>{
        let min=Infinity;
        for(const mesh of [...props.model?.meshes??[],...props.model?.objectTools??[]]){
          if(colors?.get(mesh.meshId)?.root!==item.id)continue;
          const p=mesh.positions;
          for(let k=0;k<p.length;k+=3)min=Math.min(min,n[0]*p[k]+n[1]*p[k+1]+n[2]*p[k+2]);
        }
        if(!Number.isFinite(min))return item;
        const [x,y,z]=times(n,dot(n,plane.origin)-min);
        return transform(item,{x,y,z});
      });
      change(moved,'На рабочей плоскости');
    },
    reveal(){void props.run(()=>save(items.map(c=>({...c,hidden:false})),[],'Показаны все объекты'));},
    lock(){if(chosen.length)change(chosen.map(c=>({...c,locked:!locked})),'Блокировка изменена');},
    hide(){if(allowed)void props.run(()=>save([...other,...chosen.map(c=>({...c,hidden:true}))],[],'Скрыто'));},
    transparent(){if(allowed)change(chosen.map(c=>({...c,transparent:!c.transparent})),'Прозрачность изменена');},
    paint(color:string){if(allowed)change(chosen.map(c=>paint(c,color)),'Цвет изменён');},
    kind(cut:boolean){
      if(!one?.shape||!allowed||one.shape.cut===cut)return;
      change([{...one,shape:{...one.shape,cut}}],cut?'Отверстие':'Тело');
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
