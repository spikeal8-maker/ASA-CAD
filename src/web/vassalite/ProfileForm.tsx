import {useRef,useState} from 'react';
import {SketchUnderlays} from '../construction/SketchUnderlays';
import type {FormProps} from './ProfileEditor';
import type {CadPoint2 as P} from '../../contracts/sketch';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {createCadUiActions} from '../CadUiAction';
import {Ghost} from '../sketchShapes/ShapeGhost';
import {profileLine} from './profileNodes';
import {ProfileCurves} from './ProfileCurves';

export function ProfileForm({doc,app,mesh,sketch,close,pending,wait}:FormProps){
  const {points,lines,axes,drag,frame,vertices,nets}=mesh;
  const [current,update]=useState(points),[at,pick]=useState(vertices[0]),[error,warn]=useState('');
  const [basis,fit]=useState(points);
  const {view,span}=frame([...mesh.bounds,...basis]);
  const [fields,fill]=useState(points[vertices[0]].map(String));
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
        for(const i of vertices){
          const q=current[i];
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
        <SketchUnderlays doc={doc} id={sketch.id}/>
        <Ghost edges={other} stroke="#8396a3"/>
        <ProfileCurves nets={nets} span={span}/>
        <Ghost edges={lines.map(({a,b})=>({type:'line',data:{from:current[a],to:current[b]}}))}/>
        {vertices.map((i,n)=><circle key={i} data-vertex={n+1} cx={current[i][0]} cy={-current[i][1]} r={span*(i===at ? .025 : .017)}
          fill={i===at?'#e35921':axes.every(axis=>axis.locked(i))?'#a1aebc':'#1688c9'}/>)}
      </svg>
      <label>Вершина<select aria-label="Вершина" value={at} onChange={e=>choose(+e.target.value)}>
        {vertices.map((i,n)=><option key={i} value={i}>{n+1} · {current[i].map(v=>+v.toFixed(5)).join(', ')}</option>)}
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
    <footer><button type="button" disabled={pending} onClick={()=>{update(points);fit(points);pick(vertices[0]);fill(points[vertices[0]].map(String));warn('');}}>Сбросить</button>
      <button type="submit" data-command-id={id} disabled={!action.enabled}>{pending?'Перестроение…':action.label}</button></footer>
  </form>;
}
