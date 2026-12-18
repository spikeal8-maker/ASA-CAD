import assert from 'node:assert/strict';
import { assertNoPageErrors, atFusionEditor, createFusionPart, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';

// Fusion parity: in every snapped view the three axis letters of the cube triad
// must stay readable apart — including the axis that projects to zero length.
async function letters(page) {
  return page.evaluate(() => {
    const cube = document.querySelector('.live-viewcube svg');
    const texts = Array.from(cube.querySelectorAll('text')).filter((t) => /^[XYZ]$/.test(t.textContent.trim()));
    return texts.map((t) => {
      const b = t.getBoundingClientRect();
      return { label: t.textContent.trim(), x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    });
  });
}

function assertApart(points, view) {
  assert.equal(points.length, 3, `${view}: three axis letters must render`);
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[i].x - points[j].x, dy = points[i].y - points[j].y;
      assert.ok(Math.hypot(dx, dy) >= 8, `${view}: ${points[i].label}/${points[j].label} overlap (${Math.round(Math.hypot(dx, dy))}px)`);
    }
  }
}

async function contained(page, points, view) {
  const box = await page.locator('.live-viewcube svg').boundingBox();
  for (const point of points) {
    assert.ok(point.left >= box.x - 1 && point.right <= box.x + box.width + 1, `${view}: ${point.label} letter leaves the cube horizontally`);
    assert.ok(point.top >= box.y - 1 && point.bottom <= box.y + box.height + 1, `${view}: ${point.label} letter leaves the cube vertically`);
  }
}

async function outsideFaces(page, view) {
  const inside = await page.evaluate(() => {
    const cube = document.querySelector('.live-viewcube svg');
    const tiles = Array.from(cube.querySelectorAll('.live-cube-tile'));
    return Array.from(cube.querySelectorAll('text')).filter((t) => /^[XYZ]$/.test(t.textContent.trim())).flatMap((t) => {
      const at = new DOMPoint(Number(t.getAttribute('x')), Number(t.getAttribute('y')));
      const blocked = tiles.filter((tile) => tile.isPointInFill(at));
      return blocked.length ? [`${t.textContent.trim()} inside ${blocked[0].getAttribute('data-cube-direction')}`] : [];
    });
  });
  assert.deepEqual(inside, [], `${view}: axis letters must stay outside cube faces`);
}

async function main() {
  const browser = await launchFusionBrowser();
  const { page, errors } = await newFusionPage(browser);
  try {
    await page.goto(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/', { waitUntil: 'networkidle' });
    const id = await createFusionPart(page, 'Cube triad');
    await atFusionEditor(page, id, 0);
    const iso = await letters(page);
    assertApart(iso, 'isometric');
    await contained(page, iso, 'isometric');
    await outsideFaces(page, 'isometric');
    for (const [name, direction] of [['Спереди', '0,-1,0'], ['Сверху', '0,0,1'], ['Справа', '1,0,0']]) {
      const tile = page.locator(`[data-cube-direction="${direction}"]`).first();
      const box = await tile.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(700);
      const points = await letters(page);
      assertApart(points, name);
      await contained(page, points, name);
      await outsideFaces(page, name);
      await page.getByRole('button', { name: 'Главный вид', exact: true }).click();
      await page.waitForTimeout(700);
    }
    assertNoPageErrors(errors, 'cube triad');
    console.log('  ✓ axis letters stay apart in isometric, front, top and right views');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
