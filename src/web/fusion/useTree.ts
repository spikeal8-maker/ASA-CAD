import {useEffect,useState} from 'react';
const query='(max-width:899px)';
const narrow=()=>typeof matchMedia==='function'&&matchMedia(query).matches;
/** Explorer starts collapsed on the phone/tablet shell and collapses when the viewport narrows. */
export function useTree(){
 const [open,setOpen]=useState(()=>!narrow());
 useEffect(()=>{
  if(typeof matchMedia!=='function')return;
  const media=matchMedia(query);
  const sync=()=>{if(media.matches)setOpen(false);};
  media.addEventListener('change',sync);
  return()=>media.removeEventListener('change',sync);
 },[]);
 return [open,setOpen] as const;
}
