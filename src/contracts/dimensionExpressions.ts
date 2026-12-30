import type {CadPartDocument} from './document';

export type FormulaEdit={id:string;name:string;expression:string;value?:number};
const name=/^[\p{L}_][\p{L}\d_]*$/u;

export function formulaRows(part:Readonly<CadPartDocument>):FormulaEdit[]{
  const text=part.metadata.dimensionExpressions;
  if(text===undefined)return [];
  if(typeof text==='string'&&text.length<=65536){
    const rows:unknown=JSON.parse(text);
    if(Array.isArray(rows)&&rows.every(r=>r&&typeof r.name==='string'&&typeof r.id==='string'&&
      typeof r.expression==='string'&&r.value===undefined))return rows;
  }
  throw Error('Таблица формул повреждена');
}

// Explicit grammar. A number is dimensionless, references have the units
// of their driving dimension. No executable expressions or property access.
function evaluate(input:string,lookup:(name:string)=>number){
  const text=input.trim().replace(/^=/,'');
  let i=0;
  function take(chars:string){
    while(i<text.length&&/\s/.test(text[i]))i++;
    return i<text.length&&chars.includes(text[i])?text[i++]:'';
  }
  function atom(depth:number):number{
    if(depth>32)throw Error('Слишком много вложенных скобок или знаков');
    const sign=take('+-');
    if(sign)return (sign==='-'?-1:1)*atom(depth+1);
    if(take('(')){
      const v=sum(depth+1);
      if(!take(')'))throw Error('Закройте скобку');
      return v;
    }
    const token=text.slice(i).match(/^(?:[\p{L}_][\p{L}\d_]*|\d+(?:[.,]\d*)?|[.,]\d+)/u)?.[0];
    if(!token)throw Error('Укажите число или имя размера');
    i+=token.length;
    return name.test(token)?lookup(token):Number(token.replace(',','.'));
  }
  function product(depth:number){
    let result=atom(depth),op;
    while(op=take('*/')){
      const x=atom(depth);
      if(op==='/'&&x===0)throw Error('Деление на ноль');
      result=op==='*'?result*x:result/x;
    }
    return result;
  }
  function sum(depth:number){
    let result=product(depth),op;
    while(op=take('+-'))result+=(op==='+'?1:-1)*product(depth);
    return result;
  }
  const value=sum(0);
  if(i<text.length)throw Error('Проверьте знак операции');
  return value;
}

export function dimensionTable(part:Readonly<CadPartDocument>,rows:readonly FormulaEdit[]){
  const dimensions=new Map(part.dimensions.filter(d=>d.driving).map(d=>[String(d.id),d]));
  const sources=new Map<string,FormulaEdit>(),names=new Map<string,string>();
  if(!Array.isArray(rows)||rows.length>dimensions.size)throw Error('Неверное число параметров');
  for(const row of rows){
    if(!dimensions.has(row.id)||sources.has(row.id))
      throw Error('Не найден уникальный управляющий размер. Сначала удалите его формулу и имя.');
    if(typeof row.name!=='string'||row.name.length>48||row.name&&!name.test(row.name))
      throw Error('Имя начинается с буквы, без пробелов. Допустимы цифры и подчёркивания.');
    if(typeof row.expression!=='string'||row.expression.length>200||row.expression&&row.value!==undefined)
      throw Error('Проверьте формулу. Максимум 200 символов.');
    if(row.name){
      const key=row.name.toLowerCase();
      if(names.has(key))throw Error('Повторяется имя «'+row.name+'»');
      names.set(key,row.id);
    }
    sources.set(row.id,row);
  }
  const values=new Map<string,number>(),visiting=new Set<string>();
  function compute(id:string):number{
    if(values.has(id))return values.get(id)!;
    const row=sources.get(id)!,dim=dimensions.get(id)!;
    if(visiting.has(id))throw Error('Циклическая зависимость «'+row.name+'»');
    if(visiting.size>=64)throw Error('Слишком длинная цепочка формул');
    visiting.add(id);
    const value=row.expression?evaluate(row.expression,token=>{
      const ref=names.get(token.toLowerCase());
      if(!ref)throw Error('Неизвестный параметр «'+token+'»');
      if((dimensions.get(ref)!.type==='angular')!==(dim.type==='angular'))
        throw Error('Нельзя смешивать углы и длины');
      return compute(ref);
    }):row.value===undefined?dim.value:row.value;
    if(!Number.isFinite(value)||value<=0)throw Error('Размер должен быть положительным числом');
    if(dim.type==='angular'&&value>=180)throw Error('Угол должен быть меньше 180°');
    visiting.delete(id);
    values.set(id,value);
    return value;
  }
  for(const row of rows)compute(row.id);
  return values;
}
