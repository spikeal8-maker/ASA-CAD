export const names: Readonly<Record<string, string>> = {
 'part.sketch.create': 'Создать эскиз',
 'sketch.line': 'Отрезок',
 'sketch.arc': 'Дуга',
 'sketch.rectangle': 'Прямоугольник',
 'sketch.circle': 'Окружность',
 'sketch.offset': 'Смещение',
 'sketch.fillet': 'Скругление',
 'part.extrude': 'Выдавливание',
 'part.cutExtrude': 'Выдавливание — вырез',
 'part.fullFillet': 'Полное скругление',
 'part.fillet': 'Скругление',
 'part.chamfer': 'Фаска',
 'dimension.edit': 'Изменить размер',
};

export const constraintHints: Readonly<Record<string, string>> = {
 'constraint.coincident': 'Укажите две конечные точки, которые должны совпадать.',
 'constraint.parallel': 'Последовательно выберите два отрезка.',
 'constraint.perpendicular': 'Последовательно выберите два отрезка.',
 'constraint.tangent': 'Выберите отрезок и окружность.',
 'constraint.concentric': 'Выберите две окружности с общим центром.',
 'constraint.equal': 'Выберите два отрезка одинаковой длины.',
 'constraint.symmetric': 'Укажите две точки, затем отрезок — ось симметрии.',
 'constraint.pointOnCurve': 'Укажите конец одного отрезка, затем другой отрезок.',
};
