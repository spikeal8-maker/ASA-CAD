import assert from 'node:assert/strict';
import { DIRTY, FIELD, QUICK } from './shell-selectors.mjs';

const slot = 'asa-cad-m2-shell-document';
const action = (page, id) => page.locator(`${QUICK} [data-command-id="system.${id}"]`).first().click();
const width = (page, mm) => page.locator('[data-dimension-id]', { hasText: `Ширина: ${mm} мм` }).first();
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), slot);

async function save(page) {
  await action(page, 'save');
  await page.getByText('Сохранено локально', { exact: true }).waitFor();
  await page.locator(DIRTY).first().waitFor({ state: 'hidden' });
}

async function open(page, mm) {
  await action(page, 'open');
  await page.getByText('Локальный документ открыт', { exact: true }).waitFor({ timeout: 120_000 });
  await width(page, mm).waitFor();
}

async function editWidth(page, from, to) {
  await width(page, from).click();
  const field = page.locator(FIELD).filter({ hasText: 'Размер' }).locator('input').first();
  assert.equal(await field.inputValue(), String(from));
  await field.fill(String(to));
  await page.getByRole('button', { name: 'Применить', exact: true }).first().click();
  await page.getByText(/модель перестроена/).first().waitFor({ timeout: 60_000 });
  await width(page, to).waitFor();
}

export async function saveAndInspectDocument(page) {
  await page.locator(`${QUICK} [data-command-id="system.save"]`).click();
  await page.getByText('Сохранено локально', { exact: true }).waitFor();

  const saved = await page.evaluate(() => localStorage.getItem('asa-cad-m2-shell-document'));
  assert.ok(saved, 'saved Part document missing from localStorage');
  const document = JSON.parse(saved);
  assert.equal(document.kind, 'part');
  assert.equal(document.sketches.length, 2);
  assert.deepEqual(document.features.map((feature) => feature.type), ['extrude', 'cut-extrude', 'fillet']);
  assert.equal(document.bodies.length, 1);
  assert.equal(document.stableReferences.length, 2, 'expected one face StableRef and one edge StableRef');
  assert.equal(document.dimensions.find((item) => item.name === 'width')?.value, 80);
  assert.equal(document.dimensions.find((item) => item.name === 'height')?.value, 40);
  assert.equal(document.dimensions.find((item) => item.name === 'diameter')?.value, 12);
  assert.equal(saved.includes('TopoDS'), false, 'serialized document leaked OCC native types');
  assert.equal(saved.includes('faceIndex'), false, 'serialized document leaked transient face index');
  assert.equal(saved.includes('segmentIndex'), false, 'serialized document leaked transient edge segment index');

  console.log('  ✓ saved parametric JSON contains history + 2 StableRefs and no transient topology ordinals');
}

// Continue on the actual protected part after the bore was edited to Ø14.
export async function verifyReopenedDraft(page, url) {
  await save(page);
  const first = await saved(page);
  assert.equal(first.dimensions.find(d => d.name === 'width').value, 80);
  const peer = await page.context().newPage();
  const errors = [];
  peer.on('pageerror', error => errors.push(error.message));
  try {
    await peer.goto(url, { waitUntil: 'networkidle' });
    await open(peer, 80);
    await editWidth(peer, 80, 90);
    await save(peer);
    assert.deepEqual(errors, []);
  } finally {
    await peer.close();
  }
  await page.bringToFront();
  const other = await saved(page);
  assert.equal(other.documentId, first.documentId);
  assert.equal(other.dimensions.find(d => d.name === 'width').value, 90);
  await open(page, 90);
  await editWidth(page, 90, 80);
  assert.ok(await page.locator(DIRTY).count(), 'Returning to an older save must be a new edit');
  await action(page, 'open');
  const prompt = page.locator('.unsaved-changes-dialog[data-replacement-kind="open"]');
  await prompt.getByRole('button', { name: 'Отмена', exact: true }).click();
  await width(page, 80).waitFor();
  assert.deepEqual(await saved(page), other, 'Cancel must preserve the newer storage revision');
  await save(page);
  assert.deepEqual(await saved(page), first);
  await open(page, 80);
  assert.equal(await page.locator(DIRTY).count(), 0);
  console.log('  ✓ reopening a newer revision protects an edit back to the old value');

  // Acknowledge a single write even if the user saves twice during an
  // IndexedDB wait, then edits back to the previously stored value.
  await editWidth(page, 80, 90);
  const oldRevision = await page.evaluate(key => JSON.parse(localStorage.getItem(key + ':state')).revision, slot);
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('asa-cad-recovery');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('projects', 'readwrite');
    const deadline = performance.now() + 30_000;
    let active = true;
    window.releaseRecoveryWrite = () => { active = false; };
    const hold = () => {
      if (active && performance.now() < deadline) tx.objectStore('projects').count().onsuccess = hold;
    };
    tx.oncomplete = () => db.close();
    hold();
  });
  try {
    await action(page, 'save');
    await action(page, 'save');
    await editWidth(page, 90, 80);
    assert.deepEqual(await saved(page), first, 'Test must still be holding the write');
    assert.ok(await page.locator(DIRTY).count(), 'A pending save must guard changes made while waiting');
  } finally {
    await page.evaluate(() => window.releaseRecoveryWrite());
  }
  await page.getByText(/Предыдущая версия сохранена.*новые несохранённые изменения/).waitFor();
  assert.equal((await saved(page)).dimensions.find(d => d.name === 'width').value, 90);
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key + ':state')).revision, slot), oldRevision + 1);
  await action(page, 'open');
  await prompt.getByRole('button', { name: 'Отмена', exact: true }).click();
  await width(page, 80).waitFor();
  await save(page);
  assert.deepEqual(await saved(page), first);
  console.log('  ✓ edits during a double save remain protected after acknowledgement');
}
