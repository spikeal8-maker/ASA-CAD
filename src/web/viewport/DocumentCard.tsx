import type { CadAssemblyDocument, CadDocument } from '../../contracts/document';

// Part snapshots are immutable. Any change of placement or source revision
// yields a different key. Reuse the workspace view instead of starting a
// second modelling worker solely for the card.
export function assemblyKey(doc:CadAssemblyDocument) {
  return JSON.stringify([doc.documentId,doc.occurrences.map(o=>[
    o.id,o.source.projectId,o.source.documentId,o.source.revision,o.visible,o.suppressed,
    o.transform.translation,o.transform.rotationQuaternion,
  ])]);
}
const live=new Map<string,Promise<HTMLCanvasElement|undefined>>();
export function shareAssemblyView(key:string, ready:Promise<HTMLCanvasElement|undefined>) {
  live.set(key,ready);
  return ()=>{if(live.get(key)===ready)live.delete(key);};
}

function cardImage(source:HTMLCanvasElement|HTMLImageElement) {
  const canvas=document.createElement('canvas');
  canvas.width=800;canvas.height=500;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  // An assembly may have been built in a very tall or very wide viewport.
  // The fitted model lies inside the central square. Keep its proportions.
  if(!source.width||!source.height)return;
  const scale=canvas.height/Math.min(source.width,source.height);
  const w=source.width*scale,h=source.height*scale;
  ctx.drawImage(source,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
  const data=canvas.toDataURL('image/webp',.85);
  return data.startsWith('data:image/')&&data.length<=340000 ? data : undefined;
}

async function sheetImage(source:SVGSVGElement) {
  const svg=source.cloneNode(true) as SVGSVGElement;
  svg.setAttribute('width','800');
  svg.setAttribute('height','500');
  const blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'});
  const url=URL.createObjectURL(blob);
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    return cardImage(image);
  } finally {URL.revokeObjectURL(url);}
}

/** Render only a confirmed revision. Superseding saves dispose the previous
 * viewer, including any pending meshing worker. No live editor state is read. */
export async function captureDocumentCard(doc:CadDocument, signal:AbortSignal):Promise<string|undefined> {
  if(signal.aborted||!(doc.kind==='assembly'||doc.kind==='drawing'))return;
  if(doc.kind==='assembly'&&!doc.occurrences.some(o=>o.part&&o.visible&&!o.suppressed))return;
  if(doc.kind==='assembly'){
    const key=assemblyKey(doc);
    const active=live.get(key);
    if(active){
      const canvas=await active;
      if(signal.aborted||!canvas||!canvas.isConnected||live.get(key)!==active)return;
      return cardImage(canvas);
    }
  }
  const {default:mount}=await import('../preview/entry');
  if(signal.aborted)return;
  const host=document.createElement('div');
  host.setAttribute('aria-hidden','true');
  host.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:500px;pointer-events:none';
  document.body.appendChild(host);
  // A project card can become a published cover. Do not rasterize the
  // engineer's identity, custom stamp fields or signature into the image.
  const snapshot=doc.kind==='drawing'?{...doc,sheets:doc.sheets.map(s=>({...s,
    stamp:{designation:'',name:'',author:'',checked:'',material:'',group:''},
  }))}:doc;
  let handle:ReturnType<typeof mount>|undefined;
  let timeout:number|undefined;
  let finish:()=>void=()=>{};
  try {
    const ready=await new Promise<boolean>(resolve=>{
      finish=()=>resolve(false);
      signal.addEventListener('abort',finish,{once:true});
      timeout=window.setTimeout(finish,45000);
      handle=mount(host,snapshot,{passive:true,snapshot:true,ready:()=>resolve(true),unavailable:finish});
    });
    if(!ready||signal.aborted)return;
    const canvas=host.querySelector('canvas'), svg=host.querySelector('svg');
    return canvas?cardImage(canvas):svg?await sheetImage(svg):undefined;
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener('abort',finish);
    handle?.dispose();
    host.remove();
  }
}
