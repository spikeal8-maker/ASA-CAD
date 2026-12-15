import { checkSectionGroups } from './sheetSection';
import { boreSection } from './hiddenBore';
import { checkLettering, checkStamp, checkDimension, type Lettering, type MeasureFormat, type TitleBlock } from './drawingText';
import {checkDrawingState} from './drawingRules';
import {verifyRules} from './ruleResidual';
import {checkPatterns} from './profilePattern';
import { checkLayers } from './draftLayers';
import type { CadDraftId, CadSheetId } from './ids';
import type { CadDrawingDocument, CadDrawingSheet, CadFragmentDocument } from './document';

export type DraftDocument = CadDrawingDocument | CadFragmentDocument;
export type Point = readonly [number, number];
export const sheetFormats = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] } as const;
export type SheetSettings = {
  format: keyof typeof sheetFormats;
  orientation: 'portrait' | 'landscape';
  scale: number;
  stamp: TitleBlock;
};

export function firstSheet(id: CadSheetId, title: string): CadDrawingSheet {
  return { id, name: 'Лист 1', format: 'A4', orientation: 'landscape', scale: 1, entities: [],
    stamp: { designation: '', name: title, author: '', checked: '', material: '', group: '' } };
}

export const draftTypes = ['point','line','polyline','rectangle','polygon','circle','arc','ellipse','axis',
  'linear','angular','radius','diameter','text','leader'] as const;
export type DraftType = typeof draftTypes[number];
export const strokes = ['main','thin','dashed','center','auxiliary'] as const;
export type Stroke = typeof strokes[number];

/** Cartesian model coordinates in mm. Sheet scale only affects presentation. */
export interface DraftGeometry {
  type: DraftType;
  points: Point[];
  style: Stroke;
  layer?: string;
  sectionKey?: string;
  sectionView?: import('./sheetSection').SectionBinding;
  text?: string;
  lettering?: Lettering;
  measure?: MeasureFormat;
  sides?: number;
  hatch?: boolean;
  solid?: boolean;
  centerMark?: boolean;
  /** Circle or arc measured by a radial/diametral dimension. */
  source?: CadDraftId;
  links?: (DraftAnchor | null)[];
  direction?: 'aligned' | 'horizontal' | 'vertical';
}
export interface DraftEntity extends DraftGeometry { id: CadDraftId }

export const distance = (a: Point, b: Point) => Math.hypot(b[0]-a[0], b[1]-a[1]);
export const angle = (a: Point, b: Point) => Math.atan2(b[1]-a[1], b[0]-a[0]);
export const polar = (a: Point, r: number, t: number): Point => [a[0]+r*Math.cos(t), a[1]+r*Math.sin(t)];
export const isRound = (e: DraftGeometry) => e.type === 'circle' || e.type === 'arc';
export const canHatch = (e: DraftGeometry) => ['circle','ellipse','rectangle','polygon'].includes(e.type)
  || (e.type === 'polyline' && e.points.length >= 4 && distance(e.points[0], e.points.at(-1)!) < 1e-6);

export function draftEntities(doc: DraftDocument, sheetId?: CadSheetId) {
  if (doc.kind === 'fragment' && !sheetId) return doc.entities;
  const sheet = doc.kind === 'drawing' && doc.sheets.find(s => s.id === sheetId);
  if (!sheet) throw Error('Лист не найден');
  return sheet.entities;
}

export function validateGeometry(e: DraftGeometry) {
  checkLettering(e.lettering);
  checkDimension(e.measure);
  if (!draftTypes.includes(e.type) || !strokes.includes(e.style)) throw Error('Неизвестный тип объекта или стиль линии');
  const p = e.points;
  const count = { point:1, text:1, radius:1, diameter:1, line:2, axis:2, rectangle:2, polygon:2, circle:2,
    ellipse:2, arc:3, linear:3, angular:4, leader:2, polyline:0 }[e.type];
  if (!Array.isArray(p) || (count ? p.length !== count : p.length < 2)
    || p.some(pt => !Array.isArray(pt) || pt.length !== 2 || !pt.every(x => Number.isFinite(x) && Math.abs(x) <= 1e6)))
    throw Error('Проверьте координаты точек');
  const eps = 1e-5;
  const [a,b,c,d] = p;
  if (b && distance(a,b) < eps || e.type === 'polyline' && p.some((q,i) => i && distance(q,p[i-1]) < eps))
    throw Error('Точки должны различаться');
  if (e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'linear') {
    const zeroX = Math.abs(b[0]-a[0]) < eps, zeroY = Math.abs(b[1]-a[1]) < eps;
    if (e.type === 'linear' ? (e.direction === 'horizontal' && zeroX || e.direction === 'vertical' && zeroY) : zeroX || zeroY)
      throw Error('Размер должен быть больше нуля');
  }
  if (e.type === 'polygon' && !(Number.isInteger(e.sides) && e.sides! >= 3 && e.sides! <= 120))
    throw Error('Укажите от 3 до 120 вершин');
  if (e.type === 'angular' || e.type === 'arc') {
    const sweep = Math.abs(angle(a,b)-angle(a,c));
    if (e.type==='arc' && Math.abs(distance(a,b)-distance(a,c))>eps) throw Error('Конец дуги вне окружности');
    if (distance(a,c) < eps || sweep < eps || 2*Math.PI-sweep < eps || (d && distance(a,d) < eps))
      throw Error('Укажите ненулевой угол и радиус');
  }
  if ((e.type === 'text' || e.type === 'leader') && (typeof e.text !== 'string' || !e.text.trim() || e.text.length > 240))
    throw Error('Введите текст длиной до 240 символов');
  if (e.direction !== undefined && !['aligned','horizontal','vertical'].includes(e.direction)
    || e.centerMark !== undefined && (!isRound(e) || typeof e.centerMark !== 'boolean')
    || e.solid !== undefined && (!canHatch(e) || typeof e.solid !== 'boolean')
    || e.hatch !== undefined && (!canHatch(e) || typeof e.hatch !== 'boolean'))
    throw Error('Недопустимый параметр объекта');
}

function validateEntities(entities: DraftEntity[], ids: Set<string>) {
  if (!Array.isArray(entities)) throw Error('Нет списка объектов');
  checkSectionGroups(entities);
  const round = new Set(entities.filter(isRound).map(e => e.id));
  const byId = new Map(entities.map(e=>[e.id,e]));
  for (const e of entities) {
    if (typeof e.id !== 'string' || !e.id || ids.has(e.id)) throw Error('Неоднозначный объект чертежа');
    ids.add(e.id);
    validateGeometry(e);
    if (e.links !== undefined) {
      if (!Array.isArray(e.links) || !['linear','angular'].includes(e.type) || e.links.length !== e.points.length-1)
        throw Error('Неверные ссылки размера');
      e.links.forEach((ref,i)=>{
        if (ref!==null && distance(e.points[i],resolveAnchor(byId.get(ref.id),ref))>1e-5)
          throw Error('Размер не соответствует точке привязки');
      });
    }
    if (e.type === 'radius' || e.type === 'diameter') {
      if (!e.source || !round.has(e.source)) throw Error('Не найдена измеряемая окружность или дуга');
    } else if (e.source !== undefined) throw Error('Лишняя ссылка на объект');
  }
}

export function validateDraft(doc: DraftDocument) {
  const ids = new Set<string>();
  if (doc.kind === 'fragment') {
    validateEntities(doc.entities, ids);
    checkLayers(doc.layers,doc.entities);
    checkDrawingState(doc);if(doc.equations)verifyRules(doc.entities,doc.equations.rules);
    return;
  }
  if (!Array.isArray(doc.sheets) || !doc.sheets.length) throw Error('В чертеже нужен хотя бы один лист');
  for (const s of doc.sheets) {
    if (typeof s.id !== 'string' || !s.id || ids.has(s.id) || typeof s.name !== 'string'
      || !Object.hasOwn(sheetFormats, s.format) || !['portrait','landscape'].includes(s.orientation)
      || !Number.isFinite(s.scale) || s.scale < 0.001 || s.scale > 1000
       ) throw Error('Проверьте формат листа');
    checkStamp(s.stamp);
    ids.add(s.id);
    validateEntities(s.entities, ids);
    checkLayers(s.layers,s.entities);
    checkPatterns(s.entities,s.patterns);
    checkDrawingState(s);if(s.equations)verifyRules(s.entities,s.equations.rules);
  }
}

export interface DraftAnchor {
  id: CadDraftId;
  role: 'start'|'end'|'middle'|'center'|'cornerX'|'cornerY'|'arcStart'|'arcEnd'|'left'|'right'|'top'|'bottom';
}
const mid=(a:Point,b:Point):Point=>[(a[0]+b[0])/2,(a[1]+b[1])/2];

/** Named model points only. Coincident anchors with different owners stay unbound. */
export function anchors(e:DraftEntity): Partial<Record<DraftAnchor['role'],Point>> {
  const [a,b,c]=e.points;
  switch(e.type) {
    case 'line': case 'axis': return { start:a, end:b, middle:mid(a,b) };
    case 'polyline': {
      if(e.points.length===4)return {start:a,end:e.points[3],middle:mid(b,c)};
      if(e.points.length===5&&boreSection(e.points))return {start:a,end:e.points[4],middle:mid(b,e.points[3])};
      return {};
    }
    case 'rectangle': return { start:a, end:b, cornerX:[b[0],a[1]],cornerY:[a[0],b[1]],center:mid(a,b) };
    case 'point': return { start:a };
    case 'arc': return { center:a, arcStart:b, arcEnd:c };
    case 'circle': case 'ellipse': {
      const x=e.type==='circle' ? distance(a,b) : Math.abs(b[0]-a[0]);
      const y=e.type==='circle' ? x : Math.abs(b[1]-a[1]);
      return {center:a,left:[a[0]-x,a[1]],right:[a[0]+x,a[1]],top:[a[0],a[1]+y],bottom:[a[0],a[1]-y]};
    }
    default: return {};
  }
}

export function linkDimension(g:DraftGeometry, list:DraftEntity[]):DraftGeometry {
  if (g.type!=='linear' && g.type!=='angular') return g;
  const links=g.points.slice(0,-1).map(p=>{
    const candidates:DraftAnchor[]=[];
    for(const entity of list) {
      for(const [role,point] of Object.entries(anchors(entity))) {
        if(distance(p,point)<1e-6) candidates.push({id:entity.id,role:role as DraftAnchor['role']});
      }
    }
    return candidates.length===1 ? candidates[0] : null;
  });
  return links.some(Boolean)?{...g,links}:g;
}

export function resolveAnchor(source:DraftEntity | undefined, ref:DraftAnchor):Point {
  const target=source && anchors(source)[ref.role];
  if (!target || !Array.isArray(target)) throw Error('Точка привязки размера не найдена');
  return target as unknown as Point;
}

export function canonicalGeometry(g:DraftGeometry):DraftGeometry {
  if(g.type!=='arc' || g.points.length!==3) return g;
  const [a,b,c]=g.points;
  if(distance(a,c)<1e-5) throw Error('Конец дуги не может быть её центром');
  return {...g,points:[a,b,polar(a,distance(a,b),angle(a,c))]};
}
