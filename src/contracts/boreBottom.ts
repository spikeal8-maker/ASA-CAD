/** Blind drilling distance stops where the cylindrical wall ends. */
export type BoreBottom='flat'|'cone'|'sphere';
export function tipLength(radius:number,bottom:unknown,angle?:unknown){
  if(bottom===undefined||bottom==='flat')return 0;
  if(bottom==='sphere')return radius;
  if(bottom!=='cone')throw Error('Неизвестная форма дна отверстия.');
  if(typeof angle!=='number'||!(angle>0&&angle<180))throw Error('Угол конуса должен быть больше 0° и меньше 180°.');
  const length=radius/Math.tan(angle*Math.PI/360);
  if(!Number.isFinite(length)||length<1e-5)throw Error('Проверьте угол конуса. Высота дна слишком мала.');
  return length;
}
