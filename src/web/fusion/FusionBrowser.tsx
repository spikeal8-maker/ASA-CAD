import { useEffect, useState, type ReactNode } from 'react';
import { useTree } from './useTree';

interface BrowserProps {
  children: ReactNode;
  choosingPlane: boolean;
  editingSketch: boolean;
}

export function FusionBrowser({ children, choosingPlane, editingSketch }: BrowserProps) {
  const [open, setOpen] = useTree();
  const [minimized, setMinimized] = useState(false);
  useEffect(() => {
    if (!choosingPlane && !editingSketch) return;
    if (matchMedia('(max-width:899px)').matches) setOpen(false);
    setMinimized(false);
  }, [choosingPlane, editingSketch, setOpen]);

  const toggle = open ? 'Свернуть обозреватель' : 'Развернуть обозреватель';
  const minimize = minimized ? 'Показать дерево' : 'Скрыть дерево';
  return (
    <aside className={open ? 'live-tree' : 'live-tree collapsed'} aria-label="Обозреватель">
      <header>
        <button
          type="button" aria-label={toggle} title={toggle} aria-expanded={open}
          onClick={() => { setOpen(!open); setMinimized(false); }}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
            <path fill="currentColor" d="M7 4 1.5 8 7 12Zm6 0L7.5 8l5.5 4Z" />
          </svg>
          <span>ОБОЗРЕВАТЕЛЬ</span>
        </button>
        {open && (
          <button
            type="button" aria-label={minimize} title={minimize} aria-expanded={!minimized}
            onClick={() => setMinimized(!minimized)}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path stroke="currentColor" strokeWidth="2" d={minimized ? 'M2 7h10M7 2v10' : 'M2 7h10'} />
            </svg>
          </button>
        )}
      </header>
      {open && <div hidden={minimized} className="live-tree-body">{children}</div>}
    </aside>
  );
}
