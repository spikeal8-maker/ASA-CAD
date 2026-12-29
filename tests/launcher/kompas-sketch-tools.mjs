import assert from 'node:assert/strict';
export async function checkKompasSketch(browser,phone) {
  const viewport=phone?{width:375,height:812}:{width:1440,height:900};
  const page=await browser.newPage({viewport,isMobile:phone,hasTouch:phone});
  page.setDefaultTimeout(15000);
  const hit=loc=>phone?loc.tap():loc.click();
  const command=id=>hit(page.locator('.k-command-ribbon [data-command-id="'+id+'"]').first());
  const solve=count=>page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="'+count+'"]').waitFor();
  const grid=async(x,y)=>{
    const p=await page.evaluate(([x,y])=>{
      const g=document.querySelector('[data-testid="cad-sketch-selection-layer"]');
      const v=new DOMPoint(x,-y).matrixTransform(g.getScreenCTM());
      return [v.x,v.y];
    },[x,y]);
    if(phone)await page.touchscreen.tap(p[0],p[1]);else await page.mouse.click(p[0],p[1]);
  };
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const closeTree=async()=>{
    if(phone){
      const btn=page.locator('.k-mobile-navigation [aria-pressed="true"]');
      if(await btn.count())await hit(btn);
    }
  };
  try{
    await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await hit(page.getByRole('button',{name:'Создать проект — Компас',exact:true}));
    await page.getByLabel('Название проекта',{exact:true}).fill('Проверка эскиза');
    await hit(page.getByRole('button',{name:'Создать и открыть',exact:true}));
    await page.locator('.cad-app').waitFor({timeout:30000});
    await closeTree();
    // Registered import, planned and context-disabled commands, real
    // submenu and real callback without a registry ID, in the same session.
    const main = name => hit(page.locator('[data-menu="'+name+'"]'));
    const item = name => page.locator('.k-mi[aria-label="'+name+'"]');
    const inactive = async (name,reason) => {
      const row=item(name);
      assert.equal(await row.getAttribute('aria-disabled'),'true');
      assert.match(await row.getAttribute('data-dis'),reason);
      assert.equal(await row.getAttribute('data-dis'),await row.getAttribute('aria-description'));
    };
    await main('Моделирование');
    assert.equal(await item('Добавить деталь-заготовку...').getAttribute('aria-disabled'),null);
    await hit(item('Отверстия'));
    await inactive('Отверстие простое',/тело/);
    await inactive('Отверстие коническое',/запланирована/);
    await main('Моделирование');
    await main('Файл');
    await hit(item('Информация о документе...'));
    await hit(page.getByRole('dialog',{name:'Информация о документе'}).getByRole('button',{name:'Закрыть окно'}));
    await hit(page.locator('.k-qa [data-command-id="part.sketch.create"]'));
    await hit(page.locator('[data-param-commit]'));
    await solve(0);
    await closeTree();
    const line=async(a,b,c,d,n)=>{
      await command('sketch.line');
      await page.locator('[data-testid="cad-sketch-interaction"][data-tool="line"]').waitFor();
      await grid(a,b);await grid(c,d);await solve(n);
      await hit(page.locator('.k-qa [data-qa="cancel"]'));
      await closeTree();
    };
    await line(-20,0,20,0,1);
    await line(-10,-10,-10,10,2);
    await line(10,-10,10,10,3);
    const tool=async id=>{
      await command('sketch.'+id);
      await page.locator('[data-testid="cad-sketch-interaction"][data-tool="sketch.'+id+'"]').waitFor();
    };
    await tool('trim');await grid(0,0);await solve(4);
    await command('system.undo');await solve(3);
    await command('system.redo');await solve(4);
    await hit(page.locator('.k-finish-trim'));
    await line(-30,5,-20,5,5);
    await tool('extend');await grid(-21,5);
    await page.locator('[data-trim-extend-notice*="Продлено"]').waitFor();
    await hit(page.locator('.k-finish-trim'));
    await grid(-15,0);
    await command('sketch.offset');
    const offset=page.locator('.k-sketch-tools .live-offset-parameters');
    await offset.getByLabel('Расстояние').fill('0');
    assert.ok(await offset.locator('.live-commit').isDisabled());
    await offset.getByLabel('Расстояние').fill("3,5");
    await hit(offset.locator('[data-offset-side-option="right"]'));
    await hit(offset.locator('.live-commit'));await solve(6);
    await line(0,20,20,20,7);
    await line(20,20,20,35,8);
    await tool('fillet');await grid(8,20);await grid(20,29);
    const fillet=page.locator('.k-sketch-tools .live-fillet-parameters');
    await fillet.locator('[data-fillet-field="radius"]').fill('30');
    assert.ok(await fillet.locator('.live-commit').isDisabled());
    await fillet.locator('[data-fillet-field="radius"]').fill('2');
    await hit(fillet.locator('.live-commit'));await solve(9);
    await command('system.save');
    const key='asa-cad-local-project:'+page.url().split('/').at(-1)+':state';
    await page.waitForFunction(k=>{
      const data=JSON.parse(localStorage.getItem(k));
      return data?.serializedDocument && JSON.parse(data.serializedDocument).sketches[0]?.entities.length===9;
    },key);
    const doc=await page.evaluate(k=>JSON.parse(JSON.parse(localStorage.getItem(k)).serializedDocument),key);
    const items=doc.sketches[0].entities;
    const end=(i,key,x,y)=>{
      const actual=items[i].data[key];
      assert.ok(Math.abs(actual[0]-x)<.02 && Math.abs(actual[1]-y)<.02,JSON.stringify({i,key,x,y,actual}));
    };
    assert.equal(items.length,9);
    end(0,'to',-10,0);end(3,'from',10,0); // trim between two verticals
    end(4,'from',-30,5);end(4,'to',-10,5); // extend to nearest line
    end(5,'from',-20,-3.5);end(5,'to',-10,-3.5); // signed parallel offset
    end(6,'to',18,20);end(7,'from',20,22);
    assert.equal(items[8].type,'arc');assert.equal(items[8].data.radius,2);end(8,'center',18,22);
    console.log('KOMPAS trim, extend, offset, fillet PASS',viewport.width);
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
}
