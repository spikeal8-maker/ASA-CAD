import type { Block, Collection, Item } from '../../contracts/objects';
import { PatternEditor } from './PatternEditor';
import type { Objects } from './useObjects';
import { titleFor } from './catalog';

interface Props {
  group: Collection;
  o:Objects;
  edit(item:Block):void;
  disabled:boolean;
  back():void;
}

/** Edit a source solid or cutter, keeping the containing boolean and array nodes. */
export function GroupMembers({group,edit,disabled,back,o}:Props) {
  function member(item:Item,index:number) {
    const title=(index+1)+' · '+item.name;
    if(item.children)return <details key={item.id}>
      <summary>{title}</summary>
      <fieldset disabled={item.locked}>
        {item.pattern&&<PatternEditor o={o} group={item}/>}
        {item.children.slice(0,item.pattern?.stride).map(member)}
      </fieldset>
    </details>;
    return <button key={item.id} type="button" disabled={item.locked} onClick={()=>edit(item)}
      aria-label={'Изменить в группе · '+item.name}>
      <span>{title}</span>
      <small>{titleFor(item.shape)}{item.shape.cut?' · Отверстие':''}</small>
    </button>;
  }
  return <div className="a3-members">
    <button type="button" onClick={back}>← К группе</button>
    <p>{group.pattern?'Изменение образца обновит все копии':'Выберите фигуру для изменения'}</p>
    <fieldset disabled={disabled}>{group.children.slice(0,group.pattern?.stride).map(member)}</fieldset>
  </div>;
}
