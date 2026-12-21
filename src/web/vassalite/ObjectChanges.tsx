import {remapWalls} from '../../contracts/WallLinks';
import {objectsOf,type Block,type Item} from '../../contracts/objects';
import type {Pattern} from '../../contracts/spatial';
import type {ShapeProps} from './ShapePanel';
import {fresh,join} from './arrange';
import {polygonName} from './catalog';
import {regenerate,replaceSource} from './spatialItems';
import type {Draft} from './Inspector';

/** One transaction for direct placement, a member edit or a batch of copies. */
export function objectChanges(props:ShapeProps,items:Item[],chosen:Item[],other:Item[],panel:boolean,allowed:boolean,
  done:(ids:string[],details:boolean)=>void){
  const {app,doc,busy,setNotice}=props;
  const one=chosen.length===1?chosen[0]:undefined;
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
    done(selected.map(item=>item.id),details&&!!selected.length);
    setNotice(message);
  }
  async function apply(d:Draft,fromForm=true){
    const fields={color:d.color,shape:d.value,z:d.z??0,name:d.name!.trim()};
    if(!d.edit){
      const latest=app.getDocument();
      if(latest.kind!=='part'||latest.documentId!==doc.documentId)throw Error('Документ изменился');
      const current=objectsOf(latest)??[];
      if(!fromForm)fields.name=fields.name.replace(/ \d+$/, ' '+(current.length+1));
      const item:Block={id:fresh(),...fields};
      await save([...current,item],[item],fromForm?item.name:'',false);
      return;
    }
    // The whole branch is one undo step. Reject stale drafts after undo or a lock change.
    if(!one||d.source!==JSON.stringify(one))throw Error('Выберите объект повторно');
    const root=replaceSource(one,d.edit,source=>{
      if(source.children)throw Error('Выберите фигуру');
      if(fields.name===source.name)fields.name=polygonName(fields.name,source.shape,fields.shape);
      return {...source,...fields};
    });
    await save(items.map(c=>c===one?root:c),[root],fields.name,fromForm&&panel);
  }
  function change(next:Item[],label:string,rest=other,source=chosen){
    if(busy)return;
    if(rest===items)remapWalls(source,next);
    // Keep an in-place edit in its original slot, including in the list and history.
    // Creation, removal and regrouping still change membership.
    const same=rest===other&&next.length===chosen.length&&next.every((c,i)=>c.id===chosen[i].id);
    const updates=same?new Map(next.map(c=>[c.id,c])):undefined;
    const result=updates?items.map(c=>updates.get(c.id)??c):[...rest,...next];
    void props.run(()=>save(result,next,label));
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
  return {save,apply,change,array,detach};
}
