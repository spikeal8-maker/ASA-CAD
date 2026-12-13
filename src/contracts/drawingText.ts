/** All heights are measured on paper in millimetres. */
export const letteringHeights = [1.8,2.5,3.5,5,7,10,14,20,28,40];
export type Lettering = {
  face?: 'A'|'B'|'sans';
  height?: number;
  upright?: boolean;
  align?: 'start'|'middle'|'end';
  rotation?: number;
};
export type MeasureFormat = {
  decimals?: number;
  prefix?: string;
  suffix?: string;
  upper?: number;
  lower?: number;
  placement?: 'auto'|'inside'|'outside';
  position?: 'middle'|'start'|'end';
};
export type TitleBlock = {
  designation:string; name:string; author:string; checked:string; material:string; group:string;
  form?: '1'|'2a';
  fields?: Record<string,string>;
  lettering?: Record<string,Lettering>;
};
export function checkLettering(v?:Lettering) {
  if(v===undefined)return;
  if(!v || typeof v!=='object' || Array.isArray(v)
    || v.face!==undefined && !['A','B','sans'].includes(v.face)
    || v.height!==undefined && !letteringHeights.includes(v.height)
    || v.rotation!==undefined && (!Number.isFinite(v.rotation) || Math.abs(v.rotation)>360)
    || v.upright!==undefined && typeof v.upright!=='boolean'
    || v.align!==undefined && !['start','middle','end'].includes(v.align)) throw Error('Проверьте параметры шрифта');
}
export function checkDimension(v?:MeasureFormat) {
  if(v===undefined)return;
  if(!v || typeof v!=='object' || Array.isArray(v)
    || v.decimals!==undefined && (!Number.isInteger(v.decimals) || v.decimals<0 || v.decimals>6)
    || v.placement!==undefined && !['auto','inside','outside'].includes(v.placement)
    || v.position!==undefined && !['start','middle','end'].includes(v.position)
    || [v.prefix,v.suffix].some(s=>s!==undefined && (typeof s!=='string'||s.length>36))
    || [v.upper,v.lower].some(n=>n!==undefined && (!Number.isFinite(n)||Math.abs(n)>1e6))
    || (v.upper??0)<(v.lower??0)) throw Error('Проверьте размерную надпись и предельные отклонения');
}
export function checkStamp(s:TitleBlock) {
  const valid=(v:unknown)=>typeof v==='string' && v.length<=240;
  if(!s || ![s.name,s.designation,s.author,s.checked,s.material,s.group].every(valid)
    || s.form!==undefined && s.form!=='1' && s.form!=='2a') throw Error('Проверьте основную надпись');
  for(const record of [s.fields,s.lettering]) {
    if(record===undefined)continue;
    if(!record || typeof record!=='object' || Array.isArray(record) || Object.keys(record).some(k=>!/^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(k)))
      throw Error('Недопустимая графа основной надписи');
  }
  if(!Object.values(s.fields??{}).every(valid)) throw Error('Текст графы слишком длинный');
  Object.values(s.lettering??{}).forEach(checkLettering);
}
