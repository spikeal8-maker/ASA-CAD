import { useSyncExternalStore } from 'react';
export const compactScreen=matchMedia('(max-width:950px), (max-height:520px)');
const subscribe=(update:()=>void)=>{
  compactScreen.addEventListener('change',update);
  return ()=>compactScreen.removeEventListener('change',update);
};
export const usePortable=()=>useSyncExternalStore(subscribe,()=>compactScreen.matches);
