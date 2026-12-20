import type { ExtrudeOperationController } from './useExtrudeOperationController';
import './extrude-profile.css';

function support(value:string|null) {
  return value==='XY'||value==='XZ'||value==='YZ' ? value : value ? 'Грань' : '';
}

/** Keep the selected sketch name and its support visible even when the native picker is closed. */
export function ExtrudeProfilePicker({e,locked=false}:{e:ExtrudeOperationController;locked?:boolean}) {
  const editable=!locked && e.profiles.some(s=>s.id!==e.profileId && s.entities.length);
  const plane=support(e.profileSupport);
  return <span className="extrude-profile" title={[e.profileName,plane].filter(Boolean).join(' · ')}>
    <span className="extrude-profile-name" data-profile-id={e.profileId??''}>{e.profileName||'Не выбран'}</span>
    {plane && <span className="extrude-support">{plane}</span>}
    {editable && <>
      <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5" stroke="currentColor" strokeWidth="1.5" fill="none"/></svg>
      <select aria-label="Эскиз" value={e.profileId??''} onChange={event=>e.selectProfile(event.currentTarget.value)}
        onKeyDown={event=>{ if(event.key==='Enter')event.stopPropagation(); }}>
        {!e.profileId&&<option value="" disabled>Выберите эскиз</option>}
        {e.profiles.map((s,i)=><option value={s.id} key={s.id} disabled={!s.entities.length}>
          {i+1}. {s.name} · {support(s.support)}{!s.entities.length?' (пустой)':''}
        </option>)}
      </select>
    </>}
  </span>;
}
