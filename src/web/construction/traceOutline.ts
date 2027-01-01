import type {CadPoint2 as P} from '../../contracts/sketch';

/** Trace only the outer boundary of the four-connected region under the
 * cursor. Pixels touching at a single corner do not join two components. */
export function outline(data:Uint8ClampedArray,w:number,h:number,[u,v]:P,tolerance:number):P[]{
  if(w*h>1024*1024||w*h*4!==data.length)throw Error('Проверьте размер рисунка');
  const index=(x:number,y:number)=>x+y*w;
  const seed=index(Math.min(w-1,Math.floor(w*u)),Math.min(h-1,Math.floor(h*v)));
  if(data[4*seed+3]<16)throw Error('Укажите закрашенную область');
  const queue=new Int32Array(w*h),region=new Uint8Array(w*h);
  let length=0,start=seed;
  function include(i:number){
    if(region[i])return;
    region[i]=1;
    for(let k=0;k<4;k++)if(Math.abs(data[4*seed+k]-data[4*i+k])>tolerance)return;
    region[i]=2;queue[length++]=i;start=Math.min(i,start);
  }
  include(seed);
  for(let k=0;k<length;k++){
    const i=queue[k],x=i%w;
    if(x>0)include(i-1);if(x<w-1)include(i+1);
    if(i>=w)include(i-w);if(i+w<w*h)include(i+w);
  }
  if(length===w*h||length<4)throw Error('Не найдена граница. Измените допуск или выберите другую область');

  // Follow pixel edges clockwise, keeping filled pixels on the right.
  const inside=(x:number,y:number)=>x>=0&&y>=0&&x<w&&y<h&&region[index(x,y)]===2;
  const x0=start%w,y0=Math.floor(start/w),path:P[]=[[x0,y0]];
  let dx=1,dy=0,x=x0,y=y0;
  let budget=4*w*h;
  do{
    if(--budget<0)throw Error('Не удалось замкнуть границу');
    x+=dx;y+=dy;
    const rx=x+(dx-dy-1)/2,ry=y+(dy+dx-1)/2;
    if(!inside(rx,ry)){path.push([x,y]);[dx,dy]=[-dy,dx];}
    else if(inside(rx+dy,ry-dx)){path.push([x,y]);[dx,dy]=[dy,-dx];}
    if(path.length>32768)throw Error('Слишком сложная граница. Измените допуск цвета');
  }while(x!==x0||y!==y0);
  if(path.at(-1)?.[0]!==x0||path.at(-1)?.[1]!==y0)path.push(path[0]);
  const threshold=Math.max(.8,Math.max(w,h)/600);
  const stack=[[0,path.length-1]],result:P[]=[];
  while(stack.length){
    const [a,b]=stack.pop()!;
    const [px,py]=path[a],mx=path[b][0]-px,my=path[b][1]-py;
    let far=threshold,cut=0;
    for(let j=a+1;j<b;j++){
      const tx=path[j][0]-px,ty=path[j][1]-py;
      const t=Math.max(0,Math.min(1,(tx*mx+ty*my)/(mx*mx+my*my||1)));
      const distance=Math.hypot(tx-t*mx,ty-t*my);
      if(distance>far){far=distance;cut=j;}
    }
    if(!cut)result.push([px/w,py/h]);
    else stack.push([cut,b],[a,cut]);
    if(stack.length+result.length>255)throw Error('Более 255 вершин. Используйте ручную обводку');
  }
  if(result.length<3)throw Error('Область слишком мала');
  return result;
}

export async function readPixels(href:string){
  const image=new Image();image.src=href;await image.decode();
  const c=document.createElement('canvas');
  c.width=image.naturalWidth;c.height=image.naturalHeight;
  const context=c.getContext('2d');
  if(!context)throw Error('Не удалось прочитать рисунок');
  context.drawImage(image,0,0);
  return context.getImageData(0,0,c.width,c.height).data;
}
