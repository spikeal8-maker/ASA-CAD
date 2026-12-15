import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { AsaLabCadProjectHost, AsaLabCadRevisionConflictError, CadHostHttpError, CAD_DOCUMENT_SCHEMA_VERSION } from '../../src';
import { isCadMutationId } from '../../src/host/CadMutationId';

const folder = new URL('../../spec/integration/m3x/v1/', import.meta.url);
const read = (file: string) => readFileSync(new URL(file, folder), 'utf8').replace(/\r\n/g, '\n');
const manifest = JSON.parse(read('manifest.json'));
assert.equal(manifest.schemaVersion, CAD_DOCUMENT_SCHEMA_VERSION);
assert.equal(manifest.fixtureVersion, 1);
const fixture = (file: string) => {
  const bytes = read(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256[file], file);
  return JSON.parse(bytes);
};
const { create, open, versions } = fixture('projects.json');
const draft = fixture('drafts.json'), snapshot = fixture('snapshots.json');
const schema = fixture('requests.schema.json');
for (const [i, request] of [create.request, draft.request, snapshot.request].entries()) {
  assert.deepEqual(Object.keys(request.body).sort(), schema.oneOf[i].required.sort());
  assert.equal(schema.oneOf[i].additionalProperties, false);
}

assert.equal(create.request.body.module, manifest.moduleKey);
assert.equal(create.request.body.scope, 'personal');
assert.ok(create.request.headers['Idempotency-Key']);
assert.equal(create.expect.project.id, create.retry.projectId);
assert.equal(create.retry.created, false);
assert.equal(create.retry.status, 200);
assert.ok('tenantId' in create.rejectedBody && !('tenantId' in create.request.body));
assert.equal(create.rejectedStatus, 400);
assert.equal(versions.pinnedRead, 'NOT_IMPLEMENTED');
assert.equal(versions.viewMustNotWrite, true);

const projectId = open.response.project.id;
const { document, revision } = open.response.draft;
assert.equal(document.schemaVersion, manifest.schemaVersion);
assert.equal(draft.request.body.baseRevision, revision);
assert.ok(isCadMutationId(draft.request.body.mutationId));
assert.equal(snapshot.request.body.sourceRevision, draft.response.draft.revision);
const png = Buffer.from(snapshot.request.body.imageDataUrl.split(',')[1], 'base64');
assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
assert.equal(png.readUInt32BE(16), 32);
assert.equal(png.readUInt32BE(20), 32);

const calls: string[] = [];
let server = structuredClone(open.response);
let loadStatus = 200;
let snapshotStatus = 200;
const host = new AsaLabCadProjectHost({ projectId, fetch: async (url, init) => {
  assert.equal(init?.credentials, 'same-origin');
  calls.push(init.method + ' ' + url);
  if (init.method === 'GET') {
    assert.equal(url, open.request.path);
    return Response.json(server, { status: loadStatus });
  }
  assert.equal(init.method, 'PUT');
  const body = JSON.parse(String(init.body));
  if (url === draft.request.path) {
    if (!isDeepStrictEqual(body, draft.request.body)) {
      return Response.json({ error: draft.retry.error }, { status: 409 });
    }
    return Response.json(draft.response);
  }
  assert.equal(url, snapshot.request.path);
  if (snapshotStatus !== 200) return Response.json({ error: { code: snapshot.stale.code } }, { status: snapshotStatus });
  assert.deepEqual(body, snapshot.request.body);
  return Response.json({ snapshot: { projectId, sourceRevision: body.sourceRevision } });
} });

assert.deepEqual(await host.load(), { document, revision });
assert.deepEqual(open.failures.map((f: typeof open.failures[number]) => [f.condition, f.status, f.body.error.code]), [
  ['no-session', 401, 'unauthorized'],
  ['missing-project', 404, 'project_not_found'],
  ['inaccessible-project', 404, 'project_not_found'],
]);
for (const failure of open.failures) {
  const before = calls.length;
  server = failure.body;
  loadStatus = failure.status;
  await assert.rejects(() => host.load(), (error: unknown) =>
    error instanceof CadHostHttpError && error.status === failure.status && error.code === failure.body.error.code);
  assert.deepEqual(calls.slice(before), ['GET ' + open.request.path]);
}
loadStatus = 200;
for (const invalid of open.reject) {
  server = structuredClone(open.response);
  switch (invalid) {
    case 'foreign-project': server.project.id = 'other'; break;
    case 'wrong-module': server.project.moduleKey = 'three-d'; break;
    case 'wrong-draft-owner': server.draft.projectId = 'other'; break;
    case 'negative-revision': server.draft.revision = -1; break;
    case 'future-schema': server.draft.document.schemaVersion++; break;
    case 'missing-document': delete server.draft.document; break;
    default: assert.fail(invalid);
  }
  await assert.rejects(() => host.load(), undefined, invalid);
}
assert.ok(calls.every(call => call === 'GET ' + open.request.path));
const input = draft.request.body;
const ack = await host.save(input);
assert.equal(ack.revision, draft.response.draft.revision);
assert.deepEqual(await host.save(input), ack);
await assert.rejects(() => host.save({ ...input, document: { ...input.document, title: 'other' } }),
  AsaLabCadRevisionConflictError);
await assert.rejects(() => host.save({ ...input, document: { ...input.document, metadata: { changed: 'yes' } } }),
  AsaLabCadRevisionConflictError);
await assert.rejects(() => host.save({ ...input, baseRevision: revision - 1 }), AsaLabCadRevisionConflictError);
const serverRevision = ack.revision + 5;
const delayed = new AsaLabCadProjectHost({ projectId,
  fetch: async () => Response.json({ draft: { ...draft.response.draft, revision: serverRevision } }) });
assert.equal((await delayed.save(input)).revision, serverRevision);
await host.saveSnapshot(snapshot.request.body);
snapshotStatus = snapshot.stale.status;
await assert.rejects(() => host.saveSnapshot({ ...snapshot.request.body, sourceRevision: snapshot.stale.sourceRevision }),
  AsaLabCadRevisionConflictError);
assert.equal(ack.revision, draft.response.draft.revision);
const sent = calls.length;
await assert.rejects(() => host.saveSnapshot({ ...snapshot.request.body, sourceRevision: 0 }), /positive integer/);
await assert.rejects(() => host.save({ ...input, mutationId: draft.invalid.mutationId }), /UUID v4/);
assert.equal(calls.length, sent);
const reordered = Object.fromEntries(Object.entries(input.document).reverse());
const accepted = new AsaLabCadProjectHost({ projectId, fetch: async () => Response.json({
  draft: { ...draft.response.draft, document: reordered },
}) });
assert.deepEqual(await accepted.save(input), ack);
for (const invalid of [{ projectId: 'other' }, { revision }, { document: { ...document, documentId: 'other' } },
  { document: { ...input.document, metadata: { changed: 'yes' } } },
  { document: { ...input.document, features: {} } },
  { document: { ...input.document, origin: { planes: ['YZ', 'XZ', 'XY'] } } }]) {
  const wrongAck = new AsaLabCadProjectHost({ projectId,
    fetch: async () => Response.json({ draft: { ...draft.response.draft, ...invalid } }) });
  await assert.rejects(() => wrongAck.save(input));
}
console.log('M3X v1 client fixtures PASS. Server provider and pinned version read NOT_RUN.');
