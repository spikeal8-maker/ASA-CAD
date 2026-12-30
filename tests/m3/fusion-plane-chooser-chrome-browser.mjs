import assert from 'node:assert/strict';
import {
  assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage,
} from './FusionBrowserHarness.mjs';
import { rectangle } from './FusionMeasureHarness.mjs';
import { finishSketch, openExtrude, waitReady } from './fusion-solid-flow-support.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const CREATE = '.live-parameters[data-command="part.sketch.create"]';
const STAGE = '[data-testid="part-model-stage"]';
const browser = await launchFusionBrowser();
try {
  const { page, errors } = await newFusionPage(browser);
  await page.goto(base, { waitUntil: 'networkidle' });
  await createFusionPart(page, 'Plane chooser chrome');
  await page.waitForTimeout(250);

  // Browser chrome: floating rows over the scene, gray header, sized SVG chevron,
  // compact rows, and vector timeline with a flag-shaped history cursor.
  const chrome = await page.evaluate(() => {
    const tree = document.querySelector('.live-tree');
    const head = document.querySelector('.live-tree>header');
    const svg = head?.querySelector('button svg');
    const row = document.querySelector('.live-tree .tree-row');
    const label = document.querySelector('.live-tree .tree-row:not(.bold) .tree-label');
    const cs = tree ? getComputedStyle(tree) : null;
    const hr = head?.getBoundingClientRect(), sr = svg?.getBoundingClientRect(), rr = row?.getBoundingClientRect();
    const timeline = document.querySelector('.live-timeline');
    const cursor = document.querySelector('.live-timeline-cursor');
    return {
      bg: cs?.backgroundColor, border: cs ? [cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor] : null,
      shadow: cs?.boxShadow, headH: hr?.height, headBg: head ? getComputedStyle(head).backgroundColor : null,
      svg: sr ? [sr.width, sr.height] : null,
      treeWidth: tree?.getBoundingClientRect().width,
      rowWidth: rr?.width, rowFill: getComputedStyle(row).backgroundColor,
      layers: ['.live-tree-body', '.tree-panel', '.tree-root'].map(selector =>
        getComputedStyle(tree.querySelector(selector)).backgroundColor),
      pitch: tree.querySelector('[data-tree-branch="origin"]').getBoundingClientRect().top - rr.top,
      rowH: rr?.height, labelColor: label ? getComputedStyle(label).color : null,
      timelineBg: getComputedStyle(timeline).backgroundColor,
      timelineBorder: getComputedStyle(timeline).borderTopColor,
      sep: getComputedStyle(document.querySelector('.live-timeline-playback')).borderRightWidth,
      cursorStem: cursor ? [getComputedStyle(cursor).width, getComputedStyle(cursor).height, getComputedStyle(cursor).backgroundColor] : null,
      cursorFlag: cursor ? [getComputedStyle(cursor, '::before').width, getComputedStyle(cursor, '::before').height, getComputedStyle(cursor, '::before').backgroundColor] : null,
      controls: [...document.querySelectorAll('.live-timeline-playback button')].map(b => ({
        disabled: b.disabled, title: b.title, svg: !!b.querySelector('svg path'),
        fill: b.querySelector('path') ? getComputedStyle(b.querySelector('path')).fill : '',
      })),
    };
  });
  const clear = 'rgba(0, 0, 0, 0)';
  assert.equal(chrome.bg, clear, 'browser must not cover the model');
  assert.deepEqual(chrome.layers, [clear, clear, clear], 'transparent through every wrapper');
  assert.deepEqual(chrome.border.slice(0, 2), ['0px', 'none'], 'no panel frame');
  assert.equal(chrome.shadow, 'none', 'no rectangular shadow on the canvas');
  assert.equal(chrome.rowFill, 'rgba(245, 245, 245, 0.94)', 'individual label backing');
  assert.ok(chrome.rowWidth < chrome.treeWidth - 40, 'short rows stop after the label');
  assert.ok(Math.abs(chrome.headH - 28) <= 0.5, `header ${chrome.headH}`);
  assert.equal(chrome.headBg, 'rgb(245, 245, 245)', 'browser header fill');
  assert.ok(chrome.svg && chrome.svg[0] >= 12 && chrome.svg[0] <= 14 && chrome.svg[1] >= 12 && chrome.svg[1] <= 14, `chevron ${chrome.svg}`);
  assert.ok(Math.abs(chrome.pitch - 28) <= 0.5, `row pitch ${chrome.pitch}`);
  assert.equal(chrome.rowH, 24, '4px of the row pitch belong to the canvas');
  assert.equal(chrome.labelColor, 'rgb(60, 60, 60)', 'tree label color');
  assert.equal(chrome.timelineBg, 'rgb(245, 245, 245)', 'timeline fill');
  assert.equal(chrome.timelineBorder, 'rgb(210, 210, 210)', 'timeline border');
  assert.equal(chrome.sep, '0px', 'no playback separator line');
  assert.deepEqual(chrome.cursorStem, ['2px', '36px', 'rgb(60, 60, 60)'], 'history cursor stem');
  assert.deepEqual(chrome.cursorFlag, ['14px', '7px', 'rgb(60, 60, 60)'], 'history cursor flag');
  assert.equal(chrome.controls.length, 5, 'five playback controls');
  for (const c of chrome.controls) {
    assert.equal(c.disabled, true, 'rollback playback stays disabled');
    assert.ok(c.svg && c.fill !== 'none' && c.fill !== '', `vector icon fill ${c.fill}`);
    assert.ok(c.title.length > 0, 'control title');
  }

  // Create Sketch is a compact canvas prompt beside the origin planes: no
  // modal, no header/OK, no duplicate command toast.
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  const hint = page.locator(CREATE);
  await hint.waitFor();
  await page.waitForTimeout(150);
  const prompt = await hint.evaluate((el) => {
    const r = el.getBoundingClientRect(), c = getComputedStyle(el);
    const notes = [...el.querySelectorAll('.live-param-note')];
    const toast = document.querySelector('.live-toast');
    return {
      cls: el.className, role: el.getAttribute('role'), w: r.width, h: r.height, left: r.left, top: r.top,
      bg: c.backgroundColor, bd: c.borderTopColor, sh: c.boxShadow,
      header: el.querySelectorAll('header, button, select, footer, .live-commit').length,
      notes: notes.map((n) => [n.textContent, getComputedStyle(n).display, n.getBoundingClientRect().width]),
      toast: !toast || getComputedStyle(toast).display === 'none' || toast.getBoundingClientRect().height < 1,
      pick: document.querySelector('.live-workarea').getAttribute('data-plane-pick'),
      notePe: notes[0] ? getComputedStyle(notes[0]).pointerEvents : null,
      hit: (() => { const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h ? { tag: h.tagName, inHint: !!h.closest('.live-create-sketch-hint') } : null; })(),
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  assert.match(prompt.cls, /live-create-sketch-hint/);
  assert.equal(prompt.role, 'status', 'non-modal prompt');
  assert.equal(prompt.header, 0, 'no modal controls');
  assert.ok(prompt.w > 150 && prompt.w < 300, `prompt width ${prompt.w}`);
  assert.ok(Math.abs(prompt.h - 20) <= 1.5, `prompt height ${prompt.h}`);
  assert.ok(Math.abs(prompt.left - (1920 / 2 - 4)) <= 1.5, `prompt left ${prompt.left}`);
  assert.ok(prompt.top >= 676 && prompt.top <= 688, `prompt top ${prompt.top}`);
  assert.equal(prompt.bg, 'rgb(255, 255, 255)', 'prompt background');
  assert.equal(prompt.bd, 'rgb(166, 166, 166)', 'prompt border');
  assert.equal(prompt.sh, 'none', 'flat Fusion prompt');
  assert.deepEqual(prompt.notes.map((n) => [n[0], n[1]]), [
    ['Выберите плоскость или плоскую грань', 'block'],
    ['Эскиз создастся сразу. Esc отменяет команду.', 'none'],
  ]);
  assert.ok(prompt.notes[0][2] > 120, 'visible hint note measured');
  assert.equal(prompt.toast, true, 'toast suppressed while picking a plane');
  assert.equal(prompt.pick, 'active', 'origin planes are pickable');
  assert.equal(prompt.notePe, 'none', 'hint note ignores pointer input');
  assert.ok(prompt.hit && !prompt.hit.inHint, `hint passes clicks to canvas ${JSON.stringify(prompt.hit)}`);
  assert.equal(prompt.overflow, 0, 'desktop overflow');
  const planeEyes = () => page.evaluate(() => [...document.querySelectorAll('.live-tree [data-plane-id] .tree-eye svg')]
    .map(svg => {
      const slash = svg.querySelector('path:nth-of-type(2)');
      return { id: svg.closest('[data-plane-id]').getAttribute('data-plane-id'), slash: slash ? getComputedStyle(slash).display : 'none', bg: getComputedStyle(svg.closest('[data-plane-id]')).backgroundColor };
    }));
  const closedPlanes = async () => (await planeEyes()).filter(e => e.slash !== 'none').length;
  const openEyes = await planeEyes();
  assert.equal(openEyes.length, 3, 'origin planes in tree');
  assert.ok(openEyes.every(e => e.slash === 'none'), `plane eyes open during create ${JSON.stringify(openEyes)}`);
  assert.ok(openEyes.every(e => e.bg === chrome.rowFill), 'no fake active row while picking a plane');

  // A click just outside a plane label must not commit a sketch.
  const xy = await page.locator('.live-tree [data-plane-id="XY"]').boundingBox();
  const xz = await page.locator('.live-tree [data-plane-id="XZ"]').boundingBox();
  assert.equal(xz.y - xy.y - xy.height, 4);
  await page.mouse.click(xy.x + xy.width / 2, xy.y + xy.height + 2);
  assert.equal(await page.locator('.cad-app').getAttribute('data-sketch-count'), '0');
  assert.equal(await page.locator('.live-workarea').getAttribute('data-plane-pick'), 'active');

  // Choosing XZ in the tree creates the sketch immediately through the shared path.
  await page.locator('.live-tree [data-plane-id="XZ"]').click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await page.locator('.cad-app[data-sketch-count="1"]').waitFor();
  await page.locator(`${STAGE}[data-sketch-support="XZ"]`).waitFor();
  await hint.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.live-workarea').getAttribute('data-plane-pick'), 'off');
  assert.ok(await closedPlanes() >= 1, 'hidden planes restore closed eyes after create');
  await finishSketch(page);
  await waitReady(page, 0).catch(() => {});

  // Build a body on XY, then open Create Sketch again.
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  await hint.waitFor();
  await page.locator('.live-tree [data-plane-id="XY"]').click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await rectangle(page, 60, 40);
  await finishSketch(page);
  const extrude = await openExtrude(page);
  await extrude.getByLabel('Расстояние', { exact: true }).fill('10');
  await extrude.locator('.live-commit').click();
  await extrude.waitFor({ state: 'detached' });
  await waitReady(page, 1);

  // Existing body: the prompt stays a canvas hint while face picking is active,
  // and choosing YZ from the tree still creates a sketch immediately.
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  await hint.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  assert.equal(await page.locator('.live-workarea').getAttribute('data-plane-pick'), 'active');
  assert.equal(await hint.locator('.live-param-note').first().innerText(), 'Выберите плоскость или плоскую грань');
  await page.locator('.live-tree [data-plane-id="YZ"]').click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await page.locator('.cad-app[data-sketch-count="3"]').waitFor();
  await page.locator(`${STAGE}[data-sketch-support="YZ"]`).waitFor();
  assert.equal(await hint.count(), 0, 'plane choice closes create without OK');
  await finishSketch(page);
  await waitReady(page, 1);

  // Mobile: the prompt becomes a bottom hint above the sheet, stays inside the
  // viewport without horizontal overflow and never intercepts plane taps.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  if (!(await page.locator('.live-tree').evaluate(n => n.classList.contains('collapsed')))) {
    await page.locator('.live-tree > header button[aria-label="Свернуть обозреватель"]').click();
  }
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  await hint.waitFor();
  await page.waitForTimeout(150);
  const mobile = await hint.evaluate((el) => {
    const r = el.getBoundingClientRect(), c = getComputedStyle(el);
    const tl = document.querySelector('.live-timeline').getBoundingClientRect();
    const nav = document.querySelector('.live-navigation')?.getBoundingClientRect();
    return {
      rect: [r.left, r.top, r.right, r.bottom], h: r.height,
      pe: c.pointerEvents, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
      overflow: document.documentElement.scrollWidth - innerWidth,
      timelineTop: tl.top, navTop: nav ? nav.top : tl.top,
      noteDisplay: getComputedStyle(el.querySelector('.live-param-note')).display,
      headerButtons: el.querySelectorAll('button, input, select').length,
      toastHidden: getComputedStyle(document.querySelector('.live-toast')).display === 'none',
    };
  });
  assert.ok(mobile.overflow <= 0, `mobile overflow ${mobile.overflow}`);
  assert.ok(mobile.scrollWidth <= mobile.clientWidth + 1, `hint clipped ${mobile.scrollWidth}/${mobile.clientWidth}`);
  assert.ok(mobile.rect[0] >= 0 && mobile.rect[2] <= 390 && mobile.rect[1] > 200 && mobile.rect[3] <= Math.min(mobile.navTop, 844), `mobile hint ${mobile.rect}`);
  assert.ok(mobile.h <= 44, `mobile hint height ${mobile.h}`);
  assert.equal(mobile.pe, 'none', 'hint never blocks plane/touch input');
  assert.equal(mobile.noteDisplay, 'block', 'mobile hint visible');
  assert.equal(mobile.headerButtons, 0, 'no dialog controls on phone');
  assert.equal(mobile.toastHidden, true, 'toast hidden on phone during create');
  await page.keyboard.press('Escape');
  await hint.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.live-workarea').getAttribute('data-plane-pick'), 'off');

  assertNoPageErrors(errors, 'plane chooser chrome');
  console.log('  ✓ Fusion plane chooser, reference planes, browser and timeline chrome');
} finally {
  await browser.close();
}
