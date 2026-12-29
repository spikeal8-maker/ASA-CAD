export const inspectionLabels = {
  'part.removeFaces':'Удалить грани',
  'part.replaceFace':'Заменить грани',
  'part.interference':'Проверка коллизий',
  'part.checkTangency': 'Проверка гладкости',
  'part.checkContinuity': 'Проверка непрерывности',
  'part.measureDeviation': 'Взаимное отклонение',
  'part.print': 'Печать',
  'part.printPreview': 'Предварительный просмотр',
  'part.resizeFillet': 'Изменить размер скругления',
  'part.resizeFace': 'Изменить размер грани',
  'part.objectInfo': 'Информация об объекте',
  'part.measureDistanceAngle': 'Расстояние и угол',
  'part.sectionAnalysis': 'Сечение',
  'sketch.measureCurve': 'Длина кривой',
  'sketch.measureProfile': 'МЦХ плоских фигур',
  'sketch.measureRevolution': 'Расчет МЦХ тел вращения',
  'sketch.checkPositions':'Проверка связей обозначений позиций',
  'sketch.checkOverlap': 'Проверка наложения элементов',
  'sketch.checkDimensions': 'Проверка размеров',
  'sketch.clearChecks': 'Удалить результаты проверок',
  'sketch.showConstraints': 'Показать ограничения',
  'sketch.setDimension': 'Установить значение размера',
  'sketch.checkHelp': 'Справка по проверкам',
} as const;
export const surfaceLabels={
  'part.analysis.comb':'Гребёнка кривизны',
  'part.analysis.curvature':'Карта кривизны',
  'part.analysis.draft':'Анализ уклонов',
  'part.analysis.reflection':'Анализ отражений',
  'part.analysis.iso':'Анализ изопараметрических кривых',
  'part.analysis.zebra':'Зебра-анализ',
  'part.analysis.access':'Анализ доступности',
  'part.analysis.radius':'Анализ минимального радиуса',
} as const;
export type SurfaceId=keyof typeof surfaceLabels;
export const splitLabels={'part.splitFace':'Разделить грань','part.splitSilhouette':'Разделение по силуэту'} as const;
export type Inspector = keyof typeof inspectionLabels|SurfaceId|keyof typeof splitLabels;
export const isSurface=(id:Inspector):id is SurfaceId=>Object.hasOwn(surfaceLabels,id);
export const isSplit=(id:Inspector)=>id==='part.splitFace'||id==='part.splitSilhouette';
export const isFaceEdit=(id:Inspector)=>id==='part.removeFaces'||id==='part.replaceFace'||isSplit(id);
export const sharedAnalysis=(id:Inspector)=>isSurface(id)||id==='part.interference'||id==='part.sectionAnalysis';
