import type {HistoryMove,HistoryTransfer} from '../../contracts/featureHistory';

type Props={
  plans:{up:HistoryMove;down:HistoryMove};disabled:boolean;
  choose(move:Omit<HistoryTransfer,'featureId'>):void;
};

/** Expose only complete, reachable groups. Native select provides the same
 * keyboard navigation on desktop and a touch picker on mobile. */
export function MoveDestination({plans,disabled,choose}:Props){
  const above=plans.up.ok?plans.up.destinations:[];
  const below=plans.down.ok?plans.down.destinations:[];
  if(above.length<2&&below.length<2)return null;
  const targets=[
    ...above.slice().reverse().map(t=>({...t,op:'up' as const})),
    ...below.map(t=>({...t,op:'down' as const})),
  ];
  return <label className="step-destination">
    <span>Перенести</span>
    <select aria-label="Место в истории" value="" disabled={disabled} onChange={event=>{
      const target=targets.find(t=>t.id===event.currentTarget.value);
      if(target)choose({op:target.op,targetId:target.id});
    }}>
      <option disabled value="">Выберите место в истории</option>
      {targets.map(({id,start,stop,name,op})=><option key={id} value={id}>
        {op==='up'?'Перед':'После'} · {start+1}{start===stop?'':'–'+(stop+1)} · {name}
      </option>)}
    </select>
  </label>;
}
