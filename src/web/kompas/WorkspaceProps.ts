import type { CadApplication } from '../../contracts/application';
import type { CadDocument, CadPartDocument } from '../../contracts/document';
import type { CadUiAction } from '../CadUiAction';

export interface WorkspaceProps {
  doc: Exclude<CadDocument, CadPartDocument>;
  app: CadApplication;
  dirty: boolean;
  setPendingEdit(edit: {apply():Promise<boolean>} | null): void;
  notice: string;
  getAction(id: string): CadUiAction;
}
