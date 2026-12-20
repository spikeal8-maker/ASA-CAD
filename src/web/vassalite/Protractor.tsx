import type {Dial,Pixel} from './GripMotion';

export interface Rotation { dial:Dial; grab:Pixel; zero:number; angle:number; axis:number }
export function Protractor({dial,zero,angle,axis,open}:Rotation & {open(button:HTMLButtonElement):void}){
  const {center:[cx,cy],x:[a,b],y:[c,d]}=dial;
  const r=(zero+angle)*Math.PI/180;
  const dx=a*Math.cos(r)+c*Math.sin(r),dy=b*Math.cos(r)+d*Math.sin(r);
  const [ux,uy]=dial.shaft;
  const ink=['#bc302c','#12824a','#146fc5'][axis];
  const name='XYZ'[axis];
  const position='clamp(68px, '+cx+'px, 100% - 68px)';
  const level=Math.hypot(b,d);
  const l=zero*Math.PI/180;
  const lx=cx+(a*Math.cos(l)+c*Math.sin(l))*1.12;
  const ly=cy+(b*Math.cos(l)+d*Math.sin(l))*1.12;
  const labelY=axis===2?Math.max(dial.below,ly+12):Math.min(dial.above,ly-12);
  return <>
    <svg className="a3-dial" aria-hidden="true">
      <g transform={`matrix(${a/100} ${b/100} ${c/100} ${d/100} ${cx} ${cy}) rotate(${zero})`}>
        <circle r="100" fill="none" stroke="#1aa4c5" vectorEffect="non-scaling-stroke"/>
        <circle r="73" fill="none" stroke="#00a0d2" strokeWidth="18" opacity=".32"/>
        {[64,82].map(rad=><circle key={rad} r={rad} stroke="#21a1c0" vectorEffect="non-scaling-stroke"/>)}
        {Array.from({length:16},(_,i)=>
          <path key={i} d="M64 0H82" transform={'rotate('+i*22.5+')'} stroke="#279fbd" vectorEffect="non-scaling-stroke"/>)}
        {angle!==0&&<path d={`M95 0 A95 95 0 0 ${angle>0?1:0} ${95*Math.cos(angle*Math.PI/180)} ${95*Math.sin(angle*Math.PI/180)}`}
          stroke={ink} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>}
        <path d="M0 0H102" stroke="#637688" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"/>
      </g>
      <path d={'M'+[cx-ux,cy-uy]+'L'+[cx+ux,cy+uy]} stroke={ink} strokeWidth="1" opacity=".52" strokeDasharray="6 4"/>
      <path d={`M${cx} ${cy}l${dx} ${dy}`} stroke="#f77e41" strokeWidth="1.2"/>
      <circle cx={cx} cy={cy} r="3" fill="#263846"/>
      <circle cx={cx+dx} cy={cy+dy} r="4" fill="#f68b26"/>
    </svg>
    <span className="a3-axis" style={{left:position,top:'clamp(15px, '+(axis===2?Math.min(dial.above,cy-level-21):Math.max(dial.below,cy+level+21))+'px, 100% - 15px)'}}>
      <b style={{color:ink}}>Ось {name}</b> · плоскость {['YZ','XZ','XY'][axis]}
    </span>
    <button className="a3-degrees" aria-label={'Угол '+ 'XYZ'[axis]} style={{left:'clamp(33px, '+lx+'px, 100% - 33px)',top:'clamp(18px, '+labelY+'px, 100% - 18px)'}}
      onClick={e=>open(e.currentTarget)}>{angle}°</button>
  </>;
}
