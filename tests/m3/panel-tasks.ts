import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {KOMPAS_TOOLSETS} from '../../src/web/kompas/kompasToolsets';
import {kompasModelingMenu} from '../../src/web/kompas/kompasModelingMenus';
import {nativeMap} from '../../src/web/fusion/liveActions';
import {sketchNativeActions} from '../../src/web/fusion/sketchCommands';
import {isSelectionTool,isSelectionEdit} from '../../src/web/fusion/SelectionIds';
import registry from '../../spec/ui/command-registry.v1.json';
import baseline from '../../spec/ui/panel-tasks.v1.json';

const implemented=new Set(registry.commands.filter(t=>t.status==='implemented').map(t=>t.id));
const base=baseline.commands as {key:string;label:string;location:string;native?:string;action?:string}[];
assert.equal(new Set(base.map(r=>r.key)).size,322);
const links=new Map<string,(string|null)[]>();
function record(label:string,id?:string|null){
  const key=label.replace(/(?:\.\.\.|…)$/,'');
  links.set(key,[...links.get(key)??[],id??null]);
}
for(const t of Object.values(KOMPAS_TOOLSETS))for(const p of t.panels){
  for(const item of [...p.cols,...p.x??[]].flat())record(item.label,item.id);
}
for(const m of kompasModelingMenu()){
  if(m==='-')continue;
  if(m.s){for(const c of m.s())if(c!=='-'&&!c.s)record(c.l,c.id);}
  else record(m.l,m.id);
}
function available(id:string|null){return id&&(implemented.has(id)||id==='system.importBodies');}
const resolved=base.map(row=>{
  if(row.native){
    const n=row.native;
    const action=row.location.startsWith('Эскиз /')?sketchNativeActions[n]:
      isSelectionTool(n)||isSelectionEdit(n)?n:nativeMap[n];
    const valid=action&&(available(action)||isSelectionTool(action)||isSelectionEdit(action));
    return {...row,action:valid?action:null};
  }
  const options=links.get(row.label)??[];
  const alias=options.find(id=>available(id)&&!(row.label==='Скругление'&&id!=='part.datum.corner')&&!(row.label==='Сплайн по точкам'&&id==='sketch.spline'));
  return {...row,action:alias??null,alternate:options};
});
for(const [prefix,n] of [['K',121],['F',201]] as const){
  const subset=resolved.filter(r=>r.key.startsWith(prefix));
  assert.equal(subset.length,n);
  const pending=subset.filter(t=>!t.action);
  console.log(prefix,subset.length-pending.length,'mapped,',pending.length,'pending');
  if(process.env.CAD_PANEL_REPORT)console.log(pending.map(r=>r.key+' '+r.label).join('\n'));
}
for(const [i,row] of base.entries()){
  assert.ok(row.action, row.key);
  assert.equal(resolved[i].action,row.action,'Потеряна привязка '+row.key+' '+row.label);
}
if(process.env.CAD_PANEL_REPORT)writeFileSync(process.env.CAD_PANEL_REPORT,JSON.stringify(resolved,null,2));
