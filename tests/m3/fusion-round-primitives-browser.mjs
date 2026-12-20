import assert from 'node:assert/strict';
import {launchFusionBrowser,createFusionPart,assertNoPageErrors,saveFusionDocument,savedFusionProject} from './FusionBrowserHarness.mjs';
import {home,makeXYRectangleSketch,openExtrude,commitPanel,waitReady} from './fusion-solid-flow-support.mjs';

const browser=await launchFusionBrowser();
const shapes=[
  ['Cylinder','cylinder',-55,{'Диаметр':20,'Высота':32}],
  ['Sphere','sphere',-15,{'Диаметр':28,'Основание Z':2}],
  ['Torus','torus',25,{'Внешний диаметр':38,'Диаметр сечения':7}],
  ['Pipe','tube',68,{'Внешний диаметр':28,'Толщина стенки':3,'Высота':31}],
];
const panel='.live-box-parameters';
const objectList=document=>document.features[0].parameters.objects;

async function scene(page,left=-65){
  await page.waitForFunction(left=>{
    const raw=document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-bounds');
    const box=raw?.split(',').map(Number);
    return document.querySelector('.cad-app')?.dataset.recomputeStatus==='clean'&&
      box?.length===6&&[left,-19,0,82,19,32].every((n,i)=>Math.abs(box[i]-n)<1e-3);
  },left);
}
async function objects(phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(15000);
  const click=locator=>phone?locator.tap():locator.click();
  const button=name=>page.getByRole('button',{name,exact:true});
  const change=async mode=>{
    await page.getByLabel('Редактор детали',{exact:true}).selectOption(mode);
    await page.locator('[data-mode="'+mode+'"] .cad-app[data-recompute-status="clean"]').waitFor();
  };
  const open=async key=>{
    await click(page.locator('[data-native-group="SolidCreatePanel"]'));
    await click(page.locator('[data-native-menu-command="Primitive'+key+'"]'));
    await page.locator(panel+'[data-command="feature.objects"]').waitFor();
  };
  await page.goto(home,{waitUntil:'networkidle'});
  const project=await createFusionPart(page,'Тела Fusion '+(phone?'390':'1440'));
  const dialog=page.locator(panel);
  const field=name=>dialog.getByLabel(name,{exact:true});
  await open('Pipe');
  await field('Толщина стенки').fill('15');
  assert.ok(await dialog.locator('.live-commit').isDisabled());
  assert.match(await dialog.getByRole('alert').innerText(),/половины диаметра/);
  await click(dialog.getByRole('button',{name:'Отмена',exact:true}));
  await dialog.waitFor({state:'detached'});
  assert.equal(await page.locator('.cad-app').getAttribute('data-feature-count'),'0');
  for(const [key,kind,x,options] of shapes){
    if(key==='Sphere'){
      await page.locator('.live-search').fill('Сфера');
      await click(page.locator('.live-search-results button:enabled').filter({hasText:'Сфера'}).first());
    }else await open(key);
    assert.equal(await dialog.getAttribute('data-primitive-kind'),kind);
    await field('Центр X').fill(String(x));
    for(const [label,value] of Object.entries(options))await field(label).fill(String(value));
    await click(dialog.locator('.live-commit'));
    await dialog.waitFor({state:'detached'});
    await page.locator('.cad-app[data-recompute-status="clean"]').waitFor();
  }
  await scene(page);
  const saved=(await saveFusionDocument(page,project)).document;
  assert.equal(saved.features.length,1);
  const originals=objectList(saved);
  assert.deepEqual(originals.map(node=>node.shape.kind),shapes.map(shape=>shape[1]));
  assert.deepEqual(originals.map(node=>node.shape.width),[20,28,38,28]);
  assert.deepEqual(originals.map(node=>node.shape.x),[-55,-15,25,68]);
  assert.deepEqual(originals.slice(2).map(node=>node.shape.wall),[7,3]);
  await change('vassalite');
  await page.locator('.a3-editor[data-objects="4"]').waitFor();
  if(process.env.ASA_FUSION_ROUND_DIR)await page.screenshot({path:process.env.ASA_FUSION_ROUND_DIR+'/asa-'+(phone?'phone':'desktop')+'.png'});
  await click(button('Список объектов'));
  await click(button('Выбрать · Цилиндр 1'));
  const x=page.getByLabel('Позиция X',{exact:true});
  assert.equal(Number(await x.inputValue()),-55);
  await x.fill('-62');
  await click(button('Переместить'));
  await scene(page,-72);
  await change('kompas');
  await scene(page,-72);
  await change('fusion');
  await scene(page,-72);
  await click(page.locator('.live-quickbuttons [data-command-id="system.undo"]'));
  await scene(page);
  await click(page.locator('.live-quickbuttons [data-command-id="system.redo"]'));
  await scene(page,-72);
  const result=(await saveFusionDocument(page,project)).document;
  originals[0].shape.x=-62;
  const byId=nodes=>new Map(nodes.map(node=>[node.id,node]));
  assert.deepEqual(byId(objectList(result)),byId(originals),'Editing may reorder selected objects but must preserve identity and dimensions');
  if(process.env.ASA_FUSION_ROUND_DIR)await page.screenshot({path:process.env.ASA_FUSION_ROUND_DIR+'/fusion-'+(phone?'phone':'desktop')+'.png'});
  // A box added to an object scene must preserve editable objects in ASA 3D.
  await open('Box');
  await field('Центр X').fill('120');
  await field('Длина').fill('16');
  await field('Ширина').fill('14');
  await click(dialog.locator('.live-commit'));
  await dialog.waitFor({state:'detached'});
  await change('vassalite');
  await page.locator('.a3-editor[data-objects="5"]').waitFor();
  await click(button('Список объектов'));
  await click(button('Выбрать · Брусок 1'));
  assert.equal(Number(await x.inputValue()),120);
  await click(button('Отменить'));
  await page.locator('.a3-editor[data-objects="4"]').waitFor();
  await change('fusion');
  await scene(page,-72);
  await page.reload({waitUntil:'networkidle'});
  await scene(page,-72);
  assert.deepEqual((await savedFusionProject(page,project)).document,result);
  assertNoPageErrors(errors,'Fusion independent primitives');
  console.log('✓',phone?'390×844 touch':'1440×900','Fusion → ASA 3D edit → Kompas → Fusion, undo, redo, save, reload');
  await page.close();
}

async function additive(){
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(home,{waitUntil:'networkidle'});
  const id=await createFusionPart(page,'Тела с историей');
  await makeXYRectangleSketch(page);
  await commitPanel(page,await openExtrude(page));
  await waitReady(page,1);
  let count=1;
  for(const [key,x] of [['Cylinder',-20],['Sphere',16],['Torus',36],['Pipe',-37]]){
    await page.locator('[data-native-group="SolidCreatePanel"]').click();
    await page.locator('[data-native-menu-command="Primitive'+key+'"]').click();
    const dialog=page.locator(panel+'[data-command="feature.primitive"]');
    await dialog.getByLabel('Центр X').fill(String(x));
    await commitPanel(page,dialog);
    await waitReady(page,++count);
    console.log('✓ Added',key);
  }
  const result=(await saveFusionDocument(page,id)).document;
  assert.deepEqual(result.features.map(f=>f.type),['extrude','extrude','revolve','revolve','extrude']);
  assert.equal(result.sketches.length,5);
  assertNoPageErrors(errors,'Fusion additive primitives');
  console.log('✓ Existing part with sketches, 4 additive operations');
  await page.close();
}

try{
  await objects(false);
  await objects(true);
  await additive();
}finally{await browser.close();}
