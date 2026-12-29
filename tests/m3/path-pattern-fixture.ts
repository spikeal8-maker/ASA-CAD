import {parseCadDocument} from '../../src';
import {objectsOf,type Block} from '../../src/contracts/objects';
import {fixture} from './reference-fixture';
import {patternPlate,plateVolume} from './sketch-pattern-sample';

export const pathVolume=(n:number)=>plateVolume(1,3)+n*3*Math.PI;
export const arc=(y:number)=>'-35 4 11; -30 '+y+' 11; -25 4 11';
export async function guidedPlate(){
  const {app,save,run,doc,build}=fixture(await patternPlate());
  try{
    await build(plateVolume(1,3));
    const pin:Block={name:'Ролик',id:'pin',color:'#2279af',z:11,
      shape:{kind:'cylinder',x:-35,y:-14,width:2,length:2,height:3,wall:1,angle:0,cut:false}};
    await run({id:'feature.objects',payload:{objects:[...objectsOf(doc())!,pin]}});
    await build(pathVolume(1));
    for(const [tool,name,values] of [
      ['segment','Подвод',['-35 -14 11','-35 4 11']],
      ['arc','Поворот',[arc(9)]],
      ['spline','Спуск',['-25 4 11; -26 -4 12; -24 -14 11']],
    ] as [string,string,string[]][])await run({id:'feature.construction',payload:{op:'create',tool,name,values}});
    await build(pathVolume(1));
    return parseCadDocument(save()) as ReturnType<typeof doc>;
  }finally{app.dispose();}
}
