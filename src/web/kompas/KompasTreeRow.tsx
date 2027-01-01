import React from 'react';
import type { CadPlaneName } from '../../contracts/commands';
import { GuideEye } from './KompasGuides';
import { KIcon } from './KompasIcon';

interface RowProps {
  depth: number;
  icon: string;
  iconClass?: string;
  label: string;
  expanded?: boolean;
  onToggle?(): void;
  disclosure?: Record<string, string>;
  selected?: boolean;
  guide?: CadPlaneName | 'origin';
  dot?: boolean;
  aux?: string;
  onClick?(): void;
  onDoubleClick?(): void;
  menu?():void;
  data?: Record<string, string | undefined>;
  children?: React.ReactNode;
}

/** KOMPAS tree row with visibility and auxiliary columns. */
export function Row(props: RowProps) {
  const hasToggle = props.expanded !== undefined;
  return (
    <div
      className={`k-tree-row${props.selected ? ' k-sel' : ''}`}
      role="treeitem"
      aria-level={props.depth + 1}
      aria-selected={Boolean(props.selected)}
      aria-expanded={hasToggle ? props.expanded : undefined}
      tabIndex={props.onClick ? 0 : undefined}
      onKeyDown={e => {
        if (e.target !== e.currentTarget || !props.onClick || !['Enter', ' '].includes(e.key)) return;
        e.preventDefault();
        props.onClick();
      }}
      onContextMenu={props.menu?e=>{e.preventDefault();e.stopPropagation();props.menu!();}:undefined}
      onClick={props.onClick}
      onDoubleClick={props.onDoubleClick}
      {...props.data}
    >
      <span className="k-c-eye">
        {props.guide && <GuideEye name={props.guide} label={props.label} />}
      </span>
      <span className="k-c-aux">{props.aux ?? ''}</span>
      <span className="k-c-main" style={{ paddingLeft: 6 + props.depth * 14 }}>
        {hasToggle ? (
          <button type="button" className="k-tri" {...props.disclosure} aria-expanded={props.expanded} aria-label={`${props.expanded ? 'Свернуть' : 'Развернуть'} ${props.label}`}
            onClick={(event) => { event.stopPropagation(); props.onToggle?.(); }}>
            <KIcon name="caret" size={9} />
          </button>
        ) : <span className="k-tri-sp" />}
        <KIcon name={props.icon} size={16} className={props.iconClass} />
        {props.dot && <span className="k-odot">●</span>}
        <span className="k-lbl" title={props.label}>{props.label}</span>
        {props.children}
      </span>
    </div>
  );
}
