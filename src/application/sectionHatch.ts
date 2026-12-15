import type { DraftGeometry,Point } from '../contracts/drafting';

/** Sweep lines in hatch coordinates. Intersections alternate material and void
 * across all contours together, including nested loops and disjoint bodies. */
export function sectionHatch(loops:Point[][],angle:number,step:number){
  const stroke:DraftGeometry[]=[];
  if(!Number.isFinite(step)||step<=0||!Number.isFinite(angle))throw Error('Проверьте параметры штриховки.');
  const t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  const transform=([x,y]:Point):Point=>[x*c+y*s,y*c-x*s];
  const point=(u:number,v:number):Point=>[u*c-v*s,u*s+v*c];
  const rows=loops.map(loop=>loop.map(transform));
  let low=Infinity,high=-Infinity;
  for(const row of rows)for(const [,v] of row){low=Math.min(low,v);high=Math.max(high,v);}
  const count=Math.ceil((high-low)/step);
  if(!Number.isFinite(count)||count>500)throw Error('Увеличьте шаг штриховки.');
  for(let i=0;i<count;i++){
    const v=(high+low+(2*i-count+1)*step)/2;
    const hits:number[]=[];
    for(const row of rows)for(let k=1;k<row.length;k++){
      const [x,y]=row[k-1],[u,w]=row[k];
      if((y>v)!==(w>v))hits.push(x+(v-y)*(u-x)/(w-y));
    }
    hits.sort((a,b)=>a-b);
    for(let k=1;k<hits.length;k+=2){
      if(hits[k]-hits[k-1]<1e-4)continue;
      if(stroke.length>=500)throw Error('Увеличьте шаг штриховки.');
      stroke.push({type:'line',style:'thin',points:[point(hits[k-1],v),point(hits[k],v)]});
    }
  }
  return stroke;
}