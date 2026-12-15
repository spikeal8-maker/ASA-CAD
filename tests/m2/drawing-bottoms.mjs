import assert from 'node:assert/strict';

export function bottomChecks({p,d,field,btn,hit,snap,wait}){
  const front=field('Спереди',/Дно отверстия/);
  const orient=d.getByLabel('Ориентация модели');
  const section=async (diameter,label)=>{
    const choice=orient.locator('option').filter({hasText:'Ø'+diameter+' · '});
    await orient.selectOption(await choice.getAttribute('value'));
    const path=d.locator('.kd-section svg > path');
    await path.first().waitFor();
    assert.equal(await path.count(),1,'closed section with no loose chains');
    const ink=await path.getAttribute('d');
    assert.match(ink,/^M.+Z$/);
    const slider=d.getByLabel('Смещение сечения');
    const at=await slider.inputValue();
    const number=d.getByLabel('Положение сечения, мм');
    await number.fill('999');
    assert.equal(await number.getAttribute('aria-invalid'),'true');
    assert.equal(await slider.inputValue(),at);
    await number.fill('0,5');
    assert.equal(await slider.inputValue(),'0.5');
    await slider.press('ArrowRight');
    assert.notEqual(await slider.inputValue(),at);
    assert.notEqual(await path.first().getAttribute('d'),ink);
    await hit(btn('Вернуть исходное сечение'));
    assert.equal(await slider.inputValue(),at);
    assert.equal(await path.first().getAttribute('d'),ink);
    await d.evaluate(el=>el.scrollTo(0,0));
    await p.waitForTimeout(150);
    await snap(label);
  };
  return {
    async choose(){
      await front.selectOption('cone');
      await field('Спереди',/Угол конуса/).fill('180');
      assert.ok(await btn('Построить 3D').isDisabled());
      await front.selectOption('sphere');
      assert.ok(await btn('Построить 3D').isEnabled());
      await d.getByText('Цилиндр 14 мм · Полная глубина 19 мм').scrollIntoViewIfNeeded();
      await snap('sphere-settings');
    },
    async point(){
      await p.getByLabel('Дно отверстия',{exact:true}).selectOption('cone');
      await p.getByLabel('Угол конуса, °',{exact:true}).fill('90');
    },
    async check(part){
      assert.deepEqual(part.features.filter(f=>f.parameters.end==='blind').map(f=>
        [f.parameters.bottom,f.parameters.coneAngle]),[['cone',90],['sphere',undefined]]);
      assert.equal(await front.inputValue(),'sphere');
      assert.equal(await field('Сверху',/Дно отверстия/).inputValue(),'cone');
      assert.equal(await field('Сверху',/Угол конуса/).inputValue(),'90');
      await d.getByText('Цилиндр 16,5 мм · Полная глубина 20,5 мм').scrollIntoViewIfNeeded();
      assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await hit(btn('Построить 3D'));await wait();
      await section(8,'cone');
      await section(10,'sphere');
      await hit(btn('Вернуть модель'));await wait();
    }
  };
}