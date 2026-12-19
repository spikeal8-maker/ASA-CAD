import {Feedback} from './WorkspaceTools';
import {SelectionFrame} from './SelectionFrame';
import { FieldControls } from './Surface';
import { ResizeHandles } from './ResizeHandles';
import { CadViewport, type CadViewportViewCommand } from '../CadViewport';
import { ToolIcon, ViewTools } from './ToolIcon';
import type { useShapeTool } from './useShapeTool';
import './direct.css';
import './landscape.css';

type Tool=ReturnType<typeof useShapeTool>;
interface StageProps {
  tool:Tool;
  busy:boolean;
  message:string;
  viewCommand:CadViewportViewCommand;
  requestView(view:CadViewportViewCommand['view']):void;
}

function QuickTools({tool}:{tool:Tool}){
  const {objects:o,direct}=tool;
  if(direct.armed)return <div className="a3-pickbar">
    <span>Укажите место</span>
    <button onClick={direct.settings} title="Задать размеры" aria-label="Задать размеры">
      <ToolIcon name="edit"/>Размеры
    </button>
    <button aria-label="Отменить размещение" title="Отмена · Esc" onClick={direct.cancel}><ToolIcon name="close"/></button>
  </div>;
  if(!o.active||!o.chosen.length)return null;
  return <div className="a3-pickbar">
    <button title="Свойства выделения" aria-label="Свойства выделения" onClick={()=>o.open(true)}>
      {o.one?<i className={o.one.shape?.cut?'a3-stripe':''} style={{backgroundColor:o.one.color}}/>:o.chosen.length}
      <ToolIcon name="list"/>
    </button>
    {o.locked?<button aria-label="Разблокировать выделение" onClick={o.lock}><ToolIcon name="lock"/></button>:<>
      {o.one&&<button aria-label="Править на поле" title="Изменить размер или цвет" onClick={()=>tool.edit()}><ToolIcon name="edit"/></button>}
      {o.chosen.length>1&&<button aria-label="Объединить в группу" title="Сгруппировать" onClick={()=>o.group('group')}><ToolIcon name="group"/></button>}
      <button aria-label="Копия выделения" title="Дублировать" onClick={()=>o.copy()}><ToolIcon name="duplicate"/></button>
      <button aria-label="Удалить выделение" title="Удалить" onClick={o.remove}><ToolIcon name="trash"/></button>
    </>}
  </div>;
}

export function WorkStage(props:StageProps){
  const {tool,busy}=props;
  const o=tool.objects;
  const armed=tool.direct.armed;
  const finish=armed||tool.direct.waiting.length?tool.direct.point:o.pointer;
  const pointer=tool.surface.selecting?tool.surface.place:tool.ruler.active?tool.ruler.measure:tool.draft?tool.place:
    armed||tool.direct.waiting.length?tool.direct.point:o.active?o.pointer:undefined;
  return (
    <section className="a3-stage" aria-label="Рабочая плоскость"
      data-placing={!!armed} onPointerDownCapture={pointer} onPointerMoveCapture={tool.surface.selecting||tool.ruler.active?undefined:pointer}
        onPointerUpCapture={finish} onPointerCancelCapture={finish} onLostPointerCapture={finish}
        onPointerLeave={tool.direct.leave}
        onClickCapture={e=>{if((o.active || tool.draft || tool.ruler.active) && e.target instanceof HTMLCanvasElement)e.stopPropagation();}}>
      <CadViewport model={tool.scene} onBodySelect={o.active?undefined:id=>tool.inspect(!!id)} referencePlanes={['XY']} sceneTool={tool.attach} viewCommand={props.viewCommand} />
      {tool.draft && !busy && <ResizeHandles grips={tool.grips} draft={tool.draft} modify={tool.modify} step={tool.step || .01}/>}
      {o.active&&o.allowed&&!tool.ruler.active&&!tool.surface.selecting&&!tool.draft&&
        !o.chosen.some(i=>i.hidden)&&<SelectionFrame key={JSON.stringify(o.chosen.map(c=>c.id))} o={o} frame={tool.frame} step={tool.step}/>}
      <div className="a3-marquee" ref={o.marquee} hidden/>
      {!busy&&!tool.ruler.active&&!tool.surface.selecting&&!tool.draft&&!o.panel&&
        <QuickTools tool={tool}/>}
      <Feedback value={props.message}/>
      {tool.ruler.overlay}
      <ViewTools cube={tool.cube} request={props.requestView}/>
      <FieldControls surface={tool.surface}/>
      <label className="a3-snap"><span>Сетка шаговой привязки</span><select aria-label="Шаг сетки" value={tool.step} onChange={e=>tool.snap(Number(e.target.value))}>
        <option value={0}>Откл.</option>{[.1,.25,.5,1,2,5,10].map(n=><option key={n} value={n}>{n.toLocaleString("ru-RU",{minimumFractionDigits:1})} мм</option>)}
      </select></label>
    </section>
  );
}
