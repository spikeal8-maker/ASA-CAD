import type {Dial} from './GripMotion';

export interface Rotation { dial:Dial; zero:number; angle:number; axis:number }
export function Protractor({dial,zero,angle,axis,open}:Rotation & {open(button:HTMLButtonElement):void}){
  const {center:[cx,cy],x:[a,b],y:[c,d]}=dial;
  const r=(zero+angle)*Math.PI/180;
  const dx=a*Math.cos(r)+c*Math.sin(r),dy=b*Math.cos(r)+d*Math.sin(r);
  return <>
    <svg className="a3-dial" aria-hidden="true">
      <g transform={`matrix(${a/100} ${b/100} ${c/100} ${d/100} ${cx} ${cy}) rotate(${zero})`}>
        <circle r="100" fill="none" stroke="#13a9c6" vectorEffect="non-scaling-stroke"/>
        <circle r="77" fill="none" stroke="#29badd" strokeWidth="16" opacity=".62"/>
        {Array.from({length:64},(_,i)=>
          <path key={i} d={i%4?'M96 0H100':'M69 0H85M93 0H100'} transform={'rotate('+i*5.625+')'}
            stroke={i%4?'#63b3c7':'#0584a7'} vectorEffect="non-scaling-stroke"/>)}
        <path d="M0 0H102" stroke="#637688" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"/>
      </g>
      <path d={`M${cx} ${cy}l${dx} ${dy}`} stroke="#f68b26" strokeWidth="1.5"/>
      <circle cx={cx} cy={cy} r="3" fill="#263846"/>
      <circle cx={cx+dx} cy={cy+dy} r="4" fill="#f68b26"/>
    </svg>
    <button className="a3-degrees" aria-label={'Угол '+ 'XYZ'[axis]} style={{left:'clamp(33px, '+cx+'px, 100% - 33px)',top:'clamp(18px, '+(cy+Math.hypot(b,d)+25)+'px, 100% - 18px)'}}
      onClick={e=>open(e.currentTarget)}>{angle}°</button>
  </>;
}
