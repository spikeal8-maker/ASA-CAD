import assert from 'node:assert/strict';
import { savedFusionProject } from '../m3/FusionBrowserHarness.mjs';
import { shellUrl, waitSolvedOverlay } from '../m3/M3BrowserHarness.mjs';

export async function checkKompasRevolve(browser, phone) {
  const page = await browser.newPage({ viewport: phone ? {width:390,height:844} : {width:1440,height:900},
    isMobile:phone, hasTouch:phone });
  page.setDefaultTimeout(15000);
  const hit = l => phone ? l.tap() : l.click();
  const menu = label => hit(page.locator('[data-menu="'+label+'"]'));
  const entry = label => hit(page.locator('.k-mi[aria-label="'+label+'"]'));
  const ribbon = id => page.locator('.k-command-ribbon [data-command-id="'+id+'"]').first();
  const panel = page.getByTestId('fusion-revolve-panel');
  const count = n => page.locator('.cad-app[data-feature-count="'+n+'"]').waitFor({timeout:30000});
  const snap = step => process.env.ASA_REVOLVE_KOMPAS_DIR && page.screenshot({
    path: process.env.ASA_REVOLVE_KOMPAS_DIR+'/revolve-'+(phone?'touch':'desktop')+'-'+step+'.png' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const profile = async (half, low, high) => {
    await menu('Выделить'); await entry('Плоскость'); await entry('Плоскость XY');
    await hit(page.locator('.k-qa [data-qa=sketch]'));
    const finish = page.locator('.k-sketch-exit');
    if (await page.locator('.k-pp [data-param-commit]').isVisible()) await hit(page.locator('.k-pp [data-param-commit]'));
    await finish.waitFor();
    await hit(ribbon('sketch.line'));
    if (phone) await hit(page.locator('.k-mobile-navigation').getByRole('button',{name:'Параметры',exact:true}));
    const point = async ([x,y]) => {
      await page.locator('[data-line-field=x]').fill(String(x));
      await page.locator('[data-line-field=y]').fill(String(y));
      await page.locator('[data-line-field=y]').press('Enter');
    };
    const points = [[-half, low],[half, low],[half,high],[-half,high],[-half,low]];
    for (let i=1;i<points.length;i++) {
      await page.locator('[data-line-phase="awaiting-start"]').waitFor();
      await point(points[i-1]);
      await page.locator('[data-line-phase="anchored"]').waitFor();
      await point(points[i]);
      await waitSolvedOverlay(page, i, 'Profile');
    }
    await hit(page.locator('.k-pp [data-param-cancel]'));
    await hit(finish);
    await finish.waitFor({state:'detached'});
  };
  const start = async (cut, variant) => {
    if (variant) {
      const id = cut ? 'part.cutExtrude' : 'part.extrude';
      await hit(page.locator('.k-command-ribbon [data-command-id="'+id+'"] + .k-var').first());
    } else { await menu('Моделирование'); await entry(cut ? 'Вырезать элемент':'Добавить элемент'); }
    await entry(cut ? 'Вырезать вращением':'Элемент вращения');
    await panel.waitFor();
    assert.equal(await panel.getAttribute('data-revolve-operation'),cut?'cut':'add');
    await panel.locator('[data-revolve-axis-select]').selectOption('horizontal');
  };
  try {
    await page.goto(shellUrl,{waitUntil:'networkidle',timeout:45000});
    await hit(page.getByRole('button',{name:'Создать проект — Компас',exact:true}));
    await page.getByLabel('Название проекта',{exact:true}).fill('Втулка с канавкой');
    await hit(page.getByRole('button',{name:'Создать и открыть',exact:true}));
    await page.locator('.cad-app').waitFor({timeout:30000});
    const id = new URL(page.url()).pathname.split('/').at(-1);
    const view = page.getByTestId('cad-viewport');
    await view.locator('canvas').waitFor();
    for (const cut of [false,true]) {
      if (cut) await profile(3,14,18); else await profile(15,8,16);
      await start(cut,false);
      const angle = panel.locator('[data-revolve-field="angle"]');
      const commit = panel.locator('.live-commit');
      await angle.fill('361');
      await panel.locator('[data-revolve-error=true]').waitFor();
      assert.ok(await commit.isDisabled());
      await hit(panel.getByRole('button',{name:'Отмена',exact:true}));
      await panel.waitFor({state:'detached'});
      await count(cut ? 1 : 0);
      await start(cut,true);
      await angle.fill('360');
      await snap(cut?'cut':'add');
      await hit(commit);
      await panel.waitFor({state:'detached',timeout:30000});
      await count(cut ? 2 : 1);
    }
    await menu('Правка'); await entry('Отменить'); await count(1);
    await menu('Правка'); await entry('Повторить'); await count(2);
    await hit(ribbon('system.save'));
    await page.waitForFunction(id=>{
      const data=JSON.parse(localStorage.getItem('asa-cad-local-project:'+id+':state'));
      return data?.serializedDocument && JSON.parse(data.serializedDocument).features.length===2;
    },id);
    const {document:doc} = await savedFusionProject(page,id);
    assert.deepEqual(doc.features.map(f => f.type),['revolve','cut-revolve']);
    assert.deepEqual(doc.features.map(f => f.parameters),doc.sketches.map(s => ({
      sketchId:s.id, axis:'horizontal', angle:360,
    })));
    assert.equal(doc.bodies.length,1);
    await page.reload();
    await count(2);
    await view.locator('canvas').waitFor({timeout:60000});
    await hit(page.locator('.k-qa [data-qa=fit]'));
    await hit(ribbon('part.measure'));
    const volume = Number(await page.locator('.k-measure [data-measure=volume]').getAttribute('data-value'));
    // Ø32 × 30, bore Ø16, annular groove Ø28 × 6.
    const expected = Math.PI * (30*(16**2 - 8**2) - 6*(16**2 - 14**2));
    assert.ok(Math.abs(volume - expected) < .001, 'volume '+volume);
    await snap('measured');
    await hit(page.getByRole('button',{name:'Закрыть измерения',exact:true}));
    await snap('reopened');
    assert.deepEqual(errors,[]);
    console.log('KOMPAS sleeve + groove, cancel, undo/redo, reload PASS',phone,volume);
  } catch(e) {
    await snap('error');
    console.log(e.message,(await page.locator('body').innerText()).slice(-450),errors);
    throw e;
  } finally { await page.close(); }
}
