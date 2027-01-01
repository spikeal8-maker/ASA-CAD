import assert from 'node:assert/strict';

// Reproduce Chromium dropping the compatibility click immediately after
// a drag. Suppress the browser's default only after the actual button saw
// touchend. A real, single tap must still activate exactly once.
export async function commitAfterDrag(page,phone,button){
  if(!phone)return button.click();
  const session=await page.context().newCDPSession(page);
  try{
    const r=await button.boundingBox();
    const start={x:r.x+r.width/2,y:r.y+r.height/2};
    const touch=(type,pos)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:pos?[pos]:[]});
    await button.evaluate(b=>{
      window.pressConfirmClicks=0;
      b.addEventListener('click',()=>window.pressConfirmClicks++);
    });
    await touch('touchStart',start);
    await touch('touchMove',{x:start.x,y:Math.max(1,start.y-76)});
    await touch('touchEnd');
    assert.equal(await page.evaluate(()=>window.pressConfirmClicks),0,'sliding off must not commit');
    await page.evaluate(()=>window.addEventListener('touchend',e=>e.preventDefault(),{once:true,passive:false}));
    await button.tap();
    assert.equal(await page.evaluate(()=>window.pressConfirmClicks),1,'a tap after a drag must commit once');
  }finally{await session.detach();}
}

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
