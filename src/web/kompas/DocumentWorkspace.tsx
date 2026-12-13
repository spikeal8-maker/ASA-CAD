import type { WorkspaceProps } from './WorkspaceProps';
import { DrawingWorkspace } from './drawing/DrawingWorkspace';
import { EngineeringNotes } from './EngineeringNotes';
import './document-workspace.css';

export function DocumentWorkspace(props: WorkspaceProps) {
  const {doc} = props;
  if (doc.kind === 'drawing' || doc.kind === 'fragment') return <DrawingWorkspace {...props} doc={doc} />;
  return <EngineeringNotes {...props} doc={doc} />;
}
