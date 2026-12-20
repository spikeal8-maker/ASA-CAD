import assert from 'node:assert/strict';

// A smooth OCC sphere has no sharp B-Rep edges. A wireframe must still have
// a visible contour and the same pickable surface as the original solid.
export async function checkRoundWire(browser, phone, shape = 'Шар') {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  const hit = loc => phone ? loc.tap() : loc.click();
  const click = name => hit(page.getByRole('button', { name, exact: true }));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS|compile error/i.test(msg.text())) errors.push(msg.text()); });
  page.setDefaultTimeout(30000);
  try {
    await page.goto(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/');
    await click('Создать проект — ASA 3D');
    await page.getByLabel('Название проекта', { exact: true }).fill('Каркас · ' + shape);
    await click('Создать и открыть');
    const stage = page.locator('.a3-stage canvas');
    await stage.waitFor();
    await click(shape);
    await hit(stage);
    await page.locator('.a3-editor[data-objects="1"][data-recompute-status="clean"]').waitFor({ timeout: 60000 });
    await page.locator('.part-editor-select').selectOption('kompas');
    const canvas = page.locator('.k-work-area [data-bounds*=","] canvas');
    await canvas.waitFor({ timeout: 60000 });
    const quick = key => hit(page.locator('.k-qa [data-qa="' + key + '"]'));
    await quick('fit');
    await quick('iso');
    await page.mouse.move(1, 1);
    const capture = async () => (await canvas.screenshot()).toString('base64');
    const shaded = await capture();
    await hit(page.locator('[data-qdrop="display"]'));
    await hit(page.locator('.k-mi[aria-label="Каркас"]'));
    await page.mouse.move(1, 1);
    const wire = await capture();
    if (shape === 'Шар') {
      await hit(canvas);
      assert.ok(await page.getByTestId('cad-viewport').getAttribute('data-selected-body-id'));
      await hit(page.locator('[data-menu="Выделить"]'));
      await hit(page.locator('.k-mi[aria-label="Снять выделение"]'));
    }
    await quick('shadedEdges');
    await page.mouse.move(1, 1);
    const restored = await capture();
    const counts = await page.evaluate(async frames => {
      const target = document.createElement('canvas');
      const ctx = target.getContext('2d', {willReadFrequently: true});
      const counts = [];
      for (const frame of frames) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + frame;
        await img.decode();
        const w = target.width = img.width, h = target.height = img.height;
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, w, h);
        let solid = 0, left = 0, right = 0;
        for (let y = Math.ceil(.2*h); y < .8*h; y++) {
          for (let x = Math.ceil(.04*w); x < .96*w; x++) {
            const i = 4*(y*w + x);
            if (data[i] < 185 && data[i+2] - data[i] > 10) solid++;
            if (data[i] < 160 && data[i+2] - data[i] > 10 && Math.abs(y-h/2)<.1*h) {
              if (x < w*.47) left++;
              if (x > w*.53) right++;
            }
          }
        }
        counts.push({ solid, left, right });
      }
      return counts;
    }, [shaded, wire, restored]);
    console.log('KOMPAS round wire', shape, viewport.width, counts);
    const [before, frame, after] = counts;
    assert.ok(before.solid > 5000);
    assert.ok(frame.left > 20 && frame.right > 20, 'wireframe needs both sides of the silhouette');
    assert.ok(frame.solid < before.solid * .15, 'wireframe should not fill the solid');
    assert.ok(Math.abs(before.solid - after.solid) < before.solid*.01);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
