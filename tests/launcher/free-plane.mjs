import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkFreePlane({page,phone,canvas,ready,click,btn,field}){
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('За сеткой');
  await click('Создать и открыть');
  await canvas.waitFor();
  const tile=btn('Брусок');
  await tile.scrollIntoViewIfNeeded();
  const rect=await tile.boundingBox(),b=await canvas.boundingBox();
  // Looking along XY puts the eye on the workplane in perspective.
  // A tap must not add an invisible object at the camera.
  await click('Спереди');
  await page.waitForFunction(()=>new DOMMatrix(document.querySelector('.a3-cube>div').style.transform).m33>.999);
  await click('Брусок');
  const front=[b.x+b.width*.4,b.y+b.height*.61];
  if(phone)await page.touchscreen.tap(...front);
  else await page.mouse.click(...front);
  await page.getByText('Разверните вид к рабочей плоскости',{exact:true}).waitFor();
  assert.equal(await page.locator('.a3-editor').getAttribute('data-objects'),'0');
  await click('Изометрия');
  await page.waitForFunction(()=>new DOMMatrix(document.querySelector('.a3-cube>div').style.transform).m32>.55);
  const touch=phone?await page.context().newCDPSession(page):null;
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  const to={x:b.x+b.width*(phone?.58:.82),y:b.y+b.height*(phone?.184:.346)};
  if(touch){
    const send=(type,p)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]});
    await send('touchStart',{x,y});
    await send('touchMove',{x,y:y-19});
    await send('touchMove',to);
    await send('touchEnd');
    await touch.detach();
  }else{
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-19,y);
    await page.locator('.a3-carry canvas').waitFor();
    await page.mouse.move(to.x,to.y,{steps:8});
    await page.mouse.up();
  }
  const tap=async()=>phone?page.touchscreen.tap(b.x+b.width/2,b.y+b.height*.46):
    page.mouse.click(b.x+b.width/2,b.y+b.height*.46);
  async function selected(n){
    await page.locator('[data-objects="'+n+'"][data-selected="1"]').waitFor({timeout:45000});
    await ready();
    await btn('Вращать X').waitFor();
  }
  const exportShapes=async()=>{
    const next=page.waitForEvent('download');
    await click('Скачать деталь');
    const doc=JSON.parse(await readFile(await (await next).path(),'utf8'));
    return doc.features[0].parameters.objects.map(o=>o.shape);
  };
  await selected(1);
  assert.equal(await page.locator('.a3-carry').count(),0);
  const [first]=await exportShapes();
  assert.ok(Math.abs(first.x)>100||Math.abs(first.y)>100,'Drop snapped back inside the mat');
  if(phone)await click('Показать параметры фигуры');
  await click('Свойства');
  assert.equal(await field('Ширина в свойствах').evaluate(el=>getComputedStyle(el).textAlign),'center');
  await click('Показать параметры фигуры');
  assert.equal(await page.locator('.a3-cube button > span').count(),6);

  async function turn(axis,angle,n){
    await click('Показать всё');
    await click('Вращать '+axis);
    assert.ok((await page.locator('.a3-axis').innerText()).includes('Ось '+axis));
    await click('Угол '+axis);
    const angleField=field('Вращать '+axis+' · значение');
    await angleField.fill(String(angle));
    await angleField.press('Enter');
    await selected(n);
  }
  await turn('X',27,1);
  await click('Рабочая плоскость');
  await tap();
  await btn('Вернуться к XY').waitFor();
  await click('Брусок');
  await tap();
  await selected(2);
  const [,second]=await exportShapes();
  assert.ok(Math.abs(second.basis[2][1])>.2,'Expected a tilted face');
  await turn('Z',33,2);
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  await ready();
  const [base,rotated]=await exportShapes();
  assert.equal(base.x,first.x);
  assert.ok(Math.abs(second.basis[0][0]-rotated.basis[0][0])>.05);
  assert.ok(second.basis[2].every((v,i)=>Math.abs(v-rotated.basis[2][i])<1e-6),'Rotation left the selected plane');
  console.log('PASS placement beyond grid and rotation on a tilted workplane '+(phone?'touch':'desktop'));
}
