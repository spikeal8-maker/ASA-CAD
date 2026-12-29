import React,{useEffect,useState} from 'react';
import {isSketchSupportError} from '../../contracts/sketchSupport';
import type {CadShellBottom as Original} from '../CadShellBottom';
export function CadShellBottom(p:React.ComponentProps<typeof Original>){
 const [error,setError]=useState<string|null>(null);
 const [toast,setToast]=useState<string|null>(null);
 useEffect(()=>{const onError=(e:Event)=>setError(String((e as CustomEvent).detail));window.addEventListener('asa-live-error',onError);return()=>window.removeEventListener('asa-live-error',onError);},[]);
 useEffect(()=>{setError(null);},[p.notice]);
 useEffect(()=>{if(error)setToast(error);else if(p.notice)setToast(p.notice);},[error,p.notice]);
 useEffect(()=>{if(!toast)return;const timer=window.setTimeout(()=>setToast(null),3200);return()=>window.clearTimeout(timer);},[toast]);
 // The Fusion surface has no status strip; notices and errors surface as a
 // short scene toast instead of disappearing with the hidden footer.
 return <><footer className="live-status" role="status"><span className={'live-status-dot '+(error?'error':p.recomputeStatus)}/><span>{error||p.notice}</span><span className="live-status-units">мм</span></footer>{toast&&<div className="live-toast" data-selection-notice={toast==='Выбор очищен'||toast==='Тело выбрано'||undefined} data-sketch-support-error={isSketchSupportError(toast)||undefined} role="status" aria-live="polite">{toast}</div>}</>;
}
