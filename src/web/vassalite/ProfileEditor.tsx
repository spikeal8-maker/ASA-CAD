import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {sharedBrowserSketchSolver as solver} from '../../browser/SharedBrowserSketchSolver';
import type {CadSketch} from '../../contracts/sketch';
import type {ShapeProps} from './ShapePanel';
import {profileNodes} from './profileNodes';
import {ProfileForm} from './ProfileForm';
import {CurveControl} from './CurveControl';
import {RoundProfile} from './RoundProfile';
import './profileEditor.css';

type Props=Pick<ShapeProps,'app'|'doc'>&{sketch:CadSketch;entity?:string;close():void};
type Mesh=ReturnType<typeof profileNodes>;

export function ProfileEditor(props:Props){
  const [id,pick]=useState(props.sketch.id);
  const sketch=props.doc.sketches.find(s=>s.id===id)??props.sketch;
  return <SketchProfile {...props} key={sketch.id} sketch={sketch} pick={pick}/>;
}

function SketchProfile(props:Props&{pick(id:CadSketch['id']):void}){
  const {doc,sketch,close}=props;
  const dialog=useRef<HTMLDialogElement>(null);
  const [mesh,set]=useState<Mesh>(),[error,warn]=useState(''),[busy,wait]=useState(false);
  useLayoutEffect(()=>{
    const node=dialog.current!;node.showModal();
    // Keep the drag in Pointer Events. A synthetic fling from the SVG can
    // otherwise swallow the first tap on a control immediately afterwards.
    const drag=(event:TouchEvent)=>{
      if(event.target instanceof SVGElement&&event.cancelable)event.preventDefault();
    };
    node.addEventListener('touchstart',drag,{passive:false});
    return ()=>{node.removeEventListener('touchstart',drag);node.close();};
  },[]);
  useEffect(()=>{
    let live=true;
    async function build(){
      if(sketch.dimensionIds.length||sketch.constraintIds.length){
        await solver.init();
        if(!live)return;
        const r=solver.solve(doc,sketch.id);
        if(!r.ok||!r.converged)throw Error('Уточните ограничения в эскизе КОМПАС или Fusion');
        set(profileNodes(doc,{...sketch,entities:r.entities}));
      }else set(profileNodes(doc,sketch));
    }
    void build().catch(e=>{if(live)warn(e.message);});
    return ()=>{live=false;};
  },[doc,sketch]);
  return <dialog ref={dialog} className="a3-profile" aria-label="Правка профиля"
    onCancel={e=>{e.preventDefault();e.stopPropagation();if(!busy)close();}} onKeyDown={e=>e.stopPropagation()}>
    <header>{doc.sketches.length>1?<select aria-label="Эскиз профиля" value={sketch.id} disabled={busy}
      onChange={e=>props.pick(doc.sketches[e.target.selectedIndex].id)}>
      {doc.sketches.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select>:sketch.name} · Профиль<button type="button" aria-label="Закрыть профиль" disabled={busy} onClick={close}>×</button></header>
    {mesh&&<ProfileModes {...props} mesh={mesh} pending={busy} wait={wait}/>}
    {error&&<p role="alert">{error}</p>}
  </dialog>;
}

export type FormProps=Props&{mesh:Mesh;pending:boolean;wait(b:boolean):void};
function ProfileModes(props:FormProps){
  const {mesh:{axes,points,rounds,curves}}=props;
  const vertices=points.some((_,i)=>axes.some(axis=>!axis.locked(i)))||!curves.length&&points.length>0;
  const modes=[
    {label:curves.every(c=>c.mode==='sketch.ellipse')?'Эллипсы':'Сплайны и коники',visible:!!curves.length,Form:CurveControl},
    {label:'Вершины',visible:vertices,Form:ProfileForm},
    {label:'Дуги и окружности',visible:!!rounds.length,Form:RoundProfile}
  ].filter(m=>m.visible);
  const focus=rounds.some(e=>e.id===props.entity);
  const [active,pick]=useState(()=>focus||!curves.length&&rounds.length&&points.every((_,i)=>axes.every(axis=>axis.locked(i)))?
    modes.length-1:0);
  if(!modes.length)return <p role="alert">В этом эскизе нет доступных кривых или отрезков.</p>;
  return <>
    {modes.length>1&&<div className="a3-profile-tabs">
      {modes.map(({label},i)=><button key={label} type="button" disabled={props.pending}
        aria-pressed={i===active} onClick={()=>pick(i)}>{label}</button>)}
    </div>}
    {modes.map(({Form,label},i)=><div key={label} hidden={i!==active}><Form {...props}/></div>)}
  </>;
}
