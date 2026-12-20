import assert from 'node:assert/strict';

export async function checkPressHandle(page,phone,input,vertical,shot){
  const b=page.locator('.press-handle button');
  await b.waitFor();
  assert.equal(await b.getAttribute('data-vertical'),String(vertical));
  const view=page.getByTestId('cad-viewport');
  const original=await view.getAttribute('data-bounds');
  const value=await input.inputValue();
  const session=phone&&await page.context().newCDPSession(page);
  const touch=(type,pos)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:pos?[pos]:[]});
  for(const cancel of [true,false]){
    const r=await b.boundingBox();
    const start={x:r.x+r.width/2,y:r.y+r.height/2};
    const end={...start,y:start.y-23};
    if(phone){await touch('touchStart',start);await touch('touchMove',end);}
    else {await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:5});}
    await page.waitForFunction(v=>Number(document.querySelector('.press-pull input').value)>v,Number(value));
    if(cancel)await page.keyboard.press('Escape');
    if(phone)await touch('touchEnd');else await page.mouse.up();
    if(cancel)assert.equal(await input.inputValue(),value);
    else assert.ok(Number(await input.inputValue())>Number(value));
    assert.equal(await view.getAttribute('data-bounds'),original);
  }
  if(session)await session.detach();
  await shot(vertical?'drag-fusion':'drag-kompas');
}
