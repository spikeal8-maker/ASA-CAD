import { useLayoutEffect, useRef } from 'react';
import type { DraftController } from './useDraftCommands';

/** An edited sheet/object must commit to the document before Ctrl+S or Save-and-leave snapshots it. */
export function useEditForm(c:DraftController, editing:boolean, apply:(form:HTMLFormElement)=>Promise<boolean>) {
  const latest = useRef(apply);
  latest.current = apply;
  const {setPendingEdit}=c;
  useLayoutEffect(()=>()=>{ if (editing) setPendingEdit(null); },[editing,setPendingEdit]);
  async function commit(form:HTMLFormElement) {
    if (!form.reportValidity() || !await latest.current(form)) return false;
    setPendingEdit(null); return true;
  }
  return {
    onChange(e: React.FormEvent<HTMLFormElement>) {
      const form=e.currentTarget;
      if(editing) setPendingEdit({apply:()=>commit(form)});
    },
    onSubmit(e:React.FormEvent<HTMLFormElement>) {
      e.preventDefault(); void commit(e.currentTarget);
    },
  };
}
