import type {Construction} from '../../src/contracts/construction';

// 20 × 16 × 10, curved lid in three sections. Each centre basis integrates
// to 5/8 for the natural cubic interpolant [0,1,0] on [0, 1/2, 1].
export const capVolume=(z:number)=>20*16*(10+(z-10)*(5/8)**2);
export function cap(z=16.4):Construction[]{
  const panel=(name:string,loop:string)=>({name,tool:'patch',values:[loop]});
  return [
    {name:'Крышка',tool:'lofted',values:['12 -8 10;32 -8 10','12 0 10;22 0 '+z+';32 0 10','12 8 10;32 8 10']},
    panel('Передняя стенка','12 -8 0;32 -8 0;32 -8 10;12 -8 10'),
    panel('Задняя стенка','12 8 0;32 8 0;32 8 10;12 8 10'),
    panel('Левая стенка','12 -8 0;12 8 0;12 8 10;12 -8 10'),
    panel('Правая стенка','32 -8 0;32 8 0;32 8 10;32 -8 10'),
    panel('Дно','12 -8 0;32 -8 0;32 8 0;12 8 0'),
  ].map((face,i)=>({...face,id:('ref_datum_cap_'+i) as Construction['id'],values:[...face.values,'@uv1','.04']}));
}
