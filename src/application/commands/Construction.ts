import type {CadPartDocument} from '../../contracts/document';
import {createCadId,type CadStableReferenceId,type CadSketchId} from '../../contracts/ids';
import type {CadCommandResult} from '../../contracts/commands';
import {objectsOf,excludedOf} from '../../contracts/objects';
import {jointFields,plainSheet} from '../../contracts/construction/metalJoints';
import {sewChange,addShellSolid} from './ShellChange';
import {linkedShell} from '../../contracts/construction/bodyShell';
import {rewriteShell} from './LinkedShellBody';
import {shellMembers,shellTopology} from '../../contracts/construction/seam';
import {splitValues} from '../../contracts/construction/surfaceHistory';
import {smoothValues} from '../../contracts/construction/parametric';
import {Values} from '../../contracts/construction/geometry';
import {solidSource} from '../../contracts/construction/solids';
import {objectsFeature} from './ObjectsFeature';
import {meshSection} from './MeshSection';
import {updateAnchors} from './JointOrigin';
import {construct,makesBody,validateConstructions,type ConstructionChange} from '../../contracts/construction';

export function changeConstruction(part:CadPartDocument,change:ConstructionChange,
  verify?:import('../../contracts/runtime').CadRuntimeAdapter['validateShell']):CadCommandResult{
  const check=verify??(()=>{throw Error('Для проверки оболочки нужно ядро');});
  if(change.op==='meshSection')return meshSection(part,change,changeConstruction);
  if(change.op==='create'&&makesBody(change.tool)){
    if(part.units!=='mm')throw Error('Для построения тела нужна деталь в миллиметрах');
    const geometry=solidSource(construct(change.tool,change.values));
    geometry.shape.cut=change.tool.startsWith('cut');
    const construction={tool:change.tool,values:[...change.values]};
    const solid={...geometry,construction,id:createCadId('object'),name:change.name,color:['board','deriveBoard'].includes(change.tool)?'#247656':'#438fbe'};
    const source=objectsOf(part)??[];
    if(change.partner){
      const a=source.find(o=>o.id===change.target),b=source.find(o=>o.id===change.partner);
      if(change.tool!=='joinBend'||!a||!b||part.features.length!==1||part.stableReferences.length)
        throw Error('Для соединения нужны две независимые полки без последующих операций и опор.');
      const raw=new Values(change.values);
      const current=jointFields(a,b,raw.pos(3),raw.n(7));
      if(current.some((v,i)=>v!==change.values[i]))throw Error('Размеры листов изменились. Выберите полки заново.');
      // Do not lose the source recipes, positions or colors on save. The
      // existing restore-excluded-bodies command also recovers this pair.
      const objects=[...source.filter(o=>o!==a&&o!==b),{...solid,color:a.color}];
      return objectsFeature(part,{id:'feature.objects',payload:{objects,excluded:[...excludedOf(part),a,b]}});
    }
    if(geometry.shape.cut){
      const stock=source.find(o=>o.id===change.target)??(!change.target&&source.length===1?source[0]:null);
      if(!stock||stock.hidden||stock.locked||stock.shape?.cut)throw Error('Выберите исходное тело для выреза');
      const group={id:createCadId('object'),mode:'union' as const,name:change.name,color:stock.color,children:[stock,solid]};
      return objectsFeature(part,{id:'feature.objects',payload:{objects:source.map(o=>o===stock?group:o)}});
    }
    if(change.target){
      const stock=source.find(o=>o.id===change.target);
      if(!stock?.shape||stock.hidden||stock.locked||stock.shape.cut)throw Error('Выберите доступное исходное тело');
      if(stock.construction?.tool!==change.tool&&!(change.tool==='sheetCorner'&&plainSheet(stock))&&
        !['unbend','sheet','fold','hem','flange'].includes(change.tool))
        throw Error('Выберите тело, созданное этой операцией');
      const updated={...stock,...geometry,construction,name:change.name};
      return objectsFeature(part,{id:'feature.objects',payload:{objects:source.map(o=>o===stock?updated:o)}});
    }
    return objectsFeature(part,{id:'feature.objects',payload:{objects:[...source,solid]}});
  }
  const items=[...part.constructions??[]];
  const id=change.op==='create'?createCadId<CadStableReferenceId>('ref_datum'):change.op==='edit'?change.item.id:change.id;
  const index=items.findIndex(o=>o.id===id);
  if(change.op!=='create'&&index<0)throw Error('Построение больше не существует');
  const current=items[index];
  if(change.op==='unlinkShell')return rewriteShell(part,shellMembers(items,current));
  if(change.op==='shellSolid'){
    const shape=check(shellMembers(items,current),change.linked);
    if(change.linked&&!shape)throw Error('Для связи с оболочкой дождитесь загрузки ядра');
    return addShellSolid(part,current,change.body,shape||undefined);
  }
  if(change.op==='sewSurface'){
    if(current.shellMate&&linkedShell(part,shellMembers(items,current)))throw Error('Сначала отвяжите тело от оболочки');
    const linked=sewChange(items,change);
    validateConstructions({...part,constructions:items});
    if(linked.length)check(linked);
    part.constructions=items;
    return {ok:true,changed:true};
  }
  if(change.op==='splitSurface'){
    if(current.shellMate)throw Error('Сначала расшейте оболочку');
    if(current.hidden||!smoothValues(current.tool,current.values))throw Error('Выберите видимую гладкую поверхность');
    const [a,b]=splitValues(current.values,change.axis,change.parameter);
    const other=createCadId<CadStableReferenceId>('ref_datum');
    items[index]={...current,values:a};
    items.splice(index+1,0,{...current,id:other,name:current.name.slice(0,90)+' · 2',values:b});
    validateConstructions({...part,constructions:items});
    part.constructions=items;
    return {ok:true,changed:true,createdIds:[other]};
  }
  if(change.op==='sketch'){
    const frame=construct(current.tool,current.values).plane;
    if(!frame)throw Error('Построение не является плоскостью');
    const sketchId=createCadId<CadSketchId>('sketch');
    if(!part.stableReferences.some(r=>r.id===id)){
      part.stableReferences.push({id,semanticRole:'construction-plane',locator:{kind:'construction',centroid:frame.origin,axis:frame.normal,pos:frame.u}});
    }
    part.sketches.push({id:sketchId,support:id,name:'Эскиз '+(part.sketches.length+1)+' · '+current.name,
      entities:[],constraintIds:[],dimensionIds:[]});
    return {ok:true,changed:true,createdIds:[sketchId]};
  }
  if(change.op==='create'){
    if(change.sketchId&&!part.sketches.some(s=>s.id===change.sketchId))throw Error('Эскиз не найден');
    items.push({id,...change.link?{link:structuredClone(change.link)}:{},...change.sketchId?{sketchId:change.sketchId}:{},tool:change.tool,name:change.name,values:[...change.values]});
  }else if(change.op==='edit'){
    if(change.item.sketchId!==current.sketchId)throw Error('Нельзя перенести обозначение на другой эскиз');
    if(change.item.shellMate!==current.shellMate)throw Error('Используйте команду сшивки поверхностей');
    if(current.shellMate&&JSON.stringify(current.values)!==JSON.stringify(change.item.values)){
      const linked=[change.item,...shellMembers(items,current).slice(1)];
      shellTopology(linked,current);
      if(linkedShell(part,linked)){
        if(change.item.tool!==current.tool)throw Error('Нельзя изменить тип построения');
        const geometry=check(linked,true);
        if(!geometry)throw Error('Для обновления тела дождитесь загрузки ядра');
        items[index]=structuredClone(change.item);
        if(!!current.hidden!==!!change.item.hidden){
          for(const peer of linked.slice(1))items[items.indexOf(peer)]={...peer,hidden:!!change.item.hidden};
        }
        const draft={...part,constructions:items};
        validateConstructions(draft);
        const result=rewriteShell(draft,linked,geometry);
        Object.assign(part,draft);
        return result;
      }
      check(linked);
    }
    if(current.shellMate&&!!current.hidden!==!!change.item.hidden){
      for(const peer of shellMembers(items,current).slice(1))items[items.indexOf(peer)]={...peer,hidden:!!change.item.hidden};
    }
    if(change.item.tool!==current.tool)throw Error('Нельзя изменить тип построения');
    items[index]=structuredClone(change.item);
    if(JSON.stringify(items[index])===JSON.stringify(current))return {ok:true,changed:false};
  }else if(change.op==='delete'){
    if(part.features.some(f=>f.type==='extrude'&&f.parameters.endPlane===id))
      throw Error('На эту плоскость или точку опирается выдавливание');
    if(part.sketches.some(s=>s.support===id))throw Error('Плоскость служит опорой эскиза. Её можно скрыть');
    items.splice(index,1);
  }else throw Error('Неизвестное действие с построением');
  const stableReferences=change.op==='delete'?part.stableReferences.filter(r=>r.id!==id):part.stableReferences.map(r=>{
    if(r.id!==id||change.op!=='edit')return r;
    const frame=construct(change.item.tool,change.item.values).plane;
    if(!frame)throw Error('Для эскиза нужна плоскость');
    return {...r,locator:{kind:'construction',centroid:frame.origin,axis:frame.normal,pos:frame.u}};
  });
  validateConstructions({...part,constructions:items,stableReferences});
  const moved=current?.tool==='jointOrigin'&&(change.op==='edit'||change.op==='delete')?
    updateAnchors(part,current,change.op==='edit'?change.item:undefined):false;
  if(!moved)part.stableReferences=stableReferences;
  if(items.length)part.constructions=items;
  else delete part.constructions;
  return {ok:true,changed:true,...change.op==='create'?{createdIds:[id]}:{}};
}
