import type { LiveLineSnap } from './LiveLineInteraction';

export const snapNames: Record<LiveLineSnap['kind'], string> = {
  endpoint: 'Конечная точка', 'chain-start': 'Замкнуть цепочку',
  horizontal: 'Горизонтально', vertical: 'Вертикально',
  origin: 'Начало координат · координатная привязка',
  midpoint: 'Середина · координатная привязка',
};

export interface LineInputBox { left: number; top: number; width: number; height: number }
interface ScreenPoint { x: number; y: number }
interface ProtectedPoint extends ScreenPoint { margin: number }
interface Size { width: number; height: number }

export function lineOverlayPosition(size: Size, at: ScreenPoint, width = 152) {
  return {
    left: Math.max(8, Math.min(size.width - width - 8, at.x - width / 2)),
    top: Math.max(8, Math.min(size.height - 38, at.y - 14)),
  };
}

export function placeLineControl(
  size: Size, at: ScreenPoint, width: number,
  protectedPoints: readonly ProtectedPoint[], occupied: readonly LineInputBox[],
  start: ScreenPoint, end: ScreenPoint,
): LineInputBox | null {
  const height = width === 28 ? 28 : 26;
  if (size.width < width + 16 || size.height < height + 16) return null;
  const candidates = [at];
  for (const anchor of [end, start]) {
    for (const [x, y] of [[110, 48], [-110, 48], [110, -48], [-110, -48], [0, 72], [0, -72]]) {
      candidates.push({ x: anchor.x + x, y: anchor.y + y });
    }
  }
  for (const x of [8 + width / 2, size.width - width / 2 - 8]) {
    for (const y of [24, size.height - 24]) candidates.push({ x, y });
  }
  const boxes = candidates.map(point => ({ ...lineOverlayPosition(size, point, width), width, height }));
  // Protection applies to construction points (halo) and the last canvas pick
  // (hit area only), so controls never chase or trap a pointer at the edge.
  return boxes.find(box => !protectedPoints.some(point =>
    point.x >= box.left - point.margin && point.x <= box.left + box.width + point.margin
    && point.y >= box.top - point.margin && point.y <= box.top + box.height + point.margin)
    && !occupied.some(other => box.left < other.left + other.width + 4 && box.left + box.width + 4 > other.left
      && box.top < other.top + other.height + 4 && box.top + box.height + 4 > other.top)) ?? null;
}
