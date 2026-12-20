import assert from 'node:assert/strict';
import { AsaLabCadRevisionConflictError, CadProjectSession, MemoryCadRecoveryStore, createEmptyCadDocument } from '../../src';
import { asaLabDraftActor, HostedDraftAccess, hostedConflict } from '../../src/host/HostedDraftAccess';

const calls: string[] = [];
let student: unknown = { authenticated: true, student: { seatId: 'one' } };
const request: typeof fetch = async (path, init) => {
  assert.equal(init?.credentials, 'same-origin');
  assert.equal(init?.cache, 'no-store');
  calls.push(String(path));
  return Response.json(path === '/api/class-join/me' ? student : { authenticated: true, user: { id: 'one' } });
};
assert.equal(await asaLabDraftActor(request), 'seat:one');
assert.deepEqual(calls, ['/api/class-join/me']);
student = { authenticated: true };
await assert.rejects(asaLabDraftActor(request));
student = { authenticated: false };
assert.equal(await asaLabDraftActor(request), 'account:one');
await assert.rejects(asaLabDraftActor(async () => new Response(null, { status: 401 })));

const source = createEmptyCadDocument('part', { title: '60' });
const edited = { ...source, title: '70' };
const recovery = new MemoryCadRecoveryStore();
let actor = 'seat:one', read = true, offline = false;
let remote = { document: source, revision: 10 };
const writes: string[] = [];
const projectKey = 'asa-cad:shared';
const session = () => new CadProjectSession({
  projectKey, recovery, hosted: new HostedDraftAccess(async () => actor),
  host: {
    async load() {
      if (!read) throw new Error('401');
      return remote;
    },
    async save({ document, baseRevision, mutationId }) {
      writes.push(mutationId);
      if (offline) throw new Error('offline');
      if (baseRevision !== remote.revision) throw new AsaLabCadRevisionConflictError('409');
      remote = { document, revision: baseRevision + 1 };
      return { revision: remote.revision };
    },
  },
});
const a = session();
await a.open();
remote = { document: { ...source, title: '90' }, revision: 11 };
await assert.rejects(a.save(edited), AsaLabCadRevisionConflictError);
const conflict = await a.inspectConflict();
assert.ok(conflict);
assert.equal(a.getRevision(), 10);
assert.equal(conflict.record.document.title, '70');
assert.equal(conflict.remote.document.title, '90');
assert.equal(await recovery.load(projectKey), null);
await assert.rejects(a.save(source));
await assert.rejects(a.discardRecovery());
await assert.rejects(a.retryRecovery());
assert.equal(writes.length, 1);
actor = 'account:one';
assert.equal((await session().open()).recovery, null);
await assert.rejects(a.checkConflict(conflict, true));
await assert.rejects(a.save(source), /Не закрывайте вкладку/);
actor = 'seat:one';
const b = session();
const opened = await b.open();
assert.deepEqual(hostedConflict(opened, opened.recovery)?.record, conflict.record);
assert.equal(hostedConflict({ ...remote, document: { ...source, documentId: 'other' } }, opened.recovery), null);
read = false;
await assert.rejects(b.checkConflict(conflict), /401/);
await assert.rejects(b.checkConflict(conflict, true), /401/);
read = true;
await b.checkConflict(conflict); // Download started, no confirmation.
await assert.rejects(b.save(source));
assert.equal(writes.length, 1);
const newer = { ...conflict.record, pendingMutationId: 'another-tab' };
await recovery.save(newer, conflict.record);
await assert.rejects(b.checkConflict(conflict, true));
assert.deepEqual(await recovery.load(newer.projectKey), newer);
await b.checkConflict({ ...conflict, record: newer }, true);
assert.equal((await b.save({ ...source, title: '80' })).revision, 12);
assert.equal(remote.document.title, '80');
assert.equal((await session().open()).recovery, null);

offline = true;
await assert.rejects(b.save(edited), /offline/);
await assert.rejects(b.save(edited), /offline/);
assert.equal(writes[2], writes[3]);
const c = session();
const interrupted = await c.open();
const pending = hostedConflict(interrupted, interrupted.recovery);
assert.ok(pending);
assert.equal(pending.record.baseRevision, pending.remote.revision);
await c.checkConflict(pending, true);
offline = false;
assert.equal((await c.save(edited)).revision, 13);
console.log('PASS hosted recovery, identities, revoked access, offline retry, race, export and resume');

// A late answer for A must not become the first document or recovery slot
// for B. The same protection applies when confirming a conflict.
for (const during of ['open', 'compare'] as const) {
  let current = 'account:a', changeUser = during === 'open';
  const access = new HostedDraftAccess(async () => current);
  const isolated = new MemoryCadRecoveryStore();
  const instance = new CadProjectSession({
    projectKey, hosted: access, recovery: isolated,
    host: {
      async load() {
        if (changeUser) current = 'account:b';
        return { document: source, revision: 10 };
      },
      async save() { throw new Error('Unexpected write'); },
    },
  });
  if (during === 'open') {
    await assert.rejects(instance.open(), /Пользователь ASA Lab сменился/);
    assert.equal(instance.getRevision(), null);
    await assert.rejects(instance.save(edited), /open\(\)/);
  } else {
    await instance.open();
    const key = await access.verify(projectKey);
    const local = { ...conflict.record, projectKey: key };
    await isolated.save(local);
    const result = await instance.inspectConflict();
    assert.ok(result);
    changeUser = true;
    await assert.rejects(instance.checkConflict(result, true), /Пользователь ASA Lab сменился/);
    assert.deepEqual(await isolated.load(key), local);
  }
}
console.log('PASS actor change during initial project read and conflict confirmation');

for (const failLatest of [false, true]) {
  let release!: () => void, delayNext = false;
  const delayed = new Promise<void>(done => { release = done; });
  const seen: string[] = [];
  const access = new HostedDraftAccess(async () => {
    if (delayNext) {
      delayNext = false;
      await delayed;
    }
    return 'seat:one';
  });
  const isolated = new MemoryCadRecoveryStore();
  const instance = new CadProjectSession({
    projectKey, hosted: access, recovery: isolated,
    host: {
      async load() { return { document: source, revision: 10 }; },
      async save({ document, baseRevision }) {
        seen.push(document.title);
        if (failLatest) throw new Error('dropped response');
        return { revision: baseRevision + 1 };
      },
    },
  });
  await instance.open();
  delayNext = true;
  const slow = instance.save({ ...source, title: 'old' });
  const latest = instance.save({ ...source, title: 'new' });
  if (failLatest) await assert.rejects(latest, /dropped response/);
  else assert.equal((await latest).revision, 11);
  release();
  await assert.rejects(slow, /устарел/);
  assert.deepEqual(seen, ['new']);
  const pending = await isolated.load(await access.verify(projectKey));
  assert.equal(pending?.document.title, failLatest ? 'new' : undefined);
}
console.log('PASS delayed identity cannot overwrite newer accepted or pending work');
