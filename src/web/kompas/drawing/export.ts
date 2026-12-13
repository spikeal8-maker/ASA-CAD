function printableInk(view: SVGSVGElement) {
  const source = view.querySelector<SVGGElement>('[data-print]')!;
  const ink = source.cloneNode(true) as SVGGElement;
  ink.querySelectorAll('[data-auxiliary],[data-pick]').forEach(node => node.remove());
  return ink;
}

export function fragmentBounds(view: SVGSVGElement, ink=printableInk(view)) {
  const model=ink.querySelector<SVGGElement>('[data-model]')!;
  if (!model.querySelector('[data-entity]')) return null;
  // getBBox needs an attached SVG. Measure the wrapper to include the model transform.
  const holder=document.createElementNS('http://www.w3.org/2000/svg','g');
  holder.setAttribute('visibility','hidden');
  holder.append(model);
  view.append(holder);
  try { return holder.getBBox(); }
  finally { holder.remove(); ink.append(model); }
}

/** Extract the exact visible document ink, excluding UI, handles, previews and grid. */
export function outputSheet(view: SVGSVGElement, name: string, print: boolean|'preview', fragment: boolean) {
  const ink=printableInk(view);
  let x=0, y=0, w=Number(view.dataset.width), h=Number(view.dataset.height);
  const bounds=fragment ? fragmentBounds(view,ink) : null;
  if (bounds) {
    x=bounds.x-5; y=bounds.y-5; w=bounds.width+10; h=bounds.height+10;
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox',[x,y,w,h].join(' '));
  svg.setAttribute('width',w+'mm'); svg.setAttribute('height',h+'mm');
  svg.append(ink);
  if (!print) {
    const data = new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml;charset=utf-8'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(data); link.download=name+'.svg'; link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return;
  }
  if(print==='preview') {
    const modal=document.createElement('dialog'), bar=document.createElement('div');
    modal.setAttribute('aria-label','Предварительный просмотр');
    modal.style.cssText='margin:auto;max-width:96vw;max-height:96vh;padding:12px;border:1px solid #718191;background:#d7dce0';
    bar.style.cssText='display:flex;align-items:center;gap:12px;padding-bottom:10px;color:#131416';
    bar.textContent=name+' · '+Math.round(w)+' × '+Math.round(h)+' мм';
    const button=(label:string,action:()=>void)=>{
      const b=document.createElement('button');b.textContent=label;b.onclick=action;b.style.cssText='padding:5px 12px;color:#163856;background:white;border:1px solid #aaa;cursor:pointer';bar.append(b);
    };
    button('Печать',()=>{modal.close();outputSheet(view,name,true,fragment);});
    button('Закрыть',()=>modal.close());
    modal.onclose=()=>modal.remove();
    svg.style.cssText='display:block;width:min(87vw,'+(w/h*78)+'vh);height:auto;max-height:78vh;background:white;margin:auto';
    modal.append(bar,svg);document.body.append(modal);modal.showModal();
    return;
  }
  const frame = document.createElement('iframe');
  frame.title='Печать чертежа'; frame.style.cssText='position:fixed;left:-200vw;top:0;width:1px;height:1px;border:none';
  document.body.append(frame);
  const page = frame.contentDocument!;
  page.title=name;
  const css = page.createElement('style');
  css.textContent='@page{size:'+w+'mm '+h+'mm;margin:0}body{margin:0}svg{display:block}';
  page.head.append(css); page.body.append(svg);
  frame.contentWindow!.onafterprint = () => setTimeout(()=>frame.remove(),0);
  requestAnimationFrame(()=>frame.contentWindow?.print());
}
