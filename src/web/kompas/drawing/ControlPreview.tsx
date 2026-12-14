import type {Point} from '../../../contracts/drafting';
import type {CurvePlan} from '../../../contracts/curvePlan';

export function controlPreview(p:CurvePlan,full:Point[],visible:Point[][]){
  const points=[...p.controls,...full];
  const xs=points.map(q=>q[0]),ys=points.map(q=>q[1]);
  const x=Math.min(...xs),y=Math.max(...ys);
  const w=Math.max(...xs)-x,h=y-Math.min(...ys);
  const scale=Math.min(286/Math.max(w,.01),150/Math.max(h,.01));
  const xy=([u,v]:Point)=>[160+(u-x-w/2)*scale,92+(y-v-h/2)*scale];
  const path=(pts:Point[])=>'M'+pts.map(xy).join('L');
  return <svg className="kd-control-preview" viewBox="0 0 320 184" aria-label="Контрольные точки кривой">
    <path d={path(full)} fill="none" stroke="#99a9b5" strokeWidth="1.5" strokeDasharray="5 3"/>
    <path d={path(p.controls)} fill="none" stroke="#879aac" strokeWidth="1" strokeDasharray="2 3"/>
    <path d={visible.map(path).join('')} fill="none" stroke="#0a63ab" strokeWidth="2.4"/>
    {p.controls.map((pt,i)=>{
      const [cx,cy]=xy(pt);
      const locked=p.rules?.some(r=>r.kind==='fixed'&&r.a===i);
      return <g key={i} role="button" tabIndex={0} aria-label={'К точке '+(i+1)}
        onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.currentTarget.dispatchEvent(new MouseEvent('click',{bubbles:true}));}}}
        onClick={e=>{
          const el=e.currentTarget.closest('.kd-rel-grid')?.querySelector<HTMLInputElement>('[aria-label="Точка '+(i+1)+' X"]');
          el?.focus();el?.select();el?.scrollIntoView({block:'center'});
        }}>
        <circle cx={cx} cy={cy} r="12" fill="transparent"/>
        <circle cx={cx} cy={cy} r="8" fill={locked?'#364858':'#fff'} stroke="#16619a"/>
        <text x={cx} y={cy+4} textAnchor="middle" fill={locked?'white':'#16476b'} fontSize="12">{i+1}</text>
      </g>;
    })}
    {[p.clip,p.secondClip].map((c,i)=>{
      if(!c)return null;
      const part=visible[i]??visible[0];
      const [cx,cy]=xy(c.start?part[0]:part.at(-1)!);
      return <circle key={i} cx={cx} cy={cy} r="4" fill="#d55c10" stroke="white" pointerEvents="none"/>;
    })}
  </svg>;
}
