/** Extract the exact visible document ink, excluding UI, handles, previews and grid. */
export function outputSheet(view: SVGSVGElement, name: string, print: boolean, fragment: boolean) {
  const source = view.querySelector<SVGGElement>('[data-print]')!;
  const ink = source.cloneNode(true) as SVGGElement;
  ink.querySelectorAll('[data-auxiliary]').forEach(node => node.remove());
  let x=0, y=0, w=Number(view.dataset.width), h=Number(view.dataset.height);
  if (fragment && source.querySelector('[data-entity]')) {
    const bounds = source.getBBox();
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
