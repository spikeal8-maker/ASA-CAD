import {useMemo,useRef,useState} from 'react';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {radiusOf,type RoundCurve} from '../../application/commands/StretchRoundProfile';
import {dist} from '../../application/SketchShapeMath';
import type {CadPoint2 as P} from '../../contracts/sketch';
import {createCadUiActions} from '../CadUiAction';
import {Ghost} from '../sketchShapes/ShapeGhost';
import {sketchArcGeometry} from '../viewport/SketchArcGeometry';
import {roundBounds,roundEdit,radiusGrip} from './roundEdit';
import {SketchUnderlays} from '../construction/SketchUnderlays';
import type {FormProps} from './ProfileEditor';
import {ProfileCurves} from './ProfileCurves';

type Pointer=React.PointerEvent<SVGSVGElement>;
type Drag={id:number;size:boolean;start:P;point:P;radius:number;frame:{span:number;view:string}};
const position=(e:Pointer):P=>{
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
  return [p.x,-p.y];
};
const labels=['Центр X','Центр Y','Радиус','Диаметр'];

export function RoundProfile({doc,app,mesh,sketch,entity,close,pending,wait}:FormProps){
  const {rounds,solved}=mesh;
  const [at,pick]=useState(()=>Math.max(0,rounds.findIndex(e=>e.id===entity))),[fields,fill]=useState<string[]>(),[error,warn]=useState('');
  const [initial]=useState(()=>JSON.stringify(sketch));
  const hold=useRef<Drag|undefined>(undefined);
  const source=rounds[at];
  const edit=useMemo(()=>roundEdit(doc,solved,source),[doc,solved,source]);
  const values=fields??edit.initial;
  const preview=edit.preview(values);
  const map=new Map(preview.entities.map(e=>[e.id,e]));
  const view=rounds.map(c=>map.get(c.id) as RoundCurve);
  const selected=view[at];
  const center=selected.data.center,grip=radiusGrip(selected);
  const edges=preview.entities.filter(e=>!e.data.construction&&e.id!==source.id&&!mesh.nets.has(e.id));
  const original=useMemo(()=>new Set(solved.entities),[solved]);
  const before=useMemo(()=>roundBounds(solved.entities),[solved]);
  const frame=hold.current?.frame??mesh.frame(preview.changed?[...before,...roundBounds(preview.entities)]:before);
  const {canMove,canSize,id}=edit;
  function choose(i:number){pick(i);fill(undefined);warn('');}
  function input(k:number,value:string){
    const next=values.slice();next[k]=value;
    if(k>1)next[5-k]=value?String(+value*(k===2?2:.5)):'';
    fill(next);warn('');
  }
  function begin(e:Pointer){
    if(pending||!e.isPrimary||e.button!==0)return;
    const start=position(e),margin=21/e.currentTarget.getScreenCTM()!.a;
    const da=canMove?dist(start,center):Infinity,db=canSize?dist(start,grip):Infinity;
    if(Math.min(da,db)>margin){
      const target=(e.target as SVGElement).dataset.curve;
      if(target!==undefined&&+target!==at)choose(+target);
      return;
    }
    hold.current={id:e.pointerId,size:db<da,start,point:center,radius:radiusOf(selected),frame};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:Pointer){
    const drag=hold.current;
    if(!drag||drag.id!==e.pointerId||pending)return;
    const p=position(e),{start,point}=drag;
    const round=(n:number)=>String(+n.toFixed(2));
    if(drag.size){
      const r=drag.radius+dist(point,p)-dist(point,start);
      input(2,round(Math.max(.01,Math.min(50000,r))));
    }else{
      fill([...point.map((v,i)=>round(v+p[i]-start[i])),...values.slice(2)]);warn('');
    }
  }
  const [action]=createCadUiActions([{id,labelRu:'Применить',milestone:'U2',status:'implemented',backendCommand:id}],
    {[id]:{enabled:!pending&&preview.changed&&app.getCommandAvailability(id).enabled,execute:async()=>{
      wait(true);warn('');
      try{
        if(JSON.stringify(doc.sketches.find(s=>s.id===sketch.id))!==initial)
          throw Error('Эскиз изменился. Откройте его заново.');
        if(await commitPartEdit(app,doc,edit.command(values)))close();
        else throw Error('Документ изменился. Откройте профиль заново.');
      }catch(e){warn((e as Error).message);}finally{wait(false);}
    }}});
  const help=edit.relations.reason??(!canSize||!canMove?'Связанные поля задаются параметрами эскиза.':
    'Перетащите синий центр или оранжевую точку радиуса.');
  return <form onSubmit={e=>{e.preventDefault();if(action.enabled)void action.execute();}}>
    <fieldset disabled={pending}>
      <svg viewBox={frame.view} aria-label="Размеры кривой" onPointerDown={begin} onPointerMove={move}
        onLostPointerCapture={()=>{hold.current=undefined;fill(values.slice());}}>
        <SketchUnderlays doc={doc} id={sketch.id}/>
        {preview.changed&&<g strokeDasharray="3 4">
          <Ghost edges={solved.entities.filter((e,i)=>!e.data.construction&&preview.entities[i]!==e&&!mesh.nets.has(e.id))} stroke="#b6c8d3"/>
        </g>}
        <Ghost edges={edges} stroke="#8396a3"/>
        <ProfileCurves nets={mesh.nets} span={frame.span}/>
        {preview.changed&&<Ghost edges={edges.filter(q=>!original.has(q))} stroke="#178674"/>}
        <Ghost edges={[selected]}/>
        <line x1={center[0]} y1={-center[1]} x2={grip[0]} y2={-grip[1]} stroke="#2785ba"
          strokeDasharray="4 3" vectorEffect="non-scaling-stroke"/>
        <g strokeWidth="18" stroke="transparent" fill="none">
          {view.map((curve,i)=>{
            if(i===at)return null;
            const {center:[x,y]}=curve.data;
            if(curve.type==='circle')return <circle key={i} data-curve={i} cx={x} cy={-y}
              r={radiusOf(curve)} vectorEffect="non-scaling-stroke"/>;
            const {center,radius,startAngle,endAngle}=curve.data;
            return <path key={i} data-curve={i} vectorEffect="non-scaling-stroke"
              d={sketchArcGeometry(center,radius,startAngle,endAngle)?.path}/>;
          })}
        </g>
        {[center,grip].map(([x,y],i)=><circle key={i} data-grip={i?'radius':'center'}
          cx={x} cy={-y} r={frame.span*.022} fill={!(i?canSize:canMove)?'#9daab4':i?'#dd571e':'#167ebf'}/>)}
      </svg>
      <label className="a3-round-label">Кривая<select value={at} onChange={e=>choose(+e.target.value)}>
        {view.map((c,i)=><option key={i} value={i}>
          {c.type==='circle'?'Окружность':'Дуга'} {i+1} · Ø{+(radiusOf(c)*2).toFixed(5)}
        </option>)}
      </select></label>
      {[[0,1],[2,3]].map(row=><div key={row[0]}>{row.map(i=><label key={i}>{labels[i]}, мм
        <input aria-label={labels[i]} type="number" step="any" min={i<2?-100000:.000001}
          max={i===2?50000:100000} required inputMode="decimal" disabled={!(i<2?canMove:canSize)}
          value={i<2&&edit.relations.followsCenter?+center[i].toFixed(6):values[i]} onChange={e=>input(i,e.target.value)}/>
      </label>)}</div>)}
      <small>{help}</small>
    </fieldset>
    {(error||preview.error)&&<p role="alert">{error||preview.error}</p>}
    <footer><button type="button" disabled={pending} onClick={()=>choose(at)}>Сбросить</button>
      <button type="submit" data-command-id={id} disabled={!action.enabled}>{pending?'Перестроение…':action.label}</button></footer>
  </form>;
}
