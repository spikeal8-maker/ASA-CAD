/** Hints only. Never transfer geometry, account state or authority across tabs. */
const channel='asa-cad-saved-v1';
export function modelSaved(id:string,revision:number){
  try{
    const sender=new BroadcastChannel(channel);
    sender.postMessage({id,revision});
    sender.close();
  }catch{ /* Focus/pageshow also recheck the authorized source. */ }
}
export function watchModel(id:string,revision:number,check:()=>void){
  const focus=()=>{if(!document.hidden)check();};
  let receiver:BroadcastChannel|undefined;
  try{
    receiver=new BroadcastChannel(channel);
    receiver.onmessage=e=>{if(e.data?.id===id&&e.data.revision>revision)focus();};
  }catch{ /* Optional browser capability. */ }
  window.addEventListener('focus',focus);
  window.addEventListener('pageshow',focus);
  document.addEventListener('visibilitychange',focus);
  return ()=>{
    receiver?.close();
    window.removeEventListener('focus',focus);
    window.removeEventListener('pageshow',focus);
    document.removeEventListener('visibilitychange',focus);
  };
}
