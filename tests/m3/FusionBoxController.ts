import assert from 'node:assert/strict';
import { createEmptyCadDocument, type CadDocument } from '../../src';
import type { CadApplication } from '../../src/contracts/application';
import {
  closeFusionBox, commitFusionBox, getFusionBoxStateFor, openFusionBox,
  registerFusionBoxApplication, syncFusionBoxContext,
} from '../../src/web/fusion/FusionBox';

const ok = assert.ok, eq = assert.deepEqual;
class MockApp {
  doc: CadDocument = createEmptyCadDocument('part', { title: 'before' });
  listeners = new Set<() => void>();
  calls: string[] = [];
  history: CadDocument[] = [];
  throwRebuild = false;
  rebuildOk = true;
  failBox = false;
  throwBoxAfterMutation = false;
  constructor(options: { discard?: boolean } = {}) {
    if (options.discard === false) (this as { discardLastChange?: unknown }).discardLastChange = undefined;
  }
  getDocument() { return this.doc; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  emit() { for (const listener of [...this.listeners]) listener(); }
  async execute(command: { id: string }) {
    this.calls.push(command.id);
    if (command.id === 'feature.box') {
      if (this.failBox) return { ok: false, changed: false, error: { code: 'REJECTED', message: 'box rejected' } };
      this.history.push(structuredClone(this.doc));
      (this.doc as { title: string }).title = 'box-committed';
      this.emit();
      if (this.throwBoxAfterMutation) throw new Error('box threw after mutation');
      return { ok: true, changed: true };
    }
    if (command.id === 'document.rebuild') {
      if (this.throwRebuild) throw new Error('rebuild exploded');
      if (!this.rebuildOk) return { ok: false, changed: false, error: { code: 'REBUILD_FAILED', message: 'rebuild failed' } };
      return { ok: true, changed: false };
    }
    return { ok: false, changed: false };
  }
  async discardLastChange() {
    this.calls.push('discard');
    this.doc = this.history.pop()!;
    this.emit();
    return { ok: true, changed: true };
  }
  async undo() {
    this.calls.push('undo');
    this.doc = this.history.pop()!;
    this.emit();
    return { ok: true, changed: true };
  }
  async redo() { return { ok: true, changed: false }; }
  replaceDocument(document: CadDocument) { this.doc = document; this.emit(); }
}
const appOf = (mock: MockApp) => mock as unknown as CadApplication;

// Registration ownership and cleanup must not clobber another mounted session.
{
  const a = new MockApp(), b = new MockApp();
  const releaseA = registerFusionBoxApplication(appOf(a));
  const releaseB = registerFusionBoxApplication(appOf(b));
  openFusionBox(b.doc);
  eq(getFusionBoxStateFor(b.doc).open, true);
  releaseA();
  eq(getFusionBoxStateFor(b.doc).open, true, 'cleanup A must not clear B');
  openFusionBox();
  eq(getFusionBoxStateFor(b.doc).open, true, 'active session remains B');
  closeFusionBox(b.doc);
  releaseB();
  eq(getFusionBoxStateFor(b.doc).open, false);
}

// Workspace/active-command changes, non-part and same-app document replacement.
{
  const app = new MockApp();
  const release = registerFusionBoxApplication(appOf(app));
  openFusionBox(app.doc);
  syncFusionBoxContext(app.doc, { workspace: 'sketch', activeCommand: null });
  eq(getFusionBoxStateFor(app.doc).open, false, 'sketch workspace closes');
  openFusionBox(app.doc);
  syncFusionBoxContext(app.doc, { workspace: 'solid', activeCommand: 'part.extrude' });
  eq(getFusionBoxStateFor(app.doc).open, false, 'active command closes');
  openFusionBox(app.doc);
  const next = createEmptyCadDocument('part', { title: 'next' });
  app.replaceDocument(next);
  eq(getFusionBoxStateFor(next).open, false, 'document replacement closes');
  openFusionBox(next);
  const silent = createEmptyCadDocument('part', { title: 'silent' });
  app.doc = silent;
  eq(getFusionBoxStateFor(silent).open, false, 'stale snapshot hidden before reset');
  app.emit();
  eq(getFusionBoxStateFor(silent).open, false);
  openFusionBox(silent);
  const drawing = createEmptyCadDocument('drawing', { title: 'drawing' });
  app.replaceDocument(drawing);
  eq(getFusionBoxStateFor(drawing).open, false, 'non-part replacement closes');
  const partAgain = createEmptyCadDocument('part', { title: 'part again' });
  app.replaceDocument(partAgain);
  eq(getFusionBoxStateFor(partAgain).open, false, 'returning to part stays closed');
  // Stale controller/document pair must abort without executing on the replacement.
  openFusionBox(partAgain);
  const newer = createEmptyCadDocument('part', { title: 'newer' });
  app.doc = newer;
  const beforeCalls = app.calls.length;
  await commitFusionBox(partAgain);
  eq(app.calls.length, beforeCalls, 'stale commit must not execute');
  eq(app.doc, newer);
  eq(getFusionBoxStateFor(newer).open, false);
  release();
}

// Rebuild throw with discardLastChange rolls back and keeps the error visible.
{
  const app = new MockApp();
  app.throwRebuild = true;
  const release = registerFusionBoxApplication(appOf(app));
  openFusionBox(app.doc);
  await commitFusionBox(app.doc);
  ok(app.calls.includes('discard'), 'discardLastChange used');
  eq(app.doc.title, 'before', 'committed box removed');
  const state = getFusionBoxStateFor(app.doc);
  eq(state.open, true); eq(state.busy, false);
  ok(state.error?.includes('rebuild exploded'), `error shown: ${state.error}`);
  release();
}

// Missing discardLastChange falls back to undo() and restores history/document.
{
  const app = new MockApp({ discard: false });
  app.rebuildOk = false;
  const release = registerFusionBoxApplication(appOf(app));
  openFusionBox(app.doc);
  await commitFusionBox(app.doc);
  ok(app.calls.includes('undo'), 'undo fallback used');
  ok(!app.calls.includes('discard'), 'discard absent');
  eq(app.doc.title, 'before', 'undo restored document');
  const state = getFusionBoxStateFor(app.doc);
  eq(state.open, true); eq(state.busy, false);
  ok(state.error?.includes('rebuild failed'), `error shown: ${state.error}`);
  release();
}
{
  const app = new MockApp({ discard: false });
  app.throwRebuild = true;
  const release = registerFusionBoxApplication(appOf(app));
  openFusionBox(app.doc);
  await commitFusionBox(app.doc);
  ok(app.calls.includes('undo') && !app.calls.includes('discard'), 'thrown rebuild falls back to undo');
  eq(app.doc.title, 'before');
  const state = getFusionBoxStateFor(app.doc);
  eq(state.open, true); ok(state.error?.includes('rebuild exploded'));
  release();
}

// Feature rejection and post-mutation throw add no rollback when nothing committed.
{
  const app = new MockApp();
  app.failBox = true;
  const release = registerFusionBoxApplication(appOf(app));
  openFusionBox(app.doc);
  await commitFusionBox(app.doc);
  eq(app.doc.title, 'before');
  ok(!app.calls.includes('discard') && !app.calls.includes('undo'));
  const state = getFusionBoxStateFor(app.doc);
  eq(state.open, true); ok(state.error?.includes('box rejected'));
  release();
}
{
  const app = new MockApp();
  app.throwBoxAfterMutation = true;
  const release = registerFusionBoxApplication(appOf(app));
  openFusionBox(app.doc);
  await commitFusionBox(app.doc);
  ok(app.calls.includes('discard'), 'post-mutation throw rolled back');
  eq(app.doc.title, 'before');
  const state = getFusionBoxStateFor(app.doc);
  ok(state.error?.includes('box threw after mutation'));
  release();
}
console.log('Fusion Box controller lifecycle + rollback PASS');
