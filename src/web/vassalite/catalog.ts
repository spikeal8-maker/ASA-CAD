import type { Primitive, PrimitiveKind } from '../../contracts/primitive';

export const colors = [
  '#e9968c', '#fbc59a', '#f8e6b7', '#c8e4bd', '#b0e8ef', '#85cde6', '#aebeed', '#d3bfe5', '#efb1d4', '#e2c095', '#fafafa', '#a7adb1',
  '#e91d2d', '#f5831f', '#ffdd1a', '#46b749', '#75cedb', '#009fd7', '#3b55a3', '#7e3f98', '#d70b8c', '#a97b50', '#dde2e4', '#61676a',
  '#951a21', '#e35b22', '#e1ad34', '#126936', '#1c505a', '#0076a9', '#192e62', '#492e72', '#901c53', '#603913', '#bfc7cc', '#2b2e31',
];

/** Palette and tool defaults. Dimensions are in millimetres. */
const shapes: [PrimitiveKind, string, number, number, number, number][] = [
  ['box', 'Брусок', 12, 60, 40, 10],
  ['cylinder', 'Цилиндр', 13, 24, 24, 24],
  ['sphere', 'Шар', 17, 30, 30, 30],
  ['cone', 'Конус', 19, 28, 28, 32],
  ['hexagon', 'Шестигранник', 30, 30, 34, 20],
  ['star', 'Звезда', 14, 36, 34, 8],
  ['triangle', 'Призма', 15, 36, 30, 22],
  ['tube', 'Труба', 13, 30, 30, 24],
  ['heart', 'Сердце', 32, 32, 30, 8],
  ['torus', 'Тор', 17, 32, 32, 8],
  ['dome', 'Полусфера', 20, 32, 32, 16],
  ['cross', 'Крест', 17, 30, 30, 8],
  ['octagon', 'Восьмигранник', 30, 30, 30, 16],
];
export interface Tile { name: string; color: string; value: Primitive }
function tile([kind, name, index, width, length, height]: typeof shapes[number], cut = false): Tile {
  return { name: cut ? kind === 'box' ? 'Прямоугольный вырез' : kind === 'sphere' ? 'Сферический вырез' : 'Круглое отверстие' : name,
    color: colors[index], value: { kind, cut, x: 0, y: 0, width: cut ? 12 : width, length: cut ? 12 : length,
      height, angle: 0, wall: kind === 'torus' ? 8 : 4 } };
}
export const catalog = [tile(shapes[0], true), tile(shapes[1], true), tile(shapes[2], true), ...shapes.map(shape => tile(shape))];

export const architecture:Tile[]=[
  tile(['roof','Крыша',15,24,20,12]),tile(['arch','Арка',17,16,12,20]),
  tile(['wedge','Клин',18,24,20,12]),tile(['lancet','Стрельчатая арка',19,8,12,18]),
  tile(['parapet','Стена с зубцами',22,60,5,24]),
];
export const allTiles=[...catalog,...architecture];
export const titleFor = (p: Primitive) => allTiles.find(t => !t.value.cut && t.value.kind === p.kind)!.name;

export function tintFor(documentId: string, bodyId?: string) {
  try {
    const color = bodyId && localStorage.getItem('asa-3d-tint:' + JSON.stringify([documentId, bodyId]));
    if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  } catch { /* Private mode */ }
  return colors[12];
}
export function rememberTint(documentId: string, bodyId: string, color: string) {
  try { localStorage.setItem('asa-3d-tint:' + JSON.stringify([documentId, bodyId]), color); } catch { /* Current view only */ }
}
