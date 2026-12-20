import { useSyncExternalStore } from 'react';
import {
  choosingPlane, guidesHidden, setGuides, subscribeReferences,
  type GuideGroup,
} from '../viewport/referenceVisibility';
import { KIcon } from './KompasIcon';

export function GuideEye({ name, label }: { name: GuideGroup; label: string }) {
  const visible = useSyncExternalStore(subscribeReferences, () => !guidesHidden(name));
  const picking = useSyncExternalStore(subscribeReferences, choosingPlane);
  const action = (visible ? 'Скрыть' : 'Показать') + ' · ' + label;
  return (
    <button type="button" className="k-eye-btn" aria-label={action} data-tip={action}
      aria-pressed={visible} disabled={picking}
      onClick={event => { event.stopPropagation(); setGuides(name, !visible); }}>
      <KIcon name={visible ? 'eye' : 'hide'} size={14} />
    </button>
  );
}
