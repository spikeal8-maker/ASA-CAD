import type { Block, Collection, Item } from '../../contracts/objects';
import { titleFor } from './catalog';

interface Props {
  group: Collection;
  edit(item:Block):void;
  disabled:boolean;
  back():void;
}

/** Edit a source solid or cutter, keeping the containing boolean and array nodes. */
export function GroupMembers({group,edit,disabled,back}:Props) {
  function member(item:Item,index:number) {
    const title=(index+1)+' · '+item.name;
    if(item.children)return <details key={item.id}>
      <summary>{title}</summary>
      <fieldset disabled={item.locked}>{item.children.map(member)}</fieldset>
    </details>;
    return <button key={item.id} type="button" disabled={item.locked} onClick={()=>edit(item)}
      aria-label={'Изменить в группе · '+item.name}>
      <span>{title}</span>
      <small>{titleFor(item.shape)}{item.shape.cut?' · Отверстие':''}</small>
    </button>;
  }
  return <div className="a3-members">
    <button type="button" onClick={back}>← К группе</button>
    <p>Выберите фигуру для изменения</p>
    <fieldset disabled={disabled}>{group.children.map(member)}</fieldset>
  </div>;
}
