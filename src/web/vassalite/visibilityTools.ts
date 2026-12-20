import type {Item} from '../../contracts/objects';

// Plain groups display their children. A multicolour group has no single
// colour to sample, and an opening displays a hatch instead of its paint.
function solidColor(item:Item):string|undefined {
  if(item.hidden||item.shape?.cut)return;
  if(!item.children||item.mode!=='group')return item.color.toLowerCase();
  let color:string|undefined;
  for(const child of item.children){
    if(child.hidden)continue;
    const next=solidColor(child);
    if(!next||(color&&color!==next))return;
    color=next;
  }
  return color;
}

/** Selections are transient. Each visibility change uses the same object
 * command and undo boundary as the inspector, retaining the model order. */
export function visibilityTools(items:Item[],chosen:Item[],allowed:boolean,choose:(ids:string[])=>void,
  commit:(items:Item[],selected:Item[],message:string)=>void){
  const selected=new Set(chosen);
  const visible=items.filter(item=>!item.hidden);
  const remaining=visible.filter(item=>!selected.has(item));
  const others=new Set(remaining.filter(item=>!item.locked));
  const sample=chosen.length===1&&!chosen[0].hidden?chosen[0]:undefined;
  const color=sample&&solidColor(sample);
  const peers=color?visible.filter(item=>solidColor(item)===color):[];
  const shape=sample?.shape;
  const similar=shape?visible.filter(item=>item.shape?.kind===shape.kind&&item.shape.cut===shape.cut):[];
  const canHide=allowed&&chosen.some(item=>!item.hidden);
  const canHideOthers=!!others.size&&chosen.some(item=>!item.hidden);
  const solids=new Set(chosen.filter(item=>!item.shape?.cut&&!item.hidden));
  const allTransparent=!!solids.size&&[...solids].every(item=>item.transparent);
  const canFade=allowed&&solids.size>0;
  function hide(targets:Set<Item>,keep:Item[]){
    commit(items.map(item=>targets.has(item)?{...item,hidden:true}:item),keep,'Скрыто фигур · '+targets.size);
  }
  return {
    canHide,canHideOthers,allTransparent,canFade,
    canInvert:!!visible.length,canSelectColor:peers.length>1,canSelectShape:similar.length>1,
    selectAll(){choose(visible.map(item=>item.id));},
    invert(){if(visible.length)choose(remaining.map(item=>item.id));},
    byColor(){if(peers.length>1)choose(peers.map(item=>item.id));},
    byShape(){if(similar.length>1)choose(similar.map(item=>item.id));},
    hide(){if(canHide)hide(new Set(chosen.filter(item=>!item.hidden)),[]);},
    hideOthers(){if(canHideOthers)hide(others,chosen.filter(item=>!item.hidden));},
    transparent(){
      if(!canFade)return;
      const next=items.map(item=>solids.has(item)?{...item,transparent:!allTransparent}:item);
      commit(next,chosen,'Прозрачность изменена');
    },
    reveal(id?:string){
      const show=(c:Item)=>c.hidden&&(!id||c.id===id);
      if(items.some(show))commit(items.map(c=>show(c)?{...c,hidden:false}:c),[],id?'Фигура показана':'Показаны все объекты');
    },
  };
}
