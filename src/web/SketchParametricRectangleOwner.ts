import type { CadApplication } from '../contracts/application';
import { centeredRectangle, rectangleDimensions } from '../contracts/rectangleCommands';
import type { CadSketchEntityId, CadSketchId } from '../contracts/ids';

export interface ParametricRectangleCommitResult {
  ok: boolean;
  error?: string;
}

/** Numeric entry adds driving dimensions to the shared, closed rectangle. */
export async function commitParametricRectangle(
  app: CadApplication,
  sketchId: CadSketchId,
  width: number,
  height: number,
): Promise<ParametricRectangleCommitResult> {
  const rectangle = await app.execute(centeredRectangle(sketchId, width, height));
  if (!rectangle.ok || rectangle.createdIds?.length !== 4) {
    return { ok: false, error: rectangle.error?.message ?? 'Не удалось создать прямоугольник' };
  }

  const edges = rectangle.createdIds as CadSketchEntityId[];
  for (const command of rectangleDimensions(sketchId, edges, width, height)) {
    const dimension = await app.execute(command);
    if (!dimension.ok) return { ok: false, error: dimension.error?.message ?? 'Не удалось создать размеры' };
  }
  return { ok: true };
}
