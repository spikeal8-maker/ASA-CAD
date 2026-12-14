import assert from 'node:assert/strict';
import { exercise } from './drawing-lab.mjs';

await exercise('operations',async({p,action,draw,save,snap,key,click,button,canvas,entities})=>{
  const count=async n=>assert.equal(await entities.count(),n);
  const undo=()=>action('system.undo');
  const end=()=>key('Escape');
  const ink=t=>entities.locator('xpath=self::*[@data-type="'+t+'"]');
  const line=()=>ink('line').first().locator('line').evaluate(n=>['x1','y1','x2','y2'].map(k=>+Number(n.getAttribute(k)).toFixed(4)));
  await draw('draft.autoline',[40,75],[80,75],[80,110]);await end();await count(2);
  await undo();await count(1);await undo();await count(0);
  await draw('draft.aux',[40,75],[80,75]);assert.equal(await p.locator('[data-auxiliary]').count(),1);
  await end(); await undo();
  for(const [kind,pts] of Object.entries({
    polygon:[[80,120],[110,120]],ellipse:[[160,125],[185,165]],point:[[60,110]],
    polyline:[[40,120],[85,120],[90,150],[40,120]],arc:[[50,145],[70,145],[50,165]]
  })){
    await draw('draft.'+kind,...pts);await end();assert.equal(await ink(kind).count(),1);await undo();
  }
  await draw('draft.rectangle',[80,95],[180,155]);await end();
  await draw('drawing.hatch',[140,155]);assert.equal(await entities.locator('polyline').getAttribute('fill'),'url(#draft-hatch)');await undo();
  await draw('draft.length',[140,155]);assert.match(await p.locator('.kd-form').innerText(),/320 мм.*6000 мм²/);
  for(const op of ['chamfer','fillet']){
    await draw('draft.'+op,[82,95]);await count(2);
    assert.equal(await ink(op==='chamfer'?'line':'arc').count(),1);await undo();await count(1);
  }
  await undo(); await count(0);
  await draw('draft.line',[40,80],[90,80]);await end();
  await draw('draft.split',[65,80]);await count(2);await undo();
  for(const op of ['move','rotate','scale','mirror','array']){
    await draw('draft.'+op,[70,80]);
    await button('Применить').click();
    if(op==='array')await count(4);else assert.notDeepEqual(await line(),[40,80,90,80]);
    await undo();await count(1);assert.deepEqual(await line(),[40,80,90,80]);
  }
  await draw('draft.offset',[65,80],[65,100]);await count(2);await undo();
  await draw('draft.line',[70,65],[70,120]);await end();
  await draw('draft.trim',[85,80]);assert.equal((await line())[2],70);await undo();
  await draw('draft.line',[120,65],[120,120]);await end();
  await draw('draft.extend',[85,80]);assert.equal((await line())[2],120);await undo();
  await draw('draft.line',[130,85],[160,125]);await end();
  const sample=[145,105];
  for(const op of ['vertical','horizontal','perpendicular','parallel','equal']){
    await draw('draft.'+op,...(op==='horizontal'||op==='vertical'?[]:op==='equal'?[[70,115]]:[[65,80]]),sample);
    // The first persistent constraint loads PlaneGCS asynchronously.
    await p.locator('.kd-body[data-active="draft.select"]').waitFor();
    const [dx,dy]=await ink('line').last().locator('line').evaluate(n=>[n.x2.baseVal.value-130,n.y2.baseVal.value-85]);
    if(op==='equal')assert.equal(Math.round(Math.hypot(dx,dy)),55);
    else assert.ok(Math.abs((op==='vertical'||op==='perpendicular')?dx:dy)<1e-4);
    await undo();
  }
  await draw('draft.distance',[40,80],[90,80]);assert.match(await p.locator('.kd-form').innerText(),/50 мм/);
  await button('Поставить линейный размер').click();await click(60,140);await end();
  assert.equal(await ink('linear').locator('text').textContent(),'50');
  await click(65,140);await p.getByLabel('Отступ, мм').fill('55');
  await p.locator('summary').click();await p.getByLabel('Точность').selectOption('2');
  await p.getByLabel('Верхнее откл.').fill('0.2');await p.getByLabel('Нижнее откл.').fill('-0.1');await button('Применить').click();
  assert.deepEqual(await ink('linear').locator('text').allTextContents(),['50,00','+0,2','-0,1']);
  await draw('draft.horizontalSize',[130,85],[160,125],[160,155]);await end();
  await draw('draft.verticalSize',[130,85],[160,125],[190,140]);await end();
  assert.deepEqual((await ink('linear').locator('text').allTextContents()).slice(-2),['30','40']);
  await draw('draft.dimension.angular',[200,100],[230,100],[200,130],[225,115]);await end();
  assert.equal(await ink('angular').locator('text').textContent(),'90°');
  await draw('draft.circle',[225,155],[235,155]);await draw('draft.dimension.radius',[235,155],[245,170]);await end();
  assert.equal(await ink('radius').locator('text').textContent(),'R10');
  await draw('drawing.annotation.centerline',[210,155],[240,155]);await end();
  await action('drawing.annotation.leader');await p.getByLabel('Текст надписи').fill('Вид А');
  await click(225,145);await click(245,125);await end();
  assert.equal(await ink('leader').locator('text').textContent(),'Вид А');
  await save();await p.reload();await canvas.waitFor();await snap('operations');
  assert.equal(await ink('linear').count(),3);
});
