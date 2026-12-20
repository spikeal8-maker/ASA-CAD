/** Shared wording for the support check and its in-canvas error notice. */
export const sketchSupportErrors = {
  cylinder: 'Боковая поверхность цилиндра изогнута. Выберите плоский торец.',
  curved: 'Для эскиза выберите плоскую грань или базовую плоскость.',
};
export function isSketchSupportError(message?: string | null) {
  return message === sketchSupportErrors.cylinder || message === sketchSupportErrors.curved;
}
