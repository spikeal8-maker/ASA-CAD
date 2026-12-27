import { createContext } from 'react';
import type { CadEditorMode } from '../../browser/editorModes';
import type { CadDocument } from '../../contracts/document';
import type { HostedDraftAccess } from '../../host/HostedDraftAccess';

export const LabMode = createContext<{
  projectId:string; mode: CadEditorMode; select(mode: CadEditorMode): void;
  access: HostedDraftAccess; verify(): Promise<string>; loaded(document: CadDocument): void;
  title?: string; setTitle(title: string): void;
  prepare:{current:(()=>Promise<boolean>)|null};
  saved:{read?:()=>number|null;editor?:CadEditorMode;forDrawing?:boolean};
  renderPreview(document:CadDocument,signal:AbortSignal):Promise<string|undefined>;
} | null>(null);
