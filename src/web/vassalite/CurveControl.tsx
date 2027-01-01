import {useRef,useState} from 'react';
import {SketchUnderlays} from '../construction/SketchUnderlays';
import type {FormProps} from './ProfileEditor';
import type {CadPoint2 as P} from '../../contracts/sketch';
import type {ChangeInput} from '../../contracts/sketchChanges';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {curvePreview} from '../../application/CurveControlGeometry';
import {profileNets} from '../../application/ProfileNets';
import {closePoint} from '../../application/SampledControlGeometry';
import {createCadUiActions} from '../CadUiAction';
import {Ghost} from '../sketchShapes/ShapeGhost';
import {ProfileCurves} from './ProfileCurves';
import {minus,plus} from '../../application/SketchShapeMath';
import {roundBounds} from './roundEdit';
import {refreshSketchPatterns} from '../../contracts/sketchPatterns';

const names={'sketch.spline':'Сплайн по точкам','sketch.controlSpline':'Управляющий сплайн',
  'sketch.conic':'Коническая кривая','sketch.ellipse':'Эллипс'};
const ellipseLabels=['Центр','Конец полуоси','На эллипсе'];

export function CurveControl(props:FormProps){
  const [index,pick]=useState(()=>Math.max(0,props.mesh.curves.findIndex(c=>c.outputs[0]===props.entity)));
  return <ControlForm {...props} key={index} index={index} pick={pick}/>;
}

function ControlForm({index,pick,mesh,doc,app,pending,wait,sketch,close}:FormProps&{index:number;pick(i:number):void}){
  const {curves,solved,frame}=mesh;
  const c=curves[index],conic=c.mode==='sketch.conic',ellipse=c.mode==='sketch.ellipse';
  const [initial]=useState(()=>JSON.stringify(sketch));
  const [points,update]=useState(c.points),[at,select]=useState(2);
  const [values,fill]=useState(c.points[2].map(String)),[rho,change]=useState(String(c.size??''));
  const [basis,fit]=useState(points),[error,warn]=useState(''),[remove,erase]=useState(false);
  const hold=useRef<{id:number;start:P;point:P;frame:ReturnType<typeof frame>}|undefined>(undefined);
  const size=conic?Number(rho):undefined;
  const proposal=(()=>{
    try{
      const next=curvePreview({...solved,curves},c,points,size);
      const current=curves.map(other=>other===c?next.curve:next.adjacent.get(other)??other);
      const preview={...solved,entities:next.entities,curves:current};
      refreshSketchPatterns(preview);
      return {...next,entities:preview.entities,nets:profileNets(preview)};
    }catch(e){return {curve:c,nets:mesh.nets,entities:solved.entities,message:(e as Error).message};}
  })();
  const issue='message' in proposal?proposal.message:'';
  const {view,span}=hold.current?.frame??frame([...mesh.bounds,...basis,...(ellipse?roundBounds(proposal.entities):[])]);
  const linked=new Set('adjacent' in proposal?[...proposal.adjacent.values()].flatMap(o=>o.outputs):[]);
  const shown=issue?points:proposal.curve.points;
  const path=conic?[shown[0],shown[2],shown[1]]:ellipse?shown.slice(0,2):shown;
  const changed=shown.some((p,i)=>!closePoint(p,c.points[i]))||size!==c.size;
  const projected=!issue&&!closePoint(points[at],shown[at]);
  function choose(i:number){
    select(i);fill(shown[i].map(String));warn('');
  }
  const position=(e:React.PointerEvent<SVGSVGElement>):P=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    return [p.x,-p.y];
  };
  function edit(value:P){
    const next=ellipse&&at===0?points.map(p=>plus(p,minus(value,points[0]))):points.slice();
    next[at]=value;update(next);warn('');
    if(!hold.current)fit(next);
  }
  const id='sketch.change';
  const [action]=createCadUiActions([{id,labelRu:remove?'Удалить':c.exact?'Применить':'Сделать точной',milestone:'U2',status:'implemented',backendCommand:id}],
    {[id]:{enabled:!pending&&(remove||(changed||!c.exact)&&!issue)&&app.getCommandAvailability(id).enabled,execute:async()=>{
      wait(true);warn('');
      try{
        if(JSON.stringify(doc.sketches.find(s=>s.id===sketch.id))!==initial)throw Error('Эскиз изменился. Откройте его заново.');
        const payload:ChangeInput={mode:'sketch.stretch',sketchId:sketch.id,entityIds:c.outputs,values:{},picks:[],
          copy:false,anchor:c.points[0],curve:remove?{remove:true}:{points,size}};
        if(await commitPartEdit(app,doc,{id,payload}))close();
        else throw Error('Документ изменился. Откройте профиль заново.');
      }catch(e){warn((e as Error).message);}finally{wait(false);}
    }}});
  return <form data-curve-control onSubmit={e=>{e.preventDefault();if(action.enabled)void action.execute();}}>
    <fieldset disabled={pending}>
      <svg viewBox={view} aria-label="Управляющие точки кривой" onPointerDown={e=>{
        if(pending||remove||!e.isPrimary||e.button!==0)return;
        const p=position(e);
        let found=-1,best=22/e.currentTarget.getScreenCTM()!.a;
        for(const [i,q] of shown.entries()){
          const d=Math.hypot(p[0]-q[0],p[1]-q[1]);
          if(d<best){best=d;found=i;}
        }
        if(found<0)return;
        choose(found);e.currentTarget.setPointerCapture(e.pointerId);
        hold.current={id:e.pointerId,start:p,point:shown[found],frame:{view,span}};
      }} onPointerMove={e=>{
        const active=hold.current;
        if(!active||active.id!==e.pointerId||pending)return;
        const p=position(e);
        const q=active.point.map((v,i)=>+(v+p[i]-active.start[i]).toFixed(2)) as [number,number];
        edit(q);fill(q.map(String));
      }} onLostPointerCapture={()=>{
        hold.current=undefined;fit(shown);
        if(projected){update(shown);fill(shown[at].map(String));}
      }}>
        <SketchUnderlays doc={doc} id={sketch.id}/>
        <Ghost edges={proposal.entities.filter(e=>!proposal.nets.has(e.id)&&!e.data.construction)} stroke="#8396a3"/>
        {c.mode!=='sketch.spline'&&<polyline stroke="#7894ab" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"
          fill="none" points={path.map(([x,y])=>x+','+-y).join(' ')}/>}
        <ProfileCurves nets={proposal.nets} selected={c.outputs[0]} {...{linked,span,remove}}/>
        {shown.map(([x,y],i)=><circle key={i} data-pole={i+1} data-grip={i+1} cx={x} cy={-y} r={span*(i===at ? .025 : .017)}
          fill={i===at?'#e35921':'#1688c9'}/>)}
      </svg>
      {remove?<small>Удалить всю кривую вместе с внутренними связями?</small>:<>
        <div className="curve-pick"><label>Кривая<select aria-label="Кривая профиля" value={index} onChange={e=>pick(+e.target.value)}>
          {curves.map((item,i)=><option key={i} value={i}>{i+1} · {names[item.mode]}</option>)}
        </select></label>
        <label>Точка<select aria-label="Точка кривой" value={at} onChange={e=>choose(+e.target.value)}>
          {shown.map(([x,y],i)=><option key={i} value={i}>
            {ellipse?ellipseLabels[i]:[i+1,[+x.toFixed(5),+y.toFixed(5)].join(', ')].join(' · ')}
          </option>)}
        </select></label></div>
        <div className="curve-coords">{values.map((value,i)=><label key={i}>{i?'Y':'X'}, мм
          <input aria-label={(i?'Y':'X')+' точки кривой'} type="number" step="any" min={-1e6} max={1e6} required
            value={value} inputMode="decimal" onChange={e=>{
              const v=values.slice();v[i]=e.target.value;fill(v);warn('');
              if(v.every(n=>n&&Number.isFinite(+n)))edit([+v[0],+v[1]]);
            }}/>
        </label>)}
        {conic&&<label>Форма ρ<input aria-label="Коэффициент ρ" type="number" step="any" min={0} max={1}
          required inputMode="decimal" value={rho} onChange={e=>{change(e.target.value);warn('');}}/></label>}</div>
        {!c.exact&&<small>Показана точная форма. При применении вместо старых отрезков появится кривая. Объём и сопряжения могут измениться.</small>}
        <small>{projected?'С учётом касания будет применено ('+shown[at].map(v=>+v.toFixed(5)).join(', ')+') мм.':
          ellipse?'Центр перемещает эллипс целиком. Две другие точки задают форму.':
          proposal.curve.tangents?'Точки у стыка перемещаются вдоль касательных.':
          'Перетащите точку или задайте её координаты.'}</small>
      </>}
    </fieldset>
    {(error||!remove&&issue)&&<p role="alert">{error||issue}</p>}
    <footer><button type="button" disabled={pending} onClick={()=>{
      update(c.points);fit(c.points);select(2);fill(c.points[2].map(String));warn('');change(String(c.size??''));erase(false);
    }}>{remove?'Отмена':'Сбросить'}</button>
      {!remove&&!doc.features.some(f=>f.parameters.sketchId===sketch.id)&&
        <button type="button" disabled={pending} onClick={()=>erase(true)}>Удалить…</button>}
      <button type="submit" data-command-id={id} disabled={!action.enabled}>{pending?'Перестроение…':action.label}</button></footer>
  </form>;
}
