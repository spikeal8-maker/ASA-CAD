import type { Primitive, PrimitiveKind } from '../../contracts/primitive';

export const colors = ['#f0443c','#ff8423','#ffcf24','#8bd530','#19bd8b','#00bfcb',
  '#188bef','#505bea','#924fe7','#ef5b9a','#a26542','#333943','#919eae','#f7f7f7'];

/** Palette and tool defaults. Dimensions are in millimetres. */
const shapes: [PrimitiveKind, string, number, number, number, number][] = [
  ['box', 'Брусок', 0, 60, 40, 10],
  ['cylinder', 'Цилиндр', 1, 24, 24, 24],
  ['sphere', 'Шар', 6, 30, 30, 30],
  ['cone', 'Конус', 4, 28, 28, 32],
  ['hexagon', 'Шестигранник', 5, 30, 34, 20],
  ['star', 'Звезда', 2, 36, 34, 8],
  ['triangle', 'Призма', 7, 36, 30, 22],
  ['tube', 'Труба', 8, 30, 30, 24],
  ['heart', 'Сердце', 9, 32, 30, 8],
  ['torus', 'Тор', 4, 32, 32, 8],
  ['dome', 'Полусфера', 5, 32, 32, 16],
  ['cross', 'Крест', 6, 30, 30, 8],
  ['octagon', 'Восьмигранник', 1, 30, 30, 16],
];
export interface Tile { name: string; color: string; value: Primitive }
function tile([kind, name, index, width, length, height]: typeof shapes[number], cut = false): Tile {
  return { name: cut ? kind === 'box' ? 'Прямоугольный вырез' : 'Круглое отверстие' : name,
    color: colors[index], value: { kind, cut, x: 0, y: 0, width: cut ? 12 : width, length: cut ? 12 : length,
      height, angle: 0, wall: kind === 'torus' ? 8 : 4 } };
}
export const catalog = [tile(shapes[0], true), tile(shapes[1], true), ...shapes.map(shape => tile(shape))];

export const titleFor = (p: Primitive) => catalog.find(t => !t.value.cut && t.value.kind === p.kind)!.name;

export function tintFor(documentId: string, bodyId?: string) {
  try {
    const color = bodyId && localStorage.getItem('asa-3d-tint:' + JSON.stringify([documentId, bodyId]));
    if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  } catch { /* Private mode */ }
  return colors[0];
}
export function rememberTint(documentId: string, bodyId: string, color: string) {
  try { localStorage.setItem('asa-3d-tint:' + JSON.stringify([documentId, bodyId]), color); } catch { /* Current view only */ }
}
