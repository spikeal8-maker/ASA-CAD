import type {V3} from '../contracts/spatial';

/** Offsets or absolute destinations, in mm. Keep semicolon-delimited
 * decimal commas distinct from comma-delimited CSV with decimal points. */
export function coordinates(text:string,limit=599){
  const rows=text.trim().split(/\r?\n/).filter(s=>s.trim());
  if(!rows.length||rows.length>limit)throw Error('Введите от 1 до '+limit+' строк.');
  const result:V3[]=[];
  for(const [i,row] of rows.entries()){
    const s=row.trim();
    const tokens=s.split(s.includes(';')?';':s.includes('\t')?'\t':s.includes(' ')&&!/,\s/.test(s)?/\s+/:',');
    if(i===0&&tokens.map(t=>t.trim().toLowerCase()).join('')==='xyz')continue;
    const values=tokens.map(t=>Number(t.trim().replace(',','.')));
    if(tokens.length<2||tokens.length>3||tokens.some(t=>!t.trim())||
      values.some(n=>!Number.isFinite(n)||Math.abs(n)>100000))throw Error('Проверьте координаты в строке '+(i+1));
    result.push([values[0],values[1],values[2]??0]);
  }
  if(!result.length)throw Error('Добавьте координаты после заголовка.');
  return result;
}
