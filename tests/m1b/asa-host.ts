import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCadMutationId } from '../../src/host/CadMutationId';
import {
  CAD_DOCUMENT_SCHEMA_VERSION,
  AsaLabCadProjectHost,
  AsaLabCadRevisionConflictError,
  CadHostNetworkError,
  CadProjectSession,
  MemoryCadRecoveryStore,
  createEmptyCadDocument,
} from '../../src';

const initial = createEmptyCadDocument('part', { title: 'ASA host test' });
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fallback = { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) };
assert.match(createCadMutationId(), uuidV4);
assert.match(createCadMutationId(fallback), uuidV4);
assert.throws(() => createCadMutationId({}), /идентификатор/);
const calls: Array<{ url: string; method: string; credentials?: RequestCredentials; body?: string }> = [];
let revision = 5;
const storedV2 = JSON.parse(fs.readFileSync('tests/fixtures/schema/v2-part-radius.json', 'utf8'));
let stored: any = structuredClone(storedV2);

const fakeFetch: typeof globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const method = init.method ?? 'GET';
  calls.push({
    url,
    method,
    credentials: init.credentials,
    body: typeof init.body === 'string' ? init.body : undefined,
  });

  if (url === '/api/projects/project%20one' && method === 'GET') {
    return Response.json({ project: { id: 'project one', moduleKey: 'cad' }, draft: { projectId: 'project one', document: stored, revision }, versions: [] });
  }

  if (url === '/api/projects/project%20one/draft' && method === 'PUT') {
    const body = JSON.parse(String(init.body)) as { document: typeof initial; baseRevision: number; mutationId: string };
    assert.match(body.mutationId, uuidV4);
    if (body.baseRevision !== revision) {
      return Response.json(
        { error: { code: 'project_revision_conflict', message: 'stale revision' } },
        { status: 409 },
      );
    }
    assert.equal(body.baseRevision, revision);
    assert.ok(body.mutationId);
    stored = structuredClone(body.document);
    revision += 1;
    return Response.json({ draft: { projectId: 'project one', document: stored, revision }, result: null });
  }

  if (url === '/api/projects/project%20one/snapshot' && method === 'PUT') {
    const body = JSON.parse(String(init.body)) as { imageDataUrl: string; sourceRevision: number };
    assert.equal(body.sourceRevision, revision);
    assert.match(body.imageDataUrl, /^data:image\/png;base64,/);
    return Response.json({ snapshot: { sourceRevision: body.sourceRevision } });
  }

  return Response.json({ error: { code: 'unexpected', message: `${method} ${url}` } }, { status: 404 });
};

const host = new AsaLabCadProjectHost({ projectId: 'project one', fetch: fakeFetch });
const opened = await host.load();
assert.equal(opened.revision, 5);
assert.equal(opened.requiresExplicitSave, true);
assert.equal(opened.document.schemaVersion, CAD_DOCUMENT_SCHEMA_VERSION);
assert.equal(CAD_DOCUMENT_SCHEMA_VERSION, 4);
assert.equal(stored.schemaVersion, 2, 'ASA Lab GET draft must remain stored as v2 after in-memory migration');
assert.deepEqual(calls.map((call) => [call.method, call.url]), [['GET', '/api/projects/project%20one']]);

const edited = structuredClone(opened.document);
edited.title = 'Saved through Project Core';
for (const mutationId of ['', 'cad-old-id', '00c24353-353b-17ad-b486-4286b58c05c1', '00c24353-353b-47ad-c486-4286b58c05c1']) {
  await assert.rejects(() => host.save({ document: edited, baseRevision: 5, mutationId }), /UUID v4/);
}
assert.equal(calls.length, 1, 'invalid IDs never reach Project Core');
const saved = await host.save({ document: edited, baseRevision: 5, mutationId: createCadMutationId(fallback) });
assert.equal(saved.revision, 6);

await host.saveSnapshot({ imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAMElEQVR4nGO48ekXTRHDqAWjFoxaMGrBqAVDwgLLup00RaMWjFowasGoBaMWDAkLAP1raHm6TbBqAAAAAElFTkSuQmCC', sourceRevision: 6 });

await assert.rejects(
  () => host.save({ document: edited, baseRevision: 5, mutationId: createCadMutationId() }),
  (error: unknown) => {
    assert.ok(error instanceof AsaLabCadRevisionConflictError);
    assert.equal(error.status, 409);
    assert.equal(error.code, 'project_revision_conflict');
    return true;
  },
);

assert.deepEqual(
  calls.map((call) => [call.method, call.url]),
  [
    ['GET', '/api/projects/project%20one'],
    ['PUT', '/api/projects/project%20one/draft'],
    ['PUT', '/api/projects/project%20one/snapshot'],
    ['PUT', '/api/projects/project%20one/draft'],
  ],
);
assert.ok(calls.every((call) => call.credentials === 'same-origin'), 'ASA Lab host must keep same-origin session credentials');
assert.equal(calls.some((call) => /compute|rebuild|boolean|fillet|solve/i.test(call.url)), false, 'host must not call CAD compute endpoints');

// Commit on the server, lose its first response, retry in a fresh session.
const recovery = new MemoryCadRecoveryStore();
const requests: string[] = [];
const replies = new Map<string, { body: string; acknowledgement: unknown }>();
const projectId = 'retry';
const retryHost = new AsaLabCadProjectHost({
  projectId,
  fetch: async (_input, init) => {
    if (init?.method === 'GET') return Response.json({ project: { id: projectId, moduleKey: 'cad' }, draft: { projectId, revision, document: stored } });
    const body = String(init?.body);
    requests.push(body);
    const { document, mutationId, baseRevision } = JSON.parse(body);
    assert.match(mutationId, uuidV4);
    const reply = replies.get(mutationId);
    if (reply) {
      assert.equal(body, reply.body);
      return Response.json(reply.acknowledgement);
    }
    assert.equal(baseRevision, revision);
    stored = document;
    const acknowledgement = { draft: { projectId, document, revision: ++revision } };
    replies.set(mutationId, { body, acknowledgement });
    if (requests.length === 1 || requests.length === 4) throw new Error('connection lost after commit');
    return Response.json(acknowledgement);
  },
});
const session = () => new CadProjectSession({
  host: retryHost, projectKey: projectId, recovery, mutationIdFactory: () => createCadMutationId(fallback),
});
const first = session();
await first.open();
await assert.rejects(() => first.save(edited), CadHostNetworkError);
const resumed = session();
const interrupted = await resumed.open();
assert.equal(interrupted.recovery?.pendingMutationId, JSON.parse(requests[0]).mutationId);
assert.equal((await resumed.retryRecovery())?.revision, 7);
assert.equal(requests[0], requests[1]);
assert.equal(await recovery.load(projectId), null);
assert.equal((await resumed.save({ ...edited, title: 'Next edit' })).revision, 8);
assert.notEqual(JSON.parse(requests[2]).mutationId, JSON.parse(requests[0]).mutationId);
assert.equal(replies.size, 2, 'two distinct writes across three network attempts');

// Exercise the actual editor path, which calls save() again rather than retryRecovery().
const third = { ...edited, title: 'Save again after an interrupted response' };
await assert.rejects(() => resumed.save(third), CadHostNetworkError);
const previous = await recovery.load(projectId);
assert.ok(previous);
const otherTab = { ...previous, pendingMutationId: createCadMutationId(), document: edited };
await recovery.save(otherTab);
assert.equal((await resumed.save(structuredClone(third))).revision, 9);
assert.equal(requests[3], requests[4]);
assert.equal(replies.size, 3);
assert.deepEqual(await recovery.load(projectId), otherTab);
await assert.rejects(() => resumed.save({ ...third, title: 'From another tab' }), /неподтверждённый черновик/);
assert.equal(requests.length, 5, 'a protected draft must stop a different write before network I/O');
assert.deepEqual(await recovery.load(projectId), otherTab);
await recovery.clear(projectId, otherTab);
assert.equal((await resumed.save({ ...third, title: 'Fourth edit' })).revision, 10);
assert.notEqual(JSON.parse(requests[5]).mutationId, previous.pendingMutationId);
assert.equal(replies.size, 4);
assert.equal(await recovery.load(projectId), null);

await import('./m3x-contract');
await import('./lab-draft');
await import('./lab-documents');
await import('./assembly-edits');
console.log('ASA-CAD M1B ASA Lab Project Core host mapping PASS');
