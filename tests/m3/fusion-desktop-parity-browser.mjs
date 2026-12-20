import assert from 'node:assert/strict';
import {
  assertNoPageErrors, atFusionEditor, createFusionPart, createFusionXYSketch,
  launchFusionBrowser, newFusionPage,
} from './FusionBrowserHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const near = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance,
  `${label}: expected ${expected}, got ${actual}`);

async function inspect(page) {
  return page.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      return { x: box.x, y: box.y, w: box.width, h: box.height, right: box.right, bottom: box.bottom,
        font: style.fontSize, bg: style.backgroundColor, color: style.color, borderBottom: style.borderBottomColor,
        borderTop: style.borderTopColor, radius: style.borderTopLeftRadius, display: style.display };
    };
    const texts = [...document.querySelectorAll('.live-viewcube text')].map(text => text.textContent.trim());
    const eyes = [...document.querySelectorAll('.live-tree .tree-eye')];
    return {
      viewport: [innerWidth, innerHeight], scroll: document.documentElement.scrollWidth - innerWidth,
      qb: rect('.live-quickbar'), ribbon: rect('.live-ribbon'), workspace: rect('.live-workspace'),
      tabs: rect('.live-tabs'), activeTab: rect('.live-tabs button[aria-selected=true]'),
      groups: rect('.live-groups'), tool: rect('.live-tool'), groupTitle: rect('.live-group-title'),
      toolIcon: rect('.live-tool .live-icon'), brand: rect('.live-brand'), cubeIcon: rect('.live-document-cube'),
      search: rect('.live-search'), editorSelect: rect('.live-quickbar .part-editor-select'),
      tree: rect('.live-tree'), treeHead: rect('.live-tree>header'), treeBody: rect('.live-tree-body'),
      scene: rect('.live-scene'), workarea: rect('.live-workarea'), timeline: rect('.live-timeline'),
      nav: rect('.live-navigation'), viewcube: rect('.live-viewcube'), palette: rect('.live-sketch-palette'),
      sketchRibbon: rect('.live-sketch-ribbon'),
      eyeCount: eyes.length, eyeDisplay: eyes[0] ? getComputedStyle(eyes[0]).display : '',
      closedEyes: eyes.filter(eye => eye.querySelectorAll('path').length > 1).length,
      origin: rect('.live-tree [data-tree-branch="origin"]'),
      row: rect('.live-tree .tree-row'), label: rect('.live-tree .tree-row:not(.bold) .tree-label'),
      cubeTexts: texts, axisLetters: texts.filter(text => /^[XYZ]$/.test(text)).length,
      bevels: [...document.querySelectorAll('.live-viewcube svg > g > polygon[stroke="#ffffff"]')].length,
      cubeButtons: ['.cube-home', '.cube-roll', '.cube-menu-button'].map(selector => rect(selector)),
    };
  });
}

const browser = await launchFusionBrowser();
try {
  const { page, errors } = await newFusionPage(browser);
  await page.goto(base, { waitUntil: 'networkidle' });
  await atFusionEditor(page, await createFusionPart(page, 'Desktop parity'), 0);
  await page.waitForTimeout(250);
  const solid = await inspect(page);
  assert.deepEqual(solid.viewport, [1920, 1080], 'Full HD viewport');
  assert.equal(solid.scroll, 0, 'desktop horizontal overflow');
  near(solid.qb.h, 31, 0.5, 'app bar height');
  assert.equal(solid.qb.bg, 'rgb(245, 245, 245)', 'Fusion app bar background');
  near(solid.ribbon.h, 84, 0.5, 'ribbon height');
  assert.equal(solid.ribbon.bg, 'rgb(245, 245, 245)', 'Fusion ribbon background');
  assert.equal(solid.ribbon.borderBottom, 'rgb(210, 210, 210)', 'ribbon border');
  near(solid.workspace.w, 108, 0.5, 'workspace button width');
  near(solid.workspace.h, 60, 0.5, 'workspace button height');
  assert.equal(solid.workspace.bg, 'rgb(250, 250, 250)', 'workspace button fill');
  near(solid.workspace.radius === '4px' ? 4 : 0, 4, 0.1, 'workspace radius');
  near(solid.tabs.h, 24, 0.5, 'tab strip height');
  near(solid.activeTab.h, 23, 0.5, 'tab height');
  assert.equal(solid.activeTab.borderBottom, 'rgb(84, 84, 84)', 'active tab rule');
  near(solid.groups.h, 60, 0.5, 'ribbon groups height');
  near(solid.tool.w, 40, 0.5, 'ribbon tool width');
  near(solid.tool.h, 38, 0.5, 'ribbon tool height');
  near(solid.toolIcon.w, 32, 0.5, 'native tool icon size');
  near(solid.groupTitle.h, 20, 0.5, 'group caption height');
  near(solid.brand.h, 16, 0.5, 'ASA CAD brand height');
  near(solid.cubeIcon.w, 15, 0.5, 'document cube icon');
  near(solid.search.h, 23, 0.5, 'command search height');
  assert.equal(solid.search.bg, 'rgb(255, 255, 255)', 'search field fill');
  near(solid.editorSelect.h, 23, 0.5, 'workspace switcher height');
  near(solid.tree.x, 5, 0.5, 'browser left inset');
  near(solid.tree.w, 343, 0.5, 'browser width');
  near(solid.treeHead.h, 28, 0.5, 'browser header height');
  assert.equal(solid.treeHead.bg, 'rgb(245, 245, 245)', 'browser header fill');
  near(solid.origin.y - solid.row.y, 28, 0.5, 'browser row pitch');
  near(solid.row.h, 24, 0.5, 'browser row hit area');
  near(solid.origin.y - solid.row.bottom, 4, 0.5, 'real space between rows');
  assert.equal(solid.eyeDisplay, 'grid', 'browser eye column visible on desktop');
  assert.ok(solid.eyeCount >= 5, `browser eye indicators ${solid.eyeCount}`);
  assert.ok(solid.closedEyes >= 4, `closed origin/plane eyes ${solid.closedEyes}`);
  assert.equal(solid.label.color, 'rgb(60, 60, 60)', 'browser label color');
  assert.equal(solid.scene.bg, 'rgb(255, 255, 255)', 'Fusion white canvas');
  assert.equal(solid.workarea.bg, 'rgb(255, 255, 255)', 'white workarea');
  near(solid.scene.y, 115, 1, 'canvas starts below chrome');
  near(solid.scene.bottom, solid.timeline.y, 1, 'canvas meets timeline');
  near(solid.timeline.h, 57, 0.5, 'timeline height');
  assert.equal(solid.timeline.bg, 'rgb(245, 245, 245)', 'timeline fill');
  assert.equal(solid.timeline.borderTop, 'rgb(210, 210, 210)', 'timeline border');
  assert.ok(solid.nav.bottom <= solid.timeline.y, 'navigation stays above timeline');
  near(solid.viewcube.w, 132, 0.5, 'ViewCube width');
  near(solid.viewcube.h, 139, 1, 'ViewCube height');
  near(1920 - solid.viewcube.right, 18, 0.5, 'ViewCube right inset');
  near(solid.viewcube.y, solid.scene.y, 0.5, 'ViewCube top inset');
  assert.ok(solid.bevels >= 3, `ViewCube face bevel strokes ${solid.bevels}`);
  assert.equal(solid.axisLetters, 3, 'ViewCube axis letters');
  for (const label of ['ВЕРХ', 'ПЕРЕД', 'ПРАВО']) assert.ok(solid.cubeTexts.includes(label), `ViewCube label ${label}`);
  assert.ok(solid.cubeButtons.every(Boolean), 'ViewCube home, roll and menu controls exist');

  await createFusionXYSketch(page);
  await page.waitForTimeout(250);
  const sketch = await inspect(page);
  assert.equal(sketch.scroll, 0, 'sketch horizontal overflow');
  near(sketch.qb.h, 31, 0.5, 'sketch app bar height');
  assert.equal(sketch.qb.bg, 'rgb(245, 245, 245)', 'sketch app bar matches Fusion');
  near(sketch.ribbon.h, 84, 0.5, 'sketch ribbon height');
  near(sketch.workspace.w, 108, 0.5, 'sketch workspace width');
  near(sketch.workspace.h, 60, 0.5, 'sketch workspace height');
  near(sketch.tabs.h, 24, 0.5, 'sketch tab strip height');
  near(sketch.tree.w, 343, 0.5, 'sketch browser width');
  near(sketch.treeHead.h, 28, 0.5, 'sketch browser header height');
  assert.equal(sketch.treeHead.bg, 'rgb(245, 245, 245)', 'sketch browser header fill');
  near(sketch.palette.w, 286, 0.5, 'sketch palette width');
  assert.equal(sketch.palette.bg, 'rgb(245, 245, 245)', 'sketch palette fill');
  near(sketch.sketchRibbon.h, 60, 0.5, 'sketch ribbon content height');
  near(sketch.toolIcon.w, 32, 0.5, 'sketch tool icon size');
  near(sketch.tool.h, 38, 0.5, 'sketch tool height');
  near(sketch.groupTitle.h, 20, 0.5, 'sketch caption height');
  assert.equal(sketch.scene.bg, 'rgb(255, 255, 255)', 'sketch white canvas');
  near(sketch.timeline.h, 57, 0.5, 'sketch timeline height');
  assertNoPageErrors(errors, 'desktop parity');
  console.log('  ✓ Fusion desktop visual parity (Full HD): chrome, browser, canvas and ViewCube');
} finally {
  await browser.close();
}
