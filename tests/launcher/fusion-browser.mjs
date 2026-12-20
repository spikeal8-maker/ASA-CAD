import assert from 'node:assert/strict';

// The same support has a solid, five sketches and several features. Exercise
// the real document and scene on both pointer and touchscreen paths.
export async function checkFloatingBrowser(page, hit, phone, snap) {
  const tree = page.locator('.live-tree');
  const toggle = tree.locator('header button').first();
  const group = id => tree.locator('[data-tree-disclosure="' + id + '"]');
  if (phone) await hit(toggle);
  const body = tree.locator('[data-body-id]').first();
  await body.waitFor();
  assert.equal(await group('sketches').getAttribute('aria-expanded'), 'false');
  assert.equal(await group('operations').getAttribute('aria-expanded'), 'false');
  await snap('floating-browser');
  await hit(body);
  assert.equal(await body.getAttribute('aria-pressed'), 'true');

  const point = await group('operations').evaluate(row => {
    const r = row.getBoundingClientRect(), t = row.closest('.live-tree').getBoundingClientRect();
    const x = t.right - 21, y = r.y + r.height / 2;
    return {
      x, y, space: x - r.right, scene: !!document.elementFromPoint(x, y)?.closest('.live-scene'),
      backgrounds: [row.closest('.live-tree-body'), row.closest('.live-tree')].map(
        el => getComputedStyle(el).backgroundColor),
    };
  });
  assert.deepEqual(point.backgrounds, ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  assert.ok(point.space > 20 && point.scene, 'outside a label the canvas receives input');
  if (phone) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  assert.equal(await body.getAttribute('aria-pressed'), 'false', 'empty canvas clears selection');

  // A transparent border would still capture the pointer. Exercise a real gap
  // between the two folder buttons as well as the space beside them.
  await hit(body);
  const gap = await group('sketches').evaluate(row => {
    const a = row.getBoundingClientRect();
    const b = row.closest('.live-tree').querySelector('[data-tree-disclosure=operations]').getBoundingClientRect();
    const x = a.left + a.width / 2, y = (a.bottom + b.top) / 2;
    return { x, y, size: b.top - a.bottom, scene: !!document.elementFromPoint(x, y)?.closest('.live-scene') };
  });
  assert.ok(gap.size >= 2 && gap.scene, 'canvas between rows');
  if (phone) await page.touchscreen.tap(gap.x, gap.y);
  else await page.mouse.click(gap.x, gap.y);
  assert.equal(await body.getAttribute('aria-pressed'), 'false', 'between rows clicks reach the scene');
  assert.equal(await group('sketches').getAttribute('aria-expanded'), 'false');
  const ops = group('operations');
  assert.equal(await ops.getAttribute('aria-expanded'), 'false');
  await hit(ops);
  const operation = tree.locator('.tree-folder:has([data-tree-disclosure="operations"]) .tree-folder-content .tree-row').first();
  await operation.waitFor();
  await hit(tree.getByRole('button', { name: 'Скрыть дерево' }));
  await operation.waitFor({ state: 'hidden' });
  assert.equal((await tree.boundingBox()).height, (await tree.locator('header').boundingBox()).height);
  await hit(tree.getByRole('button', { name: 'Показать дерево' }));
  await operation.waitFor();
  assert.equal(await ops.getAttribute('aria-expanded'), 'true', 'minimized browser retains folder state');
  await hit(ops);
  await hit(group('bodies'));
  await body.waitFor({ state: 'hidden' });
  await hit(group('bodies'));
  await body.waitFor();
  await hit(group('sketches'));
  await tree.locator('.tree-sketch-select').first().waitFor();
  await hit(group('sketches'));
  await hit(toggle);
  await tree.locator('.live-tree-body').waitFor({ state: 'detached' });
  if (!phone) {
    assert.ok((await tree.boundingBox()).width <= 32, 'dock collapses to an arrow');
    await hit(toggle);
    await body.waitFor();
  }
}
