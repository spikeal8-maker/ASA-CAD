import assert from 'node:assert/strict';
import {launchFusionBrowser,assertNoPageErrors,createFusionPart,saveFusionDocument} from './FusionBrowserHarness.mjs';

const browser=await launchFusionBrowser();
const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const out=process.env.ASA_FUSION_BODY_DIR??process.env.ASA_FUSION_BOX_DIR;
const xyz=o=>[o.shape.x,o.shape.y,o.z];

async function verify(phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const L=selector=>page.locator(selector);
  const click=loc=>phone?loc.tap():loc.click();
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=L('.fusion-body-dialog');
  const field=name=>panel.getByLabel(name,{exact:true});
  const fill=(name,v)=>field(name).fill(String(v));
  const plain=name=>click(L('[data-native-group="'+name+'"]'));
  const menu=id=>L('.live-ribbon-menu [data-native-menu-command="'+id+'"]');
  const open=async id=>{
    await plain(id==='FusionMoveCommand'?'SolidModifyPanel':'SolidCreatePanel');
    if(id.startsWith('Pattern'))await click(L('.live-ribbon-menu [data-item="PatternDropDown"]'));
    await click(menu(id));
    await panel.waitFor();
    assert.equal(await panel.getAttribute('data-object-command'),id);
  };
  const shot=async key=>{
    if(out)await page.screenshot({path:out+'/'+key+(phone?'-touch':'-desktop')+'.png'});
  };
  const ready=()=>L('.cad-app[data-recompute-status="clean"]').waitFor();
  const apply=async()=>{
    await click(panel.getByRole('button',{name:'Применить'}));
    await panel.waitFor({state:'detached'});
    await ready();
  };
  const quick=id=>click(L('.live-quickbuttons [data-command-id="system.'+id+'"]'));
  const switchTo=async mode=>{
    await page.getByLabel('Редактор детали',{exact:true}).selectOption(mode);
    await L('[data-mode="'+mode+'"] .cad-app[data-recompute-status="clean"]').waitFor();
  };
  const bounds=async expect=>{
    await page.waitForFunction(expect=>{
      const values=document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-bounds')?.split(',').map(Number);
      return values?.length===6&&expect.every((n,i)=>Math.abs(n-values[i])<.001);
    },expect);
  };
  await page.goto(base,{waitUntil:'networkidle'});
  const project=await createFusionPart(page,'Связанные массивы');
  const items=async()=>(await saveFusionDocument(page,project)).document.features[0].parameters.objects;
  await plain('SolidCreatePanel');
  assert.ok(await menu('MirrorCommand').isDisabled(),'empty part must not allow mirrors');
  await click(menu('PrimitiveCylinder'));
  const primitive=L('.live-box-parameters');
  for(const [key,value] of [['Центр X',20],['Высота',16],['Диаметр',12]])
    await primitive.getByLabel(key,{exact:true}).fill(String(value));
  await click(primitive.locator('.live-commit'));
  await primitive.waitFor({state:'detached'});
  await ready();
  await bounds([14,-6,0,26,6,16]);
  const initial=await items();

  await open('FusionMoveCommand');
  assert.ok(await panel.getByRole('button',{name:'Применить'}).isDisabled());
  await fill('X',10);
  await click(panel.getByRole('button',{name:'Отмена'}));
  await panel.waitFor({state:'detached'});
  await bounds([14,-6,0,26,6,16]);
  assert.deepEqual(await items(),initial);
  await open('FusionMoveCommand');
  await fill('X',5);await fill('Y',4);await fill('Z',3);
  await apply();
  await bounds([19,-2,3,31,10,19]);
  const moved=await items();
  assert.equal(moved[0].id,initial[0].id);
  assert.deepEqual(xyz(moved[0]),[25,4,3]);

  await open('MirrorCommand');
  await fill('Координата X, мм',5);
  await apply();
  await bounds([-21,-2,3,31,10,19]);
  const pair=await items();
  assert.deepEqual(pair.map(xyz),[[25,4,3],[-15,4,3]]);
  assert.notEqual(pair[0].id,pair[1].id);
  await quick('undo');await bounds([19,-2,3,31,10,19]);
  assert.deepEqual(await items(),moved);
  await quick('redo');await bounds([-21,-2,3,31,10,19]);
  assert.deepEqual(await items(),pair);

  // Repeat the same command as Copy, with two independent bodies selected.
  await open('FusionMoveCommand');
  await click(field('Цилиндр 1 · отражение'));
  await click(field('Создать копию'));
  await fill('Z',30);
  await apply();
  await bounds([-21,-2,3,31,10,49]);
  const copies=await items();
  assert.equal(new Set(copies.map(o=>o.id)).size,4);
  assert.deepEqual(copies.map(xyz),[[25,4,3],[-15,4,3],[25,4,33],[-15,4,33]]);
  await quick('undo');await bounds([-21,-2,3,31,10,19]);
  assert.deepEqual(await items(),pair);

  await open('PatternRectangular');
  await fill('Количество 1',3);await fill('Количество 2',2);
  await click(field('Задать общую длину вместо шага'));
  await fill('Длина 1, мм',60);await fill('Длина 2, мм',24);
  await shot('grid-options');
  await apply();
  await bounds([-21,-2,3,91,34,19]);
  const grid=await items();
  const rows=grid[1];
  assert.deepEqual(rows.pattern.step,[0,24,0]);
  assert.deepEqual(rows.children[0].pattern.step,[30,0,0]);
  assert.equal(rows.children[0].children[0].id,initial[0].id);
  assert.deepEqual(rows.children.flatMap(row=>row.children.map(xyz)),[
    [25,4,3],[55,4,3],[85,4,3],[25,28,3],[55,28,3],[85,28,3],
  ]);

  await open('PatternCircular');
  await fill('Количество',3);
  await fill('X',-5);
  await fill('Y',4);
  await click(field('Указать угол вместо полного круга'));
  await fill('Угол от первого до последнего, °',180);
  await apply();
  await bounds([-21,-12,3,91,34,19]);
  const both=await items();
  assert.equal(both[1].pattern.angle,90);
  assert.deepEqual(both[1].children.map(xyz),[[-15,4,3],[-5,-6,3],[5,4,3]]);
  await page.reload({waitUntil:'networkidle'});
  await bounds([-21,-12,3,91,34,19]);
  await shot('patterns');
  await switchTo('vassalite');
  await click(button('Список объектов'));
  await click(button('Выбрать · По кругу × 3'));
  await click(button('Связанный массив · 3'));
  await page.getByLabel('Всего фигур',{exact:true}).fill('4');
  await click(button('Обновить массив'));
  await L('.a3-editor[data-document-dirty="true"][data-recompute-status="clean"]').waitFor();
  await switchTo('kompas');
  await bounds([-21,-12,3,91,34,19]);
  await switchTo('fusion');
  const edited=await items();
  const ring=edited.find(group=>group.pattern.kind==='circular');
  assert.equal(ring.children.length,4);
  assert.deepEqual(xyz(ring.children[3]),[-5,14,3]);
  assert.equal(ring.id,both[1].id);
  await quick('undo');await ready();assert.deepEqual(await items(),both);
  await quick('redo');await ready();assert.deepEqual(await items(),edited);
  assertNoPageErrors(errors,'Fusion body tools');
  console.log('✓',phone?'390×844 touch':'desktop','move, mirror, linked grid and circular, reload, ASA 3D edit, Kompas, undo and redo');
  await page.close();
}
try{await verify(false);await verify(true);}finally{await browser.close();}
