import { useEffect, useState } from 'react';
import { CadIcon, type CadIconName } from './CadIcon';

export function TreeBranchRow(props: {
  branchId: 'part-root' | 'origin';
  depth: number;
  icon: CadIconName;
  label: string;
  bold?: boolean;
  expanded: boolean;
  eyeClosed?: boolean;
  onToggle(): void;
}) {
  return (
    <div
      className={`tree-row tree-branch-row ${props.bold ? 'bold' : ''}`}
      style={{ paddingInlineStart: `var(--tree-row-inset, ${10 + props.depth * 18}px)` }}
      data-tree-branch={props.branchId}
    >
      <button
        className="tree-disclosure"
        type="button"
        data-tree-disclosure={props.branchId}
        aria-label={`${props.expanded ? 'Свернуть' : 'Развернуть'} ${props.label}`}
        aria-expanded={props.expanded}
        onClick={props.onToggle}
      >
        <CadIcon name="chevron" size={11} />
      </button>
      <TreeEye closed={props.eyeClosed} />
      <span className="tree-icon"><CadIcon name={props.icon} size={15} /></span>
      <span className="tree-label" title={props.label}>{props.label}</span>
    </div>
  );
}

/** Visibility-state glyph of the Fusion browser; presentation only, real geometry stays in the document. */
export function TreeEye({ closed = false }: { closed?: boolean }) {
  return <span className="tree-eye" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.6" />
      {closed && <path d="m4 4 16 16" />}
    </svg>
  </span>;
}

type FolderProps = {
  grouped: boolean;
  id: 'bodies' | 'sketches' | 'operations';
  label: string;
  reveal?: string | null;
  startOpen?: boolean;
  children: React.ReactNode;
};

/** Defer mounting large folders until first use, then preserve their disclosures. */
export function TreeFolder({ grouped, id, label, reveal, startOpen = true, children }: FolderProps) {
  const [open, setOpen] = useState<boolean | undefined>(startOpen || undefined);
  useEffect(() => { if (reveal) setOpen(true); }, [reveal]);
  if (!grouped) return <>{children}</>;
  return (
    <div className="tree-folder">
      <button
        type="button"
        className="tree-row tree-folder-toggle interactive"
        data-tree-disclosure={id}
        aria-expanded={!!open}
        aria-label={`${open ? 'Свернуть' : 'Развернуть'} ${label}`}
        onClick={() => setOpen(value => !value)}
      >
        <CadIcon name="chevron" size={14} />
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M1 15V3h6l2 2h8v10Z" fill="#c2c7cb" stroke="currentColor" strokeLinejoin="round"/>
          <path d="M1 6h16v9H1Z" fill="#f5f5f5" stroke="currentColor" strokeLinejoin="round"/>
        </svg>
        <span className="tree-label">{label}</span>
      </button>
      {open !== undefined && <div hidden={!open} className="tree-folder-content">{children}</div>}
    </div>
  );
}
