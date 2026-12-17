import { useEffect, useRef } from 'react';

/**
 * A disabled toolbar button drops focus to <body>, outside the React editor
 * root. Re-dispatch Escape through the shared editor surface so selection is
 * cleared on the first press and the active Fusion command cancels on the next.
 */
export function useFusionDocumentEscape(activeCommand: string | null, cancel: () => void) {
  const latest = useRef({ activeCommand, cancel });
  latest.current = { activeCommand, cancel };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const current = latest.current;
      if (event.key !== 'Escape' || event.defaultPrevented || !current.activeCommand) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('.live-parameters,.live-context,input,textarea,select,[role="dialog"],[role="menu"],.cad-app')) return;
      event.preventDefault();
      const editor = document.querySelector<HTMLElement>('.cad-app');
      if (editor) editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      else current.cancel();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
}
