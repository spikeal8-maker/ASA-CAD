import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {curvePath} from '../sketchShapes/CurvePath';
import type {CadPoint2 as P} from '../../contracts/sketch';
import type {Pose,TraceMode} from './TracePose';

type Props={
  href:string;aspect:number;pose:Pose;mode:TraceMode;smooth:boolean;closed:boolean;
  points:P[];marks:P[];anchor:Pose;disabled:boolean;
  add(p:P):void;move(index:number,p:P):void;place(p:Pose):void;closeLoop():void;
};
type Drag={id:number;type:string;at:P;before:Pose;pan:P;index:number};
const bounded=(x:number)=>Math.max(0,Math.min(x,1));
const zero:P=[0,0];

export function TraceStage(props:Props){
  const {href,aspect,pose,mode,smooth,closed,points,marks,disabled,anchor}=props;
  const [size,resize]=useState<P>([560,400]),[zoom,magnify]=useState(1),[pan,slide]=useState<P>(zero);
  const drag=useRef<Drag|undefined>(undefined),svg=useRef<SVGSVGElement>(null),group=useRef<SVGGElement>(null);
  useLayoutEffect(()=>{
    const node=svg.current!,observer=new ResizeObserver(()=>resize([node.clientWidth,node.clientHeight]));
    observer.observe(node);
    const stop=(e:TouchEvent)=>{if(e.cancelable)e.preventDefault();};
    node.addEventListener('touchstart',stop,{passive:false});
    return ()=>{observer.disconnect();node.removeEventListener('touchstart',stop);};
  },[]);
  const changeZoom=(q:number,offset:P=zero)=>{
    const next=Math.max(.15,Math.min(18,zoom*q));
    slide([offset[0]+(pan[0]-offset[0])*next/zoom,offset[1]+(pan[1]-offset[1])*next/zoom]);magnify(next);
  };
  useEffect(()=>{
    const node=svg.current!;
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();
      const b=node.getBoundingClientRect();
      changeZoom(e.deltaY>0?.83:1.2,[e.clientX-b.left-size[0]/2,e.clientY-b.top-size[1]/2]);
    };
    node.addEventListener('wheel',wheel,{passive:false});return ()=>node.removeEventListener('wheel',wheel);
  });
  const factor=zoom*Math.min(size[0],size[1]/aspect)*.78/anchor.width;
  const w=pose.width*factor,h=w*aspect;
  const cx=size[0]/2+pan[0]+(pose.center[0]-anchor.center[0])*factor,cy=size[1]/2+pan[1]-(pose.center[1]-anchor.center[1])*factor;
  const local=([u,v]:P):P=>[(u-.5)*w,(v-.5)*h];
  const coords=points.map(local),pins=marks.map(local);
  if(closed&&points.length>=3)coords.push(coords[0]);
  let path=coords.length?'M'+coords.join('L'):'';
  if(smooth&&points.length>=3&&points.length<=63){
    try{path=curvePath({points:coords,mode:'sketch.spline'},.05,1);}catch{path='';}
  }
  function position(e:React.PointerEvent){
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(group.current!.getScreenCTM()!.inverse());
    // SVG screen matrices are float32. Suppress sub-pixel round-off before
    // using the picked distance as a scale factor for the entire sketch.
    return [+(p.x/w+.5).toFixed(6),+(p.y/h+.5).toFixed(6)] as P;
  }
  function begin(e:React.PointerEvent<SVGSVGElement>){
    if(disabled||!e.isPrimary||e.button!==0||drag.current)return;
    const target=(e.target as SVGElement).dataset;
    const index=Number(target.knot);
    const type=mode==='pan'?'pan':mode==='position'?target.handle??'shift':
      Number.isInteger(index)&&(mode==='draw'||mode==='calibrate')?'knot':'add';
    const p=position(e);
    if(type==='add'&&p.some(x=>x<0||x>1))return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,type,at:[e.clientX,e.clientY],before:pose,pan,index};
  }
  function move(e:React.PointerEvent<SVGSVGElement>,finish=false){
    const d=drag.current;
    if(!d||e.pointerId!==d.id||disabled)return;
    const dx=e.clientX-d.at[0],dy=e.clientY-d.at[1];
    const {before,type,index}=d;
    if(finish)drag.current=undefined;
    if(type==='pan')return slide([d.pan[0]+dx,d.pan[1]+dy]);
    if(type==='shift')return props.place({...before,center:[before.center[0]+dx/factor,before.center[1]-dy/factor]});
    const b=e.currentTarget.getBoundingClientRect(),x=e.clientX-b.left-cx,y=e.clientY-b.top-cy;
    if(type==='rotate')return props.place({...before,angle:Math.round(-Math.atan2(x,-y)*1800/Math.PI)/10});
    if(type==='scale')return props.place({...before,width:Math.max(.01,Math.min(1e5,
      2*Math.hypot(x,y)/(factor*Math.hypot(1,aspect))))});
    const [u,v]=position(e),p:P=[bounded(u),bounded(v)];
    if(type==='add'){
      if(finish)props.add(p);
    }else if(type==='knot'){
      if(Math.hypot(dx,dy)>2)props.move(index,p);
      else if(finish&&index===0&&mode==='draw'&&points.length>=3)props.closeLoop();
    }
  }
  return <div className="trace-surface">
    <svg ref={svg} aria-label="Поле обводки" data-mode={mode} onPointerDown={begin}
      onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
      onLostPointerCapture={e=>{if(drag.current?.id===e.pointerId)drag.current=undefined;}}>
      <g ref={group} transform={'translate('+cx+' '+cy+') rotate('+-pose.angle+')'}>
        <rect x={-w/2} y={-h/2} width={w} height={h} fill="white" stroke="#90a5b8"/>
        <image x={-w/2} y={-h/2} href={href} width={w} height={h} preserveAspectRatio="none" opacity={pose.opacity/100}/>
        <path data-outline="" d={path} fill={closed?'#0084d315':'none'} stroke="#0079c1" strokeWidth="2.1" strokeLinejoin="round"/>
        {mode==='position'?<>
          <path d={'M0 '+(-h/2)+' v-19'} stroke="#0079c1"/>
          <circle data-handle="rotate" cy={-h/2-19} r={8}/>
          <rect data-handle="scale" x={w/2-7} y={h/2-7} width="14" height="14"/>
        </>:<>
          {mode==='calibrate'&&<polyline points={pins.join(' ')} stroke="#b6410b" fill="none" strokeWidth="2"/>}
          {(mode==='calibrate'?pins:points.map(local)).map(([x,y],i)=>
            <circle key={i} data-knot={i} cx={x} cy={y} r={i?4.5:6} fill={i?'#107ac1':'#ed650c'}/>)}
        </>}
      </g>
    </svg>
    <div className="trace-zoom">
      <button aria-label="Уменьшить рисунок на экране" onClick={()=>changeZoom(.72)}>−</button>
      <button title="Показать весь рисунок" onClick={()=>{
        const angle=pose.angle*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
        const fit=.85*Math.min(size[0]/(c*w+s*h),size[1]/(s*w+c*h));
        slide([-(pose.center[0]-anchor.center[0])*factor*fit,(pose.center[1]-anchor.center[1])*factor*fit]);magnify(zoom*fit);
      }}>Вписать</button>
      <button aria-label="Увеличить рисунок на экране" onClick={()=>changeZoom(1.4)}>+</button>
    </div>
  </div>;
}
