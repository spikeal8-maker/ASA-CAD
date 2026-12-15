import { useEffect, useRef, type ReactNode } from 'react';
import type { CadDocumentKind } from '../contracts/document';
import { documentDescriptions, documentNames } from './CadDocumentPresentation';
import './styles/document-picker.css';

const artwork: Record<CadDocumentKind, ReactNode> = {
  part: <><path fill="#d2e8fc" d="M5 13 21 5l15 8-16 9z"/><path fill="#81b7ea" d="M5 13v14l15 9V22z"/>
    <path d="M20 22v14l16-9V13" fill="#4891d7"/><ellipse cx="20" cy="13" rx="6" ry="3" fill="white"/></>,
  assembly: <><path fill="#a2cde9" d="m3 24 12-7 12 7-12 7zm0 0v5l12 7 12-7v-5m-12 7v5"/>
    <path fill="#fbdb98" stroke="#ad731c" d="m15 11 11-6 11 6-11 6zm0 0v8l11 6 11-6v-8m-11 6v8"/></>,
  drawing: <><path fill="white" d="M3 6h34v28H3z"/><path d="M7 9h27v22H7zM20 31v-6h14m-8 0v6"/>
    <path d="M11 22v-8h8v4h6v4z" fill="#9ad1fc"/><path stroke="#de842d" d="M29 13v10m-2-9h4m-4 8h4"/></>,
  fragment: <><path strokeDasharray="3 3" d="M3 24h34M16 4v32"/><path fill="#d5efed" stroke="#16817b" d="M6 24a10 10 0 0 1 10-10h5V7h10v25H6z"/><circle cx="16" cy="24" r="4" fill="white"/></>,
  text: <><path fill="white" d="M8 3h18l7 7v27H8zM26 3v8h7"/><path d="M13 18v-3h14v3m-7-3v10m-3 0h6M13 30h14"/></>,
  specification: <><path fill="white" d="M4 6h32v28H4z"/><path fill="#cfeae4" d="M4 6h32v8H4z"/>
    <path d="M11 6v28M28 6v28M4 21h32M4 28h32"/></>,
};

export function DocumentKinds({ selected, choose }: { selected?: CadDocumentKind; choose(kind: CadDocumentKind): void }) {
  return <div className="document-kind-grid cad-kinds">
    {(['part','assembly','drawing','fragment','text','specification'] as const).map(kind =>
      <button key={kind} type="button" aria-pressed={selected === undefined ? undefined : kind === selected}
        data-kind={kind} onClick={() => choose(kind)}>
        <svg viewBox="0 0 40 40" fill="none" stroke="#276197" strokeWidth="1.45" strokeLinejoin="round" aria-hidden>{artwork[kind]}</svg>
        <span><strong>{documentNames[kind]}</strong><small>{documentDescriptions[kind]}</small></span>
      </button>)}
  </div>;
}

export function DocumentModal(props: { title: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="cad-picker new-document-dialog" aria-labelledby="project-dialog-title"
    onCancel={event => { event.preventDefault(); props.onClose(); }}
    onKeyDown={e => e.stopPropagation()} onClick={e => { if (e.target === e.currentTarget) props.onClose(); }}>
    <div><header><h2 id="project-dialog-title">{props.title}</h2>
      <button type="button" aria-label="Закрыть" onClick={props.onClose}>×</button></header>
      {props.children}
    </div>
  </dialog>;
}

export function NewDocumentDialog(props: {
  open: boolean; onClose(): void; onCreate(kind: CadDocumentKind): void | Promise<void>;
}) {
  if (!props.open) return null;
  return <DocumentModal title="Новый документ" onClose={props.onClose}>
    <DocumentKinds choose={props.onCreate} />
  </DocumentModal>;
}
