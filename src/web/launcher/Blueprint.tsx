/** Front view of the lesson flange, with pitch circle and axes. */
export function Blueprint({sample}:{sample?:'flange'|'slot'|'step'}){
  return <svg aria-hidden="true" viewBox={sample?'0 0 240 200':'0 0 330 265'} fill="none" stroke="currentColor"
    strokeWidth={sample?5:1.6} className="workshop-drawing">
    <g transform={sample?'translate(120 100)':'translate(154 130)'}>
      {sample==='step'?<>
        <path d="M-110 -18V-85H-62V-51H18V-18ZM48 -18V-51H65V-85H112V-18Z"/>
        <rect x="-110" y="12" width="128" height="74"/>
        <circle cx="-86" cy="50" r="8"/><circle cx="-23" cy="-35" r="9"/>
      </>:sample==='slot'?<>
        <rect x="-110" y="-55" width="220" height="110" rx="2"/>
        <rect x="-55" y="-13" width="110" height="26" rx="13"/>
        <circle cx="-82" r="8"/><circle cx="82" r="8"/>
      </>:<>
        <circle r="92"/><circle r="32"/>
        <circle r="69" strokeDasharray="15 4 2 4" opacity=".65" strokeWidth="1"/>
        {Array.from({length:6},(_,i)=><g key={i} transform={'rotate('+i*60+') translate(69 0)'}>
          <circle r="8"/>{!sample&&<path d="M0 -12V12M-12 0H12" strokeWidth=".7"/>}</g>)}
        {!sample&&<g strokeWidth=".9">
          <path d="M-116 0H116M0 -113V113" strokeDasharray="18 4 3 4"/>
          <path d="M-92 8V118M92 8V118M-92 111H92M25 -20L119 -92H167M8 31L95 81H157"/>
          <path d="M-92 111l9 -2v4ZM92 111l-9 -2v4Z" fill="currentColor"/>
          <g stroke="none" fill="currentColor" fontFamily="Consolas, monospace" fontSize="13">
            <text x="-13" y="106">120</text><text x="124" y="-97">Ø40</text><text x="104" y="76">6×Ø10</text>
          </g>
        </g>}
      </>}
    </g>
  </svg>;
}
