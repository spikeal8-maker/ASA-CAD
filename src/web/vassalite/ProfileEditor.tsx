import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {sharedBrowserSketchSolver as solver} from '../../browser/SharedBrowserSketchSolver';
import type {CadSketch,CadPoint2 as P} from '../../contracts/sketch';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {createCadUiActions} from '../CadUiAction';
import {Ghost} from '../sketchShapes/ShapeGhost';
import type {ShapeProps} from './ShapePanel';
import {profileLine,profileNodes} from './profileNodes';
import {RoundProfile} from './RoundProfile';
import './profileEditor.css';

type Props=ShapeProps&{sketch:CadSketch;close():void};
type Mesh=ReturnType<typeof profileNodes>;

export function ProfileEditor(props:Props){
  const {doc,sketch,close}=props;
  const dialog=useRef<HTMLDialogElement>(null);
  const [mesh,set]=useState<Mesh>(),[error,warn]=useState(''),[busy,wait]=useState(false);
  useLayoutEffect(()=>{
    const node=dialog.current!;node.showModal();
    return ()=>node.close();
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
    onCancel={e=>{e.preventDefault();if(!busy)close();}} onKeyDown={e=>e.stopPropagation()}>
    <header>{sketch.name} · Профиль<button type="button" aria-label="Закрыть профиль" disabled={busy} onClick={close}>×</button></header>
    {mesh&&<ProfileModes {...props} mesh={mesh} pending={busy} wait={wait}/>}
    {error&&<p role="alert">{error}</p>}
  </dialog>;
}

export type FormProps=Props&{mesh:Mesh;pending:boolean;wait(b:boolean):void};
function ProfileModes(props:FormProps){
  const {mesh:{axes,points,rounds}}=props;
  const [curves,useCurves]=useState(()=>!!rounds.length&&points.every((_,i)=>axes.every(axis=>axis.locked(i))));
  return <>
    {!!points.length&&!!rounds.length&&<div className="a3-profile-tabs">
      <button type="button" disabled={props.pending} aria-pressed={!curves} onClick={()=>useCurves(false)}>Вершины</button>
      <button type="button" disabled={props.pending} aria-pressed={curves} onClick={()=>useCurves(true)}>Дуги и окружности</button>
    </div>}
    {!!points.length&&<div hidden={curves}><ProfileForm {...props}/></div>}
    {!!rounds.length&&<div hidden={!curves}><RoundProfile {...props}/></div>}
  </>;
}

function ProfileForm({doc,app,mesh,sketch,close,pending,wait}:FormProps){
  const {points,lines,axes,drag,frame}=mesh;
  const [current,update]=useState(points),[at,pick]=useState(0),[error,warn]=useState('');
  const [basis,fit]=useState(points);
  const {view,span}=frame(basis);
  const [fields,fill]=useState(points[0].map(String));
  const hold=useRef<{id:number;start:P;point:P}|undefined>(undefined);
  const [initial]=useState(()=>JSON.stringify(sketch));
  const blocked=axes.every(axis=>axis.locked(at));
  const other=mesh.solved.entities.filter(e=>!profileLine(e)&&!e.data.construction);
  function choose(i:number){
    pick(i);fill(current[i].map(String));warn('');
  }
  const position=(e:React.PointerEvent<SVGSVGElement>):P=>{
    const m=e.currentTarget.getScreenCTM()!.inverse();
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m);
    return [p.x,-p.y];
  };
  const id='sketch.change';
  const [action]=createCadUiActions([{id,labelRu:'Применить',milestone:'U2',status:'implemented',backendCommand:id}],
    {[id]:{enabled:!pending&&current!==points&&app.getCommandAvailability(id).enabled,execute:async()=>{
      wait(true);warn('');
      try{
        const s=doc.sketches.find(s=>s.id===sketch.id);
        if(JSON.stringify(s)!==initial)throw Error('Эскиз изменился. Откройте его заново.');
        if(await commitPartEdit(app,doc,{id,payload:mesh.input(current)}))close();
        else throw Error('Документ изменился. Откройте профиль заново.');
      }catch(e){warn((e as Error).message);}finally{wait(false);}
    }}});
  return <form onSubmit={e=>{e.preventDefault();if(action.enabled)void action.execute();}}>
    <fieldset disabled={pending}>
      <svg viewBox={view} aria-label="Вершины профиля" onPointerDown={e=>{
        if(pending||!e.isPrimary||e.button!==0)return;
        const p=position(e),u=e.currentTarget.getScreenCTM()!.a;
        let found=-1,best=22/u;
        for(const [i,q] of current.entries()){
          const d=Math.hypot(p[0]-q[0],p[1]-q[1]);
          if(d<best){best=d;found=i;}
        }
        if(found<0)return;
        choose(found);e.currentTarget.setPointerCapture(e.pointerId);
        hold.current={id:e.pointerId,start:p,point:current[found]};
      }} onPointerMove={e=>{
        const active=hold.current;
        if(!active||active.id!==e.pointerId||blocked||pending)return;
        const p=position(e);
        const q=active.point.map((v,i)=>axes[i].locked(at)?v:+(v+p[i]-active.start[i]).toFixed(2)) as [number,number];
        update(drag(current,at,q));fill(q.map(String));warn('');
      }} onLostPointerCapture={()=>{hold.current=undefined;fit(current);}}>
        <Ghost edges={other} stroke="#8396a3"/>
        <Ghost edges={lines.map(({a,b})=>({type:'line',data:{from:current[a],to:current[b]}}))}/>
        {current.map(([x,y],i)=><circle key={i} data-vertex={i+1} cx={x} cy={-y} r={span*(i===at ? .025 : .017)}
          fill={i===at?'#e35921':axes.every(axis=>axis.locked(i))?'#a1aebc':'#1688c9'}/>)}
      </svg>
      <label>Вершина<select aria-label="Вершина" value={at} onChange={e=>choose(+e.target.value)}>
        {current.map(([x,y],i)=><option key={i} value={i}>{i+1} · {+x.toFixed(5)}, {+y.toFixed(5)}</option>)}
      </select></label>
      <div>{fields.map((value,i)=><label key={i}>{i?'Y':'X'}, мм
        <input aria-label={(i?'Y':'X')+' вершины'} type="number" step="any" min={-1e6} max={1e6} required
          disabled={axes[i].locked(at)} value={value} inputMode="decimal" onChange={e=>{
            const v=fields.slice();v[i]=e.target.value;fill(v);warn('');
            if(v.every(n=>n&&Number.isFinite(+n))){
              const next=drag(current,at,[+v[0],+v[1]]);
              update(next);fit(next);
            }
          }}/>
      </label>)}</div>
      <small>{blocked?'Вершина связана с другой геометрией. Измените источник в эскизе.':
        'Перетащите вершину или задайте координаты. Смежные отрезки изменятся вместе.'}</small>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    <footer><button type="button" disabled={pending} onClick={()=>{update(points);fit(points);pick(0);fill(points[0].map(String));warn('');}}>Сбросить</button>
      <button type="submit" data-command-id={id} disabled={!action.enabled}>{pending?'Перестроение…':action.label}</button></footer>
  </form>;
}
