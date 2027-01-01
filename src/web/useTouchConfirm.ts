import {useMemo} from 'react';

/** After dragging a viewport handle, Chromium can deliver a complete tap
 * without the compatibility click. Only replace that click on a single,
 * stationary touch. Keyboard, mouse and assistive activation stay native. */
export function useTouchConfirm(){
  return useMemo(()=>{
    let controller:AbortController|undefined;
    return (button:HTMLButtonElement|null)=>{
      controller?.abort();
      if(!button)return;
      controller=new AbortController();
      const {signal}=controller;
      let start:Touch|undefined;
      const cancel=()=>{start=undefined;};
      const near=(t:Touch)=>start&&t.identifier===start.identifier&&
        Math.hypot(start.clientX-t.clientX,start.clientY-t.clientY)<10;
      button.addEventListener('touchstart',event=>{
        start=!button.disabled&&event.touches.length===1?event.touches[0]:undefined;
      },{signal,passive:true});
      button.addEventListener('touchmove',event=>{
        if(event.touches.length!==1||!near(event.touches[0]))cancel();
      },{signal,passive:true});
      button.addEventListener('touchcancel',cancel,{signal});
      button.addEventListener('contextmenu',cancel,{signal});
      button.addEventListener('touchend',event=>{
        const t=event.changedTouches[0];
        const tap=start&&t&&!event.touches.length&&near(t);
        cancel();
        if(!tap||button.disabled||event.defaultPrevented||!event.cancelable)return;
        // Suppress the synthetic click before a successful edit unmounts
        // this panel. A release outside must not hit the underlying canvas.
        event.preventDefault();
        if(button.contains(document.elementFromPoint(t.clientX,t.clientY)))button.click();
      },{signal,passive:false});
    };
  },[]);
}
