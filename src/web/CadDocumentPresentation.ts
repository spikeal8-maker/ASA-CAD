import type { CadDocumentKind } from '../contracts/document';

export const documentNames: Record<CadDocumentKind, string> = {
  part: 'Деталь',
  assembly: 'Сборка',
  drawing: 'Чертеж',
  fragment: 'Фрагмент',
  specification: 'Спецификация',
  text: 'Текстовый документ',
};

export const documentDescriptions: Record<CadDocumentKind, string> = {
  part: 'Эскиз и объёмная модель',
  assembly: 'Состав и положение деталей',
  drawing: 'Лист, размеры и оформление',
  fragment: '2D-геометрия без рамки',
  specification: 'Состав изделия и позиции',
  text: 'Пояснительная записка',
};

export function documentKindIcon(kind: CadDocumentKind): string {
  switch (kind) {
    case 'part': return '◇';
    case 'assembly': return '⬡';
    case 'drawing': return '▱';
    case 'fragment': return '⌗';
    case 'specification': return '≣';
    case 'text': return '¶';
  }
}
