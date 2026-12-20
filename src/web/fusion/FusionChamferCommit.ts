import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import { commitEdgeBlend } from '../PartEdgeBlend';
import type { CadViewportPick } from '../../contracts/render';
import { fusionChamferStore } from './FusionChamferState';

export interface FusionChamferCommitContext {
  app: CadApplication;
  document: Readonly<CadDocument>;
  selectedPick: CadViewportPick | null;
  done(message: string): void;
  report(message: string): void;
}

/** Keep Fusion and KOMPAS panels in sync with the same atomic edge command. */
export async function commitFusionChamfer(context: FusionChamferCommitContext): Promise<void> {
  const { busy, distance } = fusionChamferStore.snapshot();
  if (busy) return;
  fusionChamferStore.setError(null);
  fusionChamferStore.setBusy(true);
  let message = '';
  try {
    const ok = await commitEdgeBlend(context.app, context.selectedPick, 'chamfer', distance, text => {
      message = text;
      context.report(text);
    });
    if (!ok) {
      fusionChamferStore.fail(message || 'Дождитесь завершения операции');
      return;
    }
    fusionChamferStore.finish();
    context.done(`Фаска ${distance} мм построена локально`);
  } finally {
    if (fusionChamferStore.snapshot().busy) fusionChamferStore.setBusy(false);
  }
}
