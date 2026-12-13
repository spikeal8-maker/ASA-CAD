import { useEffect, useRef, useState } from 'react';
import { applyPartDevFixture } from './devFixtures';
import type { usePartSketchWorkspace } from './usePartSketchWorkspace';
import type { CadApplication } from '../contracts/application';

export function useDevFixture(app: CadApplication, devFixture: Parameters<typeof applyPartDevFixture>[1] | null,
  workspace: ReturnType<typeof usePartSketchWorkspace>, setActivePanel: (panel:'tree') => void, setNotice:(text:string)=>void) {
  const { enterSketch, resetToWorkspace, resetTransient } = workspace;
  const fixtureStartedRef = useRef(false);
  const [fixtureStatus, setFixtureStatus] = useState<'none' | 'loading' | 'ready' | 'error'>(devFixture ? 'loading' : 'none');
  useEffect(() => {
    if (!devFixture || fixtureStartedRef.current) return;
    fixtureStartedRef.current = true;
    let active = true;
    setFixtureStatus('loading');
    setActivePanel('tree');
    resetTransient();
    setNotice('Fixture '+devFixture+': загрузка…');
    void applyPartDevFixture(app, devFixture).then(result => {
      if (!active) return;
      if (result.activeSketchId) enterSketch(result.activeSketchId);
      else { resetToWorkspace(result.workspace); setActivePanel('tree'); }
      setFixtureStatus(result.expectedRecomputeStatus === 'error' ? 'error' : 'ready');
      setNotice(result.message);
    }).catch((error: unknown) => {
      if (!active) return;
      setFixtureStatus('error');
      setNotice('Fixture '+devFixture+' failed: '+(error instanceof Error ? error.message : String(error)));
    });
    return () => { active = false; };
  },[app, devFixture, enterSketch, resetToWorkspace, resetTransient]);
  return fixtureStatus;
}
