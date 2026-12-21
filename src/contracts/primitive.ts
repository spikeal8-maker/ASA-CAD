import { solidKinds,specialPolygon,validateText,type Glyph } from './formProfiles';
import {checkSource,type BodySource} from './importedBody';
import { cross, dot, frameOK, vectorOK, type Basis } from './spatial';
import {checkDetails} from './ShapeDetails';
/** Input to the primitive tool. Only its resolved sketch and feature are persisted. */
export const primitiveKinds = ['box', 'cylinder', 'sphere', 'cone', 'hexagon', 'star', 'triangle',
  'tube', 'heart', 'torus', 'dome', 'cross', 'octagon'] as const;
export const architectureKinds = ['roof','arch','wedge','lancet','parapet'] as const;
export type PrimitiveKind = typeof primitiveKinds[number] | typeof architectureKinds[number] | typeof solidKinds[number] | 'imported';
export interface Primitive {
  kind: PrimitiveKind;
  cut: boolean;
  x: number;
  y: number;
  width: number;
  length: number;
  height: number;
  angle: number;
  wall: number;
  flip?: boolean;
  basis?: Basis;
  /** Affine stretch in local coordinates, before rigid rotation. */
  deform?: Basis;
  /** Round bodies in object documents may have independent X, Y and Z extents. */
  independent?: true;
  /** Rise of an affinely resized arch as a fraction of its height. */
  archRatio?: number;
  /** ASA 3D uses local millimetres. Absent settings preserve legacy analytic solids. */
  radius?: number;
  steps?: number;
  sides?: number;
  bevel?: number;
  /** Round roof divisions or cylinder bevel segments. */
  segments?: number;
  text?:string;
  /** Cylinder radius at the text baseline, in mm. */
  wrapRadius?:number;
  wrapLink?:import('./WallLinks').WallLink;
  lettering?:{family?:'noto';font:'sans'|'serif'|'mono';rounding:number;arc:number};
  outlines?:Glyph[];
  source?:BodySource;
}
export const asymmetric=(kind:PrimitiveKind)=>['wedge','quarter','text','crystal','imported'].includes(kind);
export function turned(kind: PrimitiveKind) {
  return kind === 'sphere' || kind === 'cone' || kind === 'dome' || kind === 'torus';
}
export function round(kind: PrimitiveKind) {
  return turned(kind) || kind === 'cylinder' || kind === 'tube';
}
export function heightOf(p: Primitive) {
  if(p.independent)return p.height;
  if (p.kind === 'torus') return p.wall;
  if (p.kind === 'sphere') return p.width;
  return p.kind === 'dome' ? p.width / 2 : p.height;
}
export function dimensionsOf(p:Primitive):[number,number,number]{
  return [p.width,round(p.kind)&&!p.independent?p.width:p.length,heightOf(p)];
}
export function axialScale(p:Primitive){
  return [1,p.length/p.width,p.height/heightOf({...p,independent:undefined})] as const;
}
export function checkPrimitive(p: Primitive, free = false) {
  if (!(free ? [...primitiveKinds,...architectureKinds,...solidKinds,'imported'] : primitiveKinds as readonly PrimitiveKind[]).includes(p.kind) || typeof p.cut !== 'boolean') throw Error('Неизвестная фигура');
  if(p.kind==='imported')checkSource(p.source);
  else if(p.source!==undefined)throw Error('Источник импорта допустим только для загруженной модели');
  if (![p.width, p.length, p.height, p.wall].every(n => Number.isFinite(n) && n >= .01 && n <= 100000)
    || ![p.x, p.y, p.angle].every(n => Number.isFinite(n) && Math.abs(n) <= 100000))
    throw Error('Проверьте размеры и координаты фигуры');
  if(p.independent!==undefined&&(!free||p.independent!==true||!round(p.kind)))throw Error('Недопустимые осевые размеры');
  const d=p.deform;
  if(d!==undefined&&(!free||!Array.isArray(d)||d.length!==3||!d.every(vectorOK)||
    dot(d[0],cross(d[1],d[2]))<=1e-12))throw Error('Проверьте растяжение фигуры');
  if(p.wrapLink!==undefined&&(!free||p.kind!=='text'||!p.wrapRadius))throw Error('Проверьте опору надписи');
  checkDetails(p,free);
  validateText(p);
  if(p.basis!==undefined&&(!free||!frameOK(p.basis)))throw Error('Недопустимая ориентация фигуры');
  if(p.flip!==undefined && (typeof p.flip!=='boolean'||!asymmetric(p.kind)))throw Error('Проверьте отражение фигуры');
  if(p.kind==='parapet'&&(!Number.isInteger(p.wall)||p.wall>60))throw Error('Укажите от 1 до 60 зубцов');
  if(p.archRatio!==undefined&&(!free||p.kind!=='arch'||!Number.isFinite(p.archRatio)||p.archRatio<=0||p.archRatio>1))
    throw Error('Проверьте высоту свода');
  if(p.kind==='arch'&&!p.archRatio&&p.width/2>p.height)throw Error('Высота арки должна быть не меньше радиуса');
  if (!free && turned(p.kind) && p.y !== 0) throw Error('Ось вращения должна лежать на плоскости XZ');
  if ((p.kind === 'tube' || p.kind === 'torus') && p.wall * 2 >= p.width)
    throw Error('Толщина должна быть меньше половины диаметра');
}

export type XY = [number, number];
/** Local XY vertices shared by the live outline and the sketch command. */
export function polygon(p: Primitive): XY[] {
  const { kind } = p;
  let points: XY[];
  const custom=specialPolygon(p);
  if(custom)points=custom;
  else if (kind === 'box') points = [[-1,-1],[1,-1],[1,1],[-1,1]];
  else if (kind === 'cross') points = [[-1,-.33],[-.33,-.33],[-.33,-1],[.33,-1],[.33,-.33],[1,-.33],
    [1,.33],[.33,.33],[.33,1],[-.33,1],[-.33,.33],[-1,.33]];
  else {
    const count = kind === 'triangle' ? 3 : kind === 'hexagon' ? p.sides??6 : kind === 'octagon' ? p.sides??8 : kind === 'star' ? 10 : 40;
    points = Array.from({ length: count }, (_, i) => {
      const t = i * Math.PI * 2 / count;
      if (kind === 'heart') return [-16 * Math.sin(t) ** 3,
        13 * Math.cos(t) - 5 * Math.cos(2*t) - 2 * Math.cos(3*t) - Math.cos(4*t)];
      const r = kind === 'star' && i % 2 ? .46 : 1;
      return [-Math.sin(t) * r, Math.cos(t) * r];
    });
  }
  const scale = (index: number, size: number) => {
    const values = points.map(point => point[index]);
    const min = Math.min(...values), max = Math.max(...values);
    return (v: number) => ((v - min) / (max - min) - .5) * size;
  };
  const sx = scale(0, p.width), sy = scale(1, p.length);
  const s = Math.sin(p.angle * Math.PI / 180), c = Math.cos(p.angle * Math.PI / 180);
  return points.map(([x, y]) => [sx(x) * c - sy(y) * s, sx(x) * s + sy(y) * c]);
}
