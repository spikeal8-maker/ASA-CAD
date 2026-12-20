import assert from 'node:assert/strict';
import {
  AsaLabCadProjectHost, CadProjectSession, createEmptyCadDocument, MemoryCadRecoveryStore,
} from '../../src';
import { createCadMutationId } from '../../src/host/CadMutationId';

const projectId = 'lab';
const initial = createEmptyCadDocument('part', {title: 'Деталь'});
const types: string[] = [];
const host = new AsaLabCadProjectHost({
  projectId,
  fetch: async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    types.push(new Headers(init?.headers).get('Content-Type')!);
    return Response.json({ draft: { projectId, revision: body.baseRevision + 1, document: body.document } });
  },
});
const mib = 1024 * 1024;
for (const length of [mib, mib + 1, 8 * mib, 8 * mib + 1]) {
  const data = {document: {...initial, title: 'Я'.repeat(20000)}, baseRevision: 4, mutationId: createCadMutationId()};
  data.document.title += 'x'.repeat(length - Buffer.byteLength(JSON.stringify(data)));
  assert.equal(Buffer.byteLength(JSON.stringify(data)), length);
  if (length > 8 * mib) await assert.rejects(host.save(data), /8 МиБ/);
  else assert.equal((await host.save(data)).revision, 5);
}
assert.deepEqual(types, ['application/json', 'application/vnd.asa.cad-draft+json', 'application/vnd.asa.cad-draft+json']);

let preview = 'before', failWrite = false;
const cards: Array<{ imageDataUrl: string; sourceRevision: number }> = [];
const session = new CadProjectSession({
  projectKey: projectId,
  recovery: new MemoryCadRecoveryStore(),
  host: {
    async load() { return { document: initial, revision: 1 }; },
    async save({baseRevision}) {
      if (failWrite) throw new Error('rejected');
      return {revision: baseRevision + 1};
    },
    async saveSnapshot(card) { cards.push(card); throw new Error('preview unavailable'); },
  },
  capturePreview() {
    if (!preview) throw new Error('canvas unavailable');
    return preview;
  },
});
await session.open();
const saving = session.save(initial);
preview = 'after';
assert.equal((await saving).revision, 2);
assert.deepEqual(cards, [{imageDataUrl: 'before', sourceRevision: 2}]);
preview = '';
assert.equal((await session.save(initial)).revision, 3);
preview = 'rejected';
failWrite = true;
await assert.rejects(session.save(initial), /rejected/);
assert.equal(cards.length, 1);
console.log('PASS Project Core CAD envelope limits and revision-pinned snapshots');
