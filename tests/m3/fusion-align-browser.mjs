import assert from 'node:assert/strict';
import {launchFusionBrowser,createFusionPart,saveFusionDocument,assertNoPageErrors} from './FusionBrowserHarness.mjs';

const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const browser=await launchFusionBrowser();
const out=process.env.ASA_FUSION_BODY_DIR??process.env.ASA_FUSION_BOX_DIR;
async function verify(phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(20000);
  const L=selector=>page.locator(selector);
  const click=target=>phone?target.tap():target.click();
  const group=id=>click(L('[data-native-group="'+id+'"]'));
  const item=id=>L('[data-native-menu-command="'+id+'"]');
  const clean=()=>L('.cad-app[data-recompute-status="clean"]').waitFor();
  const dialog=L('[data-object-command="AlignCmd"]');
  const field=name=>dialog.getByLabel(name,{exact:true});
  const bounds=async expected=>{
    await page.waitForFunction(expected=>{
      const b=document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-bounds')?.split(',').map(Number);
      return b?.length===6&&expected.every((x,i)=>Math.abs(b[i]-x)<.001);
    },expected);
  };
  const add=async (id,params)=>{
    await group('SolidCreatePanel');
    await click(item(id));
    const panel=L('.live-box-parameters');
    for(const [name,value] of Object.entries(params))await panel.getByLabel(name,{exact:true}).fill(String(value));
    await click(panel.locator('.live-commit'));
    await panel.waitFor({state:'detached'});
    await clean();
  };
  const open=async()=>{
    await group('SolidModifyPanel');
    await click(item('AlignCmd'));
    await dialog.waitFor();
    const source=await field('Перемещаемое тело').inputValue();
    const target=await field('Неподвижное тело').inputValue();
    assert.notEqual(source,target);
  };
  const face=async(label,axis)=>{
    const list=await field(label).locator('option').allTextContents();
    const index=list.findIndex(text=>text.startsWith('Грань '+axis+' '));
    assert.ok(index>0,axis+' not found: '+list);
    await field(label).selectOption({index});
  };
  const apply=async()=>{
    await click(dialog.getByRole('button',{name:'Применить'}));
    await dialog.waitFor({state:'detached'});
    await clean();
  };
  const quick=id=>click(L('.live-quickbuttons [data-command-id="system.'+id+'"]'));
  const shot=async key=>{
    if(out)await page.screenshot({path:out+'/'+key+(phone?'-touch':'-desktop')+'.png'});
  };
  const change=async mode=>{
    await page.getByLabel('Редактор детали',{exact:true}).selectOption(mode);
    await L('[data-mode="'+mode+'"] .cad-app[data-recompute-status="clean"]').waitFor();
  };

  await page.goto(base,{waitUntil:'networkidle'});
  const project=await createFusionPart(page,'Выровнять · цилиндр и блок');
  const items=async()=>(await saveFusionDocument(page,project)).document.features[0].parameters.objects;
  await add('PrimitiveCylinder',{'Диаметр':12,'Высота':16,'Центр X':20});
  await group('SolidModifyPanel');
  assert.ok(await item('AlignCmd').isDisabled(),'requires a distinct stationary body');
  await add('PrimitiveBox',{'Длина':20,'Ширина':40,'Высота':10,'Центр X':-15,'Центр Y':40});
  await bounds([-25,-6,0,26,60,16]);
  const pair=await items();
  await open();
  await field('Перемещаемое тело').selectOption({index:1});
  assert.equal(await field('Неподвижное тело').inputValue(),pair[0].id,'swap sides');
  await click(dialog.getByRole('button',{name:'Отмена'}));
  await dialog.waitFor({state:'detached'});
  assert.deepEqual(await items(),pair);

  await open();
  await click(field('Ось Y'));await click(field('Ось Z'));
  await apply();
  await bounds([-25,-6,0,-5,60,16]);
  const centered=await items();
  assert.deepEqual(centered[1],pair[1]);
  assert.deepEqual([centered[0].shape.x,centered[0].shape.y,centered[0].z],[-15,0,0]);

  await open();
  assert.equal(await field('Откуда').locator('option').count(),3,'two planar caps plus center');
  assert.equal(await field('Куда').locator('option').count(),7,'six planar faces plus center');
  await face('Откуда','−Z');await face('Куда','+X');
  await field('Смещение по нормали, мм').fill('2');
  await field('Поворот').selectOption('90');
  await shot('align-options');
  const box=await dialog.boundingBox();
  assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=page.viewportSize().width);
  await apply();
  const resultBounds=[-25,20,-1,13,60,11];
  await bounds(resultBounds);
  const result=await items();
  assert.deepEqual(result[1],pair[1],'stationary body unchanged');
  assert.equal(result[0].id,pair[0].id);
  assert.ok(Math.abs(result[0].shape.basis[2][0]-1)<1e-7,'cylinder axis follows +X');
  assert.deepEqual([result[0].shape.x,result[0].shape.y,result[0].z],[-3,40,5]);
  await quick('undo');await bounds([-25,-6,0,-5,60,16]);
  assert.deepEqual(await items(),centered);
  await quick('redo');await bounds(resultBounds);
  assert.deepEqual(await items(),result);
  await page.reload({waitUntil:'networkidle'});
  await bounds(resultBounds);
  await shot('aligned');
  await change('vassalite');
  await L('.a3-editor[data-objects="2"]').waitFor();
  await change('kompas');await bounds(resultBounds);
  await change('fusion');await bounds(resultBounds);
  assert.deepEqual(await items(),result);
  assertNoPageErrors(errors,'Fusion align');
  console.log('✓',phone?'390×844 touch':'1440×900','axis center, plane alignment, gap, quarter turn, history, reload, editors');
  await page.close();
}
try{await verify(false);await verify(true);}finally{await browser.close();}
