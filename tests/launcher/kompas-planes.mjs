import assert from 'node:assert/strict';

// The converted stepped support has real faces and no manual visibility overrides.
export async function checkKompasPlanes(page, hit, phone, snap) {
  const view = page.getByTestId('cad-viewport');
  const canvas = view.locator('canvas');
  const quick = key => page.locator('.k-qa [data-qa="' + key + '"]');
  const drop = key => hit(page.locator('[data-qdrop="' + key + '"]'));
  const menu = key => hit(page.locator('[data-menu="' + key + '"]'));
  const item = label => hit(page.locator('.k-mi[aria-label="' + label + '"]'));
  const mobilePanel = name => page.locator('.k-mobile-navigation').getByRole('button', { name, exact: true });
  const eye = page.locator('[data-plane-id=XY] .k-eye-btn');
  const treeToggle = async () => { if (phone) await hit(mobilePanel('Дерево')); };
  const readCamera = () => view.getAttribute('data-camera-position');
  const enter = await readCamera();
  assert.equal(await quick('hide').getAttribute('aria-pressed'), 'true');
  await snap('kompas-solid');
  await checkDisplay(page, canvas, quick, drop, menu, item, hit);
  await menu('Выделить');
  await item('Тело');
  await hit(page.locator('.k-pop[data-level="1"] .k-mi').first());
  assert.ok(await view.getAttribute('data-selected-body-id'));
  await menu('Выделить');
  await item('Плоскость');
  await item('Плоскость XZ');
  assert.equal(await view.getAttribute('data-selected-body-id'), '');
  assert.equal(await view.getAttribute('data-selected-plane'), 'XZ');
  await menu('Выделить');
  await item('Снять выделение');
  assert.equal(await view.getAttribute('data-selected-plane'), '');
  await treeToggle();
  assert.equal(await eye.getAttribute('aria-pressed'), 'false');
  await hit(eye);
  assert.equal(await eye.getAttribute('aria-pressed'), 'true');
  assert.equal(await view.getAttribute('data-selected-plane'), '');
  await treeToggle();
  await snap('kompas-xy');
  const box = await canvas.boundingBox();
  const place = async (x,y) => {
    await page.mouse.move(x, y);
    return view.getAttribute('data-pick-primary-kind');
  };
  let point;
  for (const fy of [.25,.35,.45,.55]) {
    for (const fx of [.25,.75,.4,.6,.15,.85]) {
      const x = box.x + box.width*fx, y = box.y + box.height*fy;
      if (await place(x,y) === 'base-plane') { point = {x,y}; break; }
    }
    if (point) break;
  }
  assert.ok(point, 'explicit plane must be pickable');
  await drop('filter');
  await item('Плоскости');
  assert.equal(await place(point.x,point.y), '', 'filtered plane must not receive hits');
  await hit(quick('filter'));
  assert.equal(await place(point.x,point.y), 'base-plane');
  await drop('hide');
  await item('Конструктивные плоскости');
  assert.equal(await place(point.x,point.y), '', 'a hidden plane must not mask empty space');
  assert.equal(await readCamera(), enter);
  await menu('Вид');
  await item('Отображать');
  await item('Плоскость XY');
  assert.equal(await place(point.x,point.y), 'base-plane');
  await drop('vis');
  await item('Видимость по умолчанию');
  assert.equal(await place(point.x,point.y), '');

  // The picker temporarily reveals the origin even with a solid in view.
  await hit(quick('sketch'));
  await page.locator('[data-selection-mode=face]').waitFor();
  if (phone) await hit(mobilePanel('Параметры'));
  if (phone) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  assert.match(await view.getAttribute('data-selected-plane'), /^(XY|XZ|YZ)$/);
  await hit(quick('cancel'));
  await page.locator('[data-selection-mode=none]').waitFor();
  assert.equal(await place(point.x, point.y), '', 'cancel restores automatic hiding');
  await drop('zoom');
  await item('Увеличить масштаб');
  assert.notEqual(await readCamera(), enter);
  await menu('Вид');
  await item('Масштаб');
  await item('Уменьшить масштаб');
  assert.equal(await view.getAttribute('data-view-name'), 'zoom-out');
  const oldTarget = await view.getAttribute('data-camera-target');
  for (const label of ['Влево', 'Вправо']) {
    await menu('Вид');
    await item('Сдвинуть');
    await item(label);
    if (label === 'Влево') assert.notEqual(await view.getAttribute('data-camera-target'),oldTarget);
  }
  await drop('views');
  await item('Диметрия');
  await page.locator('[data-view-name=dimetric]').waitFor();
  const pos = (await readCamera()).split(',').map(Number);
  const target = (await view.getAttribute('data-camera-target')).split(',').map(Number);
  const [x,y,z] = pos.map((n,i)=>n-target[i]);
  assert.ok(x>0 && Math.abs(z/x-1)<.001 && Math.abs(y/x-Math.sqrt(7))<.001);
  await snap('kompas-dimetric');
  await hit(quick('iso'));
  await page.locator('[data-view-name=isometric]').waitFor();
  await menu('Настройка');
  await item('Параметры...');
  await hit(page.getByRole('dialog',{name:'Параметры'}).getByRole('button',{name:'Отмена'}));
  await menu('Управление');
  await item('Создать чертеж');
  await page.locator('dialog.part-sheet').waitFor();
  await hit(page.getByRole('button',{name:'Отмена',exact:true}));
  console.log('KOMPAS solid / plane visibility / sketch / zoom / drawing menu PASS');
}

async function checkDisplay(page, canvas, quick, drop, menu, item, hit) {
  const capture = async () => {
    await page.mouse.move(1, 1);
    return (await canvas.screenshot()).toString('base64');
  };
  const normal = await capture();
  await drop('display');
  await item('Каркас');
  const wire = await capture();
  await menu('Вид');
  await item('Отображение модели');
  await item('Полутоновое');
  const smooth = await capture();
  await hit(quick('shadedEdges'));
  const restored = await capture();
  const counts = await page.evaluate(async frames => {
    const target = document.createElement('canvas');
    const ctx = target.getContext('2d', { willReadFrequently: true });
    const result = [];
    for (const data of frames) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + data;
      await img.decode();
      const w = target.width = img.width, h = target.height = img.height;
      ctx.drawImage(img, 0, 0);
      const rgba = ctx.getImageData(.1*w, .18*h, .8*w, .64*h).data;
      let faces = 0, edges = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i] < 190 && rgba[i] > 100 && rgba[i+2] > rgba[i]+10) faces++;
        // Edges blend at 85% opacity over the viewport background. Include
        // antialiased wire pixels, which are lighter without a solid behind them.
        if (rgba[i] < 128 && rgba[i+2] > rgba[i]+10) edges++;
      }
      result.push({faces, edges});
    }
    return result;
  }, [normal, wire, smooth, restored]);
  const [initial, frame, shaded, reset] = counts;
  console.log('KOMPAS display styles', counts);
  assert.ok(initial.faces > 5000 && frame.faces < initial.faces / 10 && frame.edges > 150);
  assert.ok(shaded.faces > initial.faces * .95 && shaded.edges < initial.edges);
  assert.ok(Math.abs(reset.edges - initial.edges) < 0.01*initial.edges + 5);
  assert.ok(Math.abs(reset.faces - initial.faces) < 0.005*initial.faces);
}
