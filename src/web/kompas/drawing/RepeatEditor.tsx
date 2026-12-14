import type {RepeatFeature,RepeatAction} from '../../../contracts/drawingRepeats';
import type {CadDraftId} from '../../../contracts/ids';

export function RepeatEditor({features,order,run}:{features:RepeatFeature[];order:Map<CadDraftId,string>;run:(a:RepeatAction)=>void}){
  if(!features.length)return <p>Выберите «Массив по сетке» или «Круговой массив» в разделе «Правка». Включите связь с образцом. Скруглённые профили настраиваются отдельно в дереве чертежа.</p>;
  return <section className="kd-rel-track">{features.map(({copies,sources,layout:l},i)=>{
    const id=copies[0][0];
    const field=(k:string,t:string)=><label className="kd-rel-line">{t}
      <input type="number" step="any" name={k} required defaultValue={Number(l[k as keyof typeof l])}/></label>;
    return <form key={id+JSON.stringify(l)} onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      const n=(k:string)=>Number(f.get(k));
      run({op:'revise',id,layout:l.kind==='grid'?{kind:l.kind,x:n('x'),y:n('y'),nx:n('nx'),ny:n('ny')}:
        {kind:l.kind,ox:n('ox'),oy:n('oy'),sweep:n('sweep'),count:n('count')}});
    }}>
      <strong>{i+1}. {l.kind==='grid'?'Сетка':'Круговой массив'} · {copies.length+1} поз.</strong>
      <small>Образец · {sources.map(s=>order.get(s)).join(', ')}</small>
      {l.kind==='grid'?<>
        {field('nx','Столбцов')}{field('ny','Строк')}{field('x','Шаг X, мм')}{field('y','Шаг Y, мм')}
      </>:<>
        {field('ox','Центр X, мм')}{field('oy','Центр Y, мм')}{field('count','Всего позиций')}{field('sweep','Угол массива, °')}
      </>}
      <div className="kd-rel-line">
        <button type="submit" className="kd-rel-run">Перестроить массив</button>
        <button type="button" onClick={()=>run({op:'revise',id})}>Разорвать связь</button>
      </div>
    </form>;
  })}</section>;
}