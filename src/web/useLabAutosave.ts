import { useCallback, useLayoutEffect, useRef } from 'react';

const minute = 60_000;

interface AutosaveOptions {
  dirty: boolean;
  ready: boolean;
  fingerprint: string;
  retryAt?: number;
  commit(automatic: boolean): Promise<boolean>;
}

/** Keep the first dirty deadline across edits, recomputes and editor changes.
 * The button and explicit leave actions always go straight to the same guard. */
export function useLabAutosave({ dirty, ready, fingerprint, retryAt, commit }: AutosaveOptions) {
  const deadline = useRef<number | null>(null);
  const attempted = useRef(false);
  const submitted = useRef<Promise<boolean> | null>(null);
  const latest = useRef(commit);
  useLayoutEffect(() => { latest.current = commit; }, [commit]);
  useLayoutEffect(() => { attempted.current = false; }, [fingerprint]);
  const save = useCallback((automatic = false) => {
    const request = latest.current(automatic);
    // The guard joins an active PUT. A second click after another edit
    // still belongs to the first revision. Leave the new edit queued.
    if (request !== submitted.current) {
      submitted.current = request;
      attempted.current = true;
      deadline.current = Date.now() + minute;
    }
    return request;
  }, []);
  useLayoutEffect(() => {
    if (!dirty) {
      deadline.current = null;
      attempted.current = false;
      return;
    }
    if (!ready) return;
    deadline.current ??= Date.now() + minute;
    let timer: number | undefined;
    function check() {
      window.clearTimeout(timer);
      if (deadline.current === null || (attempted.current && retryAt === undefined)) return;
      const delay = Math.max(deadline.current, retryAt ?? 0) - Date.now();
      if (delay > 0) timer = window.setTimeout(check, Math.min(delay, minute));
      else if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
        // A leave/conflict prompt can close without rendering the editor.
        timer = window.setTimeout(check, 1000);
      } else void save(true);
    }
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, [dirty, ready, fingerprint, retryAt, save]);
  return save;
}
