import type { CadDrawingSheet } from '../../../contracts/document';
import type { DraftGeometry } from '../../../contracts/drafting';
import { paperSize } from './SheetFrame';

/** Fit the strokes independently of the size and position of their paper.
 * The thumbnail at the side still shows where these lines will land. */
export function ProjectionPreview({lines,sheet}:{lines:DraftGeometry[];sheet?:CadDrawingSheet}){
  let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity;
  for(const g of lines)for(const [x,y] of g.points){
    l=Math.min(l,x);r=Math.max(r,x);
    b=Math.min(b,y);t=Math.max(t,y);
  }
  const {width:w,height:h,scale:s}=paperSize(sheet);
  const pad=Math.max(r-l,t-b)/12||1;
  const stamp=sheet?.stamp.form==='2a'?15:55;
  return <figure className="kd-view-preview">
    <svg data-projection="" aria-label="Предпросмотр вида" viewBox={[l-pad,-t-pad,r-l+2*pad,t-b+2*pad].join(' ')}>
      <g transform="scale(1 -1)" fill="none" stroke="#1b3144" strokeLinejoin="round">
        {lines.map((g,i)=><polyline key={i} points={g.points.join(' ')} vectorEffect="non-scaling-stroke"
          strokeDasharray={g.style==='dashed'?'4 3':undefined} strokeWidth={g.style==='dashed'?1:1.75}/>)}
      </g>
    </svg>
    {sheet&&<figcaption>
      <svg viewBox={'0 0 '+w+' '+h} aria-label="Расположение на листе">
        <rect width={w} height={h} fill="#fff"/>
        <rect x={20} y={5} width={w-25} height={h-10} fill="none" stroke="#6692ad" vectorEffect="non-scaling-stroke"/>
        <rect x={w-190} y={h-5-stamp} width={185} height={stamp} fill="#e1eff9" stroke="#6692ad"/>
        <rect x={l*s} y={h-t*s} width={(r-l)*s} height={(t-b)*s} fill="#a2d9ff" stroke="#0075c4"
          strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
      </svg>
      На листе
    </figcaption>}
  </figure>;
}
