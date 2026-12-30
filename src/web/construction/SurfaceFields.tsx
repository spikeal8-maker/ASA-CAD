import {canSmooth,smoothValues,splineStep,toggleSmooth,variableSections,type SheetData} from '../../contracts/construction/parametric';
import {SurfaceStep} from './ShellActions';
import {bodySections} from '../../contracts/construction/sectionBody';
import {mix,path,Values,xyz,type Tool,type Geometry} from '../../contracts/construction/geometry';
import {curve} from '../../contracts/construction/sectionSpline';
import {caption,editedValues,history} from '../../contracts/construction/surfaceHistory';

export function surfaceFields(tool:string,def:Tool,sections:number):Tool{
  if(!(variableSections(tool)||bodySections(tool)&&sections>2)||!sections)return def;
  return {...def,fields:Array.from({length:sections},(_,i)=>path('Сечение '+(i+1),def.fields[i]?.[2]))};
}
type Props={tool:string;raw:string[];geometry?:Geometry;change(values:string[]):void;busy:boolean;other?:SheetData[]};
export function SurfaceFields({tool,raw,geometry,change,busy,other}:Props){
  const body=bodySections(tool);
  if(!canSmooth(tool)&&!body)return null;
  const smooth=smoothValues(tool,raw),variable=smooth&&variableSections(tool);
  const n=body?raw.length:raw.length-2,min=tool==='lofted'?2:3,g=geometry?.surface;
  const ops=smooth?history(raw):[];
  const toggle=variable&&n>min;
  const updateTolerance=(s:string)=>change([...raw.slice(0,-1),s]);
  function insert(){
    const f=new Values(raw),next=raw.slice();
    let value='';
    try{
      const left=f.list(n-2),right=f.list(n-1),a=curve(left),b=curve(right),size=Math.max(left.length,right.length);
      value=Array.from({length:size},(_,i)=>xyz(mix(a(i/(size-1)),b(i/(size-1)),.5))).join('; ');
    }catch{/* Leave the new field empty if a neighbour is unfinished. */}
    next.splice(n-1,0,value);
    change(next);
  }
  if(body)return <div className="construction-surface">
    <button type="button" onClick={insert} disabled={busy||n>=12}>+ Сечение</button>
    <small>От 2 до 12 плоских контуров. Начните с соответствующих углов, соблюдайте одинаковый обход. Число вершин может различаться.</small>
  </div>;
  return <div className="construction-surface">
    <label><input type="checkbox" checked={smooth} disabled={busy||toggle||!!ops.length||!!other}
      onChange={e=>change(toggleSmooth(tool,raw,e.target.checked))}/>Гладкая поверхность</label>
    {smooth&&<>
      {other&&<small>Грань сшитой оболочки. Для изменения общей кромки сначала расшейте поверхности.</small>}
      {variable&&<button type="button" onClick={insert} disabled={busy||n>=12}>+ Сечение</button>}
      {variable&&<small>Одинаковый обход сечений. Замкните профиль, повторив первую точку.{toggle&&' Для ломаной оставьте '+min+' сечения.'}</small>}
      {tool==='patch'&&<small>Четыре стороны по порядку, поровну точек на сторону. Углы укажите один раз.</small>}
      {tool==='fromCloud'&&<small>Высота Z по точкам XY. Для одной пары XY допустима одна высота.</small>}
      <label className="construction-tolerance">Допуск сетки, мм
        <input aria-label="Допуск сетки, мм" inputMode="decimal" value={raw.at(-1)} disabled={busy}
          onChange={e=>updateTolerance(e.target.value)}/>
      </label>
      {g&&<small data-surface-area={g.area} data-sag={g.maxSag} data-residual={g.maxResidual}>
        Площадь сетки ≈ {+g.area.toFixed(3)} мм² · {g.columns} × {g.rows} узлов.
        {' '}Отклонение в серединах рёбер до {+g.maxSag.toPrecision(3)} мм.
        {g.maxSag>g.tolerance&&<b> Достигнут предел разбиения. Указанный допуск превышен.</b>}
      </small>}
      {!!ops.length&&<details style={{width:'100%'}}><summary>Обработка поверхности ({ops.length})</summary>
        {ops.map((op,i)=><div className="construct-actions" key={ops.length+'-'+i}>
          <span>{caption(op)}</span>
          {op.kind!=='reverse'&&<input type="number" step="any" inputMode="decimal" disabled={busy} required
            aria-label={'Параметр обработки '+(i+1)+(op.kind==='parallelSheet'?', мм':', %')}
            defaultValue={op.kind==='parallelSheet'?op.amount:+(100*op.amount).toPrecision(13)}
            onChange={e=>{
              const input=e.currentTarget;
              input.setCustomValidity('');
              try{
                const amount=input.valueAsNumber/(op.kind==='parallelSheet'?1:100);
                change(editedValues(raw,ops.map((edit,j)=>j===i?{...op,amount}:edit)));
              }catch(err){
                input.setCustomValidity(err instanceof Error?err.message:'Проверьте значение');
              }
            }}/>}
          <button type="button" disabled={busy} aria-label={'Удалить обработку '+(i+1)}
            onClick={()=>change(editedValues(raw,ops.filter((_,k)=>k!==i)))}>×</button>
        </div>)}
      </details>}
      {g&&!other&&splineStep(tool)&&(ops.slice(0,-1).some(op=>op.kind==='parallelSheet')?
        <small>Для STEP выполните смещение последней операцией.</small>:<SurfaceStep key={raw.join(';')} tool={tool} values={raw}/>)}
    </>}
  </div>;
}

export function SectionTools({tool,raw,busy,change,i}:Omit<Props,'geometry'>&{i:number}){
  const body=bodySections(tool);
  if(!body&&(!variableSections(tool)||!smoothValues(tool,raw)))return null;
  const size=body?raw.length:raw.length-2,min=tool==='lofted'||body?2:3;
  const move=(j:number)=>{
    const next=[...raw];
    [next[i],next[j]]=[next[j],next[i]];
    change(next);
  };
  return <span className="section-tools">
    <button type="button" disabled={busy} title="Обратить обход" aria-label={'Обратить обход сечения '+(i+1)}
      onClick={()=>change(raw.map((s,k)=>k===i?s.split(/[;\n]/).reverse().join('; '):s))}>⇄</button>
    <button type="button" disabled={busy||i===0} title="Раньше" aria-label={'Выше сечение '+(i+1)} onClick={()=>move(i-1)}>↑</button>
    <button type="button" disabled={busy||i===size-1} title="Позже" aria-label={'Ниже сечение '+(i+1)} onClick={()=>move(i+1)}>↓</button>
    <button type="button" disabled={busy||size<=min} title="Удалить сечение" aria-label={'Удалить сечение '+(i+1)}
      onClick={()=>change(raw.filter((_,k)=>k!==i))}>×</button>
  </span>;
}
