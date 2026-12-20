import { useContext, useEffect, useState, type ReactNode } from 'react';
import { LabMode } from './LabMode';
import './lab-avatar.css';

interface Profile { name:string; src:string }

// The portal's deterministic fallback and seat choices use the same 67 files.
// Seat sessions take precedence and never ask for account-only information.
function defaultAvatar(id:string,key?:string) {
  let hash=2166136261;
  for (const c of id) hash=Math.imul(hash^(c.codePointAt(0)??0),16777619);
  const chosen=key?.match(/^asa-avatar-(\d\d)$/)?.[1];
  const n=chosen&&Number(chosen)>0&&Number(chosen)<=67 ? chosen : String(Math.abs(hash)%67+1).padStart(2,'0');
  return '/assets/avatars/default/avatar-'+n+'.webp';
}

async function readProfile(signal:AbortSignal):Promise<Profile|null>{
  async function get(url:string){
    const response=await fetch(url,{signal,cache:'no-store',credentials:'same-origin',redirect:'error'});
    if (!response.ok) throw Error('Profile unavailable');
    return response.json();
  }
  const seat=await get('/api/class-join/me');
  if(seat.authenticated===true && seat.student?.seatId){
    const {displayName,seatId,avatarKey}=seat.student;
    return {name:displayName,src:defaultAvatar(seatId,avatarKey)};
  }
  if(seat.authenticated!==false)return null;
  const account=await get('/api/auth/me');
  if(account.authenticated!==true||!account.user?.id)return null;
  const {id,displayName}=account.user;
  const avatar=await get('/api/account/avatar').catch(()=>null);
  const data=avatar?.avatarDataUrl;
  const src=typeof data==='string'&&/^data:image\/(?:png|jpeg|webp);base64,/.test(data)?data:defaultAvatar(id);
  return {name:displayName,src};
}

export function LabAvatar({fallback=null}:{fallback?:ReactNode}) {
  const hosted=!!useContext(LabMode);
  const [image,show]=useState<Profile|null>(null);
  useEffect(()=>{
    if(!hosted)return;
    const abort=new AbortController();
    void readProfile(abort.signal).then(profile=>{ if(!abort.signal.aborted)show(profile); }).catch(()=>{});
    return ()=>abort.abort();
  },[hosted]);
  if (!image||!hosted) return <>{fallback}</>;
  return <img className="lab-user-avatar" src={image.src} alt={image.name} title={image.name}
    onError={()=>show(null)} width="28" height="28"/>;
}
