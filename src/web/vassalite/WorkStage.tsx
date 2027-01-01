import {ConstructionView} from '../construction/ConstructionView';
import type {CadPartDocument} from '../../contracts/document';
import {SelectionMarks} from './SelectionMarks';
import {useWorkKeys} from './useWorkKeys';
import {Cruise} from './Cruise';
import {Coordinates} from './Coordinates';
import {FieldGuides} from './FieldGuides';
import {SelectionCard} from './SelectionCard';
import {Feedback} from './WorkspaceTools';
import {SelectionFrame} from './SelectionFrame';
import { FieldControls } from './Surface';
import { ResizeHandles } from './ResizeHandles';
import { CadViewport, type CadViewportViewCommand } from '../CadViewport';
import { ToolIcon, ViewTools } from './ToolIcon';
import type { useShapeTool } from './useShapeTool';
import './direct.css';
import './landscape.css';
import './fieldControls.css';

type Tool=ReturnType<typeof useShapeTool>;
interface StageProps {
  doc:CadPartDocument;
  tool:Tool;
  busy:boolean;
  message:string;
  viewCommand:CadViewportViewCommand;
  requestView(view:CadViewportViewCommand['view']):void;
}

function QuickTools({tool,busy}:Pick<StageProps,'tool'|'busy'>){
  const {objects:o,direct}=tool;
  if(direct.armed)return busy?null:<div className="a3-pickbar">
    <span>Укажите место</span>
    <button onClick={direct.settings} title="Задать размеры" aria-label="Задать размеры">
      <ToolIcon name="edit"/>Размеры
    </button>
    <button aria-label="Отменить размещение" title="Отмена · Esc" onClick={direct.cancel}><ToolIcon name="close"/></button>
  </div>;
  if(!o.active||!o.chosen.length)return null;
  return <SelectionCard wrap={tool.wrap.start} preview={tool.previewText} busy={busy} key={JSON.stringify(o.chosen.map(c=>c.id))} o={o} edit={()=>tool.edit()}/>;
}

export function WorkStage(props:StageProps){
  const {tool,busy}=props;
  const o=tool.objects;
  useWorkKeys(tool,busy,props.requestView);
  const armed=tool.direct.armed;
  const wrap=tool.wrap;
  const field=o.field&&!armed&&!tool.draft&&!tool.surface.selecting&&!tool.ruler.active&&!o.chosen.some(i=>i.hidden);
  const finish=armed||tool.direct.waiting.length?tool.direct.point:o.pointer;
  const pointer=tool.surface.selecting?tool.surface.place:tool.ruler.active?tool.ruler.measure:tool.draft?tool.place:
    armed||tool.direct.waiting.length?tool.direct.point:o.active?o.pointer:undefined;
  return (
    <section className="a3-stage" aria-label="Рабочая плоскость"
      data-placing={!!armed} onPointerDownCapture={e=>{
        if(wrap.active){wrap.point(e);return;}
        if(field&&e.button===0&&e.target instanceof HTMLCanvasElement){
          e.stopPropagation();o.reference(e.clientX,e.clientY);return;
        }
        pointer?.(e);
      }} onPointerMoveCapture={wrap.active?wrap.point:tool.surface.selecting||tool.ruler.active?undefined:pointer}
        onPointerUpCapture={finish} onPointerCancelCapture={finish} onLostPointerCapture={finish}
        onPointerLeave={tool.direct.leave}
        onClickCapture={e=>{if(((o.active&&!o.indivisible)||armed||wrap.active||tool.surface.selecting||tool.draft||tool.ruler.active)&&e.target instanceof HTMLCanvasElement)e.stopPropagation();}}>
      <CadViewport model={tool.scene} onBodySelect={o.indivisible?id=>{if(id&&!busy)o.switchView();}:o.active?undefined:id=>tool.inspect(!!id)} referencePlanes={['XY']} sceneTool={tool.attach} viewCommand={props.viewCommand} />
      {props.doc.constructions?.some(c=>!c.hidden&&c.tool==='canvas')&&
        <ConstructionView part={props.doc} model={tool.scene} revision={props.doc.constructions} imagesOnly/>}
      {tool.draft && !busy && <ResizeHandles grips={tool.grips} draft={tool.draft} modify={tool.modify} step={tool.step || .01}/>}
      {wrap.active?wrap.overlay:field&&o.page==='cruise'?<Cruise o={o} frame={tool.frame}/>:field?<FieldGuides key={o.page} o={o} frame={tool.frame}/>:!o.multi&&o.active&&o.allowed&&!tool.ruler.active&&!tool.surface.selecting&&!tool.draft&&
        !o.chosen.some(i=>i.hidden)&&<SelectionFrame key={JSON.stringify(o.chosen.map(c=>c.id))} o={o} frame={tool.frame} step={tool.step}/>}
      <div className="a3-marquee" ref={o.marquee} hidden/>
      {o.active&&o.multi&&!armed&&!field&&!tool.ruler.active&&!tool.surface.selecting&&!tool.draft&&<SelectionMarks o={o} frame={tool.frame}/>}
      {!o.multi&&!field&&!tool.ruler.active&&!tool.surface.selecting&&!tool.draft&&!o.panel&&
        <QuickTools tool={tool} busy={busy}/>}
      <Feedback value={props.message}/>
      {tool.ruler.overlay}
      {tool.ruler.datum&&o.active&&!field&&!tool.surface.selecting&&!tool.draft&&!armed&&
        <Coordinates o={o} datum={tool.ruler.datum} close={tool.ruler.clear}/>}
      <ViewTools cube={tool.cube} request={props.requestView}/>
      <FieldControls surface={tool.surface}>
      <label className="a3-snap"><svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
        <rect x="2" y="2" width="14" height="14" rx="2"/><path d="M7 2v14m4-14v14M2 7h14M2 11h14"/>
      </svg><span>Шаг привязки</span><select aria-label="Шаг сетки" value={tool.step} onChange={e=>tool.snap(Number(e.target.value))}>
        <option value={0}>Откл.</option>{[.1,.25,.5,1,2,5,10].map(n=><option key={n} value={n}>{n.toLocaleString("ru-RU",{minimumFractionDigits:1})} мм</option>)}
      </select></label>
      </FieldControls>
    </section>
  );
}
