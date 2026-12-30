import type {DraftGeometry} from '../../../contracts/drafting';
import {letteringHeights} from '../../../contracts/drawingText';
import {extendedGeometry,field,type Record2d} from './DxfExtras';

/** Keep the declared legacy encoding. Some old producers wrote UTF-8 text
 * runs inside otherwise Windows-1251 blocks, including split multibyte pairs. */
export async function decodeDxf(file:File){
  const bytes=await file.arrayBuffer(),utf8=new TextDecoder().decode(bytes);
  if(!utf8.includes('\uFFFD')||!/(?:^|\n)\s*\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*ANSI_1251\s*(?:\r?\n|$)/i.test(utf8))return utf8;
  const legacy=new TextDecoder('windows-1251'),reverse=new Map<string,number>();
  for(let i=0;i<256;i++)reverse.set(legacy.decode(Uint8Array.of(i)),i);
  const strict=new TextDecoder('utf-8',{fatal:true});
  const rows=legacy.decode(bytes).split(/\r?\n/);
  let group:string[]=[],indices:number[]=[];
  function flush(){
    if(!indices.length)return;
    const run=group.join('');
    if(/[РС][^\x00-\x7f][РС]/.test(run))try{
      const data=Uint8Array.from([...run],s=>reverse.get(s)!);
      const decoded=strict.decode(data);
      if(/[А-Яа-яЁё]/.test(decoded)){
        const stream=new TextDecoder();
        let k=0;
        for(const [j,i] of indices.entries()){
          const next=k+group[j].length;
          rows[i]=rows[i].slice(0,-group[j].length)+stream.decode(data.subarray(k,next),{stream:j+1<indices.length});
          k=next;
        }
      }
    }catch{/* Valid legacy text is authoritative if the alternate encoding failed. */}
    group=[];indices=[];
  }
  let text=false;
  for(let i=0;i<rows.length-1;i+=2){
    if(+rows[i]===0){
      text=rows[i+1].trim()==='MTEXT';
      if(!text)flush();
    }else if(text&&+rows[i]===1){
      const s=rows[i+1].split(';').at(-1)!;
      if(s){indices.push(i+1);group.push(s);}
    }
  }
  flush();
  return rows.join('\n');
}

type Note={g:DraftGeometry;layer?:string};

/** Resolve text-only definitions once. INSERT inside a definition is
 * intentionally unsupported, including cycles. No recursive expansion. */
export function blockText(records:Record2d[],unit:number){
  const blocks=new Map<string,{base:number[];notes:Note[]}|null>();
  const point=(r:Record2d)=>[10,20].map(k=>Number(field(r,k)??0)*unit);
  let group:{base:number[];notes:Note[]}|null=null,name='';
  for(const record of records){
    if(record.name==='BLOCK'){
      name=field(record,2)??'';
      group=!name||blocks.has(name)||Number(field(record,30)??0)!==0?null:{base:point(record),notes:[]};
      blocks.set(name,group);
    }else if(record.name==='ENDBLK')group=null;
    else if(group){
      const valid=['TEXT','MTEXT'].includes(record.name)&&record.fields.length<1024&&
        !record.fields.some(([k,v])=>[30,31,210,220].includes(k)&&+v!==0||k===230&&+v!==1);
      const g=valid&&extendedGeometry(record,undefined,unit);
      if(!g||group.notes.length>=256){blocks.set(name,null);group=null;continue;}
      group.notes.push({g,layer:field(record,8)});
    }
  }
  let total=0;
  return (record:Record2d):Note[]|undefined=>{
    const block=blocks.get(field(record,2)??'');
    const number=(k:number,d=1)=>Number(field(record,k)??d);
    const scale=number(41),angle=number(50,0),r=angle*Math.PI/180;
    if(!block?.notes.length||number(66,0)||number(70)!==1||number(71)!==1||!(scale>0)||number(42)!==scale)return;
    total+=block.notes.length;
    if(total>8000)throw Error('Превышен лимит текста из блоков DXF.');
    const [x,y]=point(record),[a,b]=block.base;
    return block.notes.map(({g,layer})=>{
      const dx=(g.points[0][0]-a)*scale,dy=(g.points[0][1]-b)*scale;
      const rotation=((g.lettering?.rotation??0)+angle)%360;
      const h=scale*(g.lettering?.height??3.5);
      const height=letteringHeights.reduce((u,v)=>Math.abs(u-h)<Math.abs(v-h)?u:v);
      return {layer:layer&&layer!=='0'?layer:field(record,8),g:{...g,lettering:{...g.lettering,height,rotation},
        points:[[x+Math.cos(r)*dx-Math.sin(r)*dy,y+Math.sin(r)*dx+Math.cos(r)*dy]]}};
    });
  };
}
