import { useCallback, useLayoutEffect, useRef } from 'react';

/** Use the same guarded save as the button, once per idle edit. A rejected
 * write requires another edit, explicit Save or connectivity restoration.
 * Never persist temporary tool values or bypass the leave dialog. */
export function useLabAutosave(
  enabled: boolean, fingerprint: string, commit: () => Promise<boolean>,
) {
  const attempted = useRef(false);
  const submitted = useRef<Promise<boolean> | null>(null);
  const latest = useRef(commit);
  useLayoutEffect(() => { latest.current = commit; }, [commit]);
  useLayoutEffect(() => { attempted.current = false; }, [fingerprint]);
  const save = useCallback(() => {
    const request = latest.current();
    // The guard joins an active PUT. A second click after another edit
    // still belongs to the first revision. Leave the new edit queued.
    if (request !== submitted.current) {
      submitted.current = request;
      attempted.current = true;
    }
    return request;
  }, []);
  useLayoutEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      if (!attempted.current) timer = window.setTimeout(flush, 2500);
    };
    function flush() {
      if (attempted.current) return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
        schedule();
        return;
      }
      void save();
    }
    const reconnect = () => { attempted.current = false; schedule(); };
    const visibility = () => { if (document.hidden) flush(); };
    schedule();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', reconnect);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', reconnect);
    };
  }, [enabled, fingerprint, save]);
  return save;
}
