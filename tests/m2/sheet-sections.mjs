import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

export function sheetChecks({p,hit,d,btn,wait,snap,touch,storage,prefix}){
  const form=p.locator('dialog.kd-section-form');
  const save=async()=>{
    await hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.save"]').first());
    await p.locator('.kd-title[data-document-dirty="false"]').waitFor({timeout:60000});
  };
  const group=doc=>doc.sheets[0].entities.filter(g=>g.sectionKey);
  const contour=doc=>group(doc).find(g=>g.type==='polyline'&&!g.solid).points;
  const show=()=>hit(btn('Сечение на листе'));
  const check=async()=>{
    await form.waitFor();
    assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.deepEqual(await form.locator('[role=alert]').allTextContents(),[]);
    assert.ok(await form.getByLabel('Связать с деталью').isChecked());
    await form.locator('[data-projection]').waitFor();
  };
  async function remote(document){
    // Exercise the nonlocal editor with a real sheet. JSON storage can reorder keys.
    const q=await p.context().browser().newPage({viewport:p.viewportSize(),isMobile:touch,hasTouch:touch});
    try{
      const data=JSON.parse(JSON.stringify(document,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
        ?Object.fromEntries(Object.entries(v).reverse()):v));
      await q.route('**/api/class-join/me',r=>r.fulfill({json:{authenticated:true,student:{seatId:'section-editor'}}}));
      await q.route('**/api/projects/sections',r=>r.fulfill({json:{
        project:{id:'sections',moduleKey:'cad'},draft:{projectId:'sections',revision:4,document:data}
      }}));
      await q.goto(new URL('/cad/projects/sections',p.url()).href);
      const choose=name=>hit(q.getByRole('button',{name,exact:true}));
      await q.locator('.kd-canvas').waitFor();
      await choose('Сечение на листе');await choose('Разрушить сечение');
      await q.locator('dialog.kd-section-form').waitFor({state:'detached'});
      assert.equal(await q.locator('.kd-canvas [data-entity]').count(),document.sheets[0].entities.length);
      await q.reload();await q.locator('.kd-canvas').waitFor();
      await choose('Сечение на листе');await choose('Удалить сечение');
      await q.locator('dialog.kd-section-form').waitFor({state:'detached'});
      assert.equal(await q.locator('.kd-canvas [data-entity]').count(),document.sheets[0].entities.length-group(document).length);
      console.log('PASS ASA Lab editor, reordered keys, explode and remove without a local catalog');
    }finally{await q.close();}
  }
  let original;
  return {
    async insert(source,after){
      await hit(btn('Построить 3D'));await wait();
      const orient=d.getByLabel('Ориентация модели');
      await orient.selectOption(await orient.locator('option').filter({hasText:'Ø8 · '}).getAttribute('value'));
      await snap('plane');await hit(btn('На лист'));await check();
      assert.equal(await form.getByLabel('Плоскость').inputValue(),'1');
      await form.getByLabel('Шаг, мм').fill('0');
      assert.ok(await btn('Вставить на лист').isDisabled());
      await form.getByLabel('Шаг, мм').fill('2,5');
      await form.getByLabel('Центр X, мм').fill('10');
      await form.getByRole('alert').filter({hasText:/рамку/}).waitFor();
      await form.getByLabel('Центр X, мм').fill('64');
      await check();await form.evaluate(el=>el.scrollTop=0);await snap('placement');
      await hit(btn('Вставить на лист'));await form.waitFor({state:'detached'});
      await d.waitFor({state:'detached'});await save();
      original=(await storage(source)).doc;
      const lines=group(original),binding=lines[0].sectionView;
      assert.equal(binding.part.revision,after.revision);
      assert.deepEqual(binding.layout.anchor,[134,95]);
      assert.equal(binding.layout.pitch,2.5);
      assert.equal(lines.filter(e=>e.solid).length,2);
      const arrow=lines.filter(e=>e.solid)[0].points[0];
      assert.equal(arrow[1],90);
      assert.ok(arrow[0]<72,'arrow must clear dimension lines at x=77 and 85');
      assert.equal(binding.layout.offset,-5);
      assert.ok(lines.filter(g=>g.style==='thin').length>10);
      await writeFile(prefix+'-initial.asa-cad.json',JSON.stringify(original));
      await p.reload();await p.locator('.kd-canvas').waitFor();
      await snap('initial');
    },
    async verify(source,target,changed){
      await p.locator('.kd-title[data-document-dirty="true"]').waitFor({timeout:60000});
      await snap('regenerated');
      // Deliberately discard the generated change. A fresh tab must recover it from both saved revisions.
      await p.reload();await p.locator('.kd-canvas').waitFor();
      await p.locator('.kd-title[data-document-dirty="true"]').waitFor({timeout:60000});
      await save();
      const next=(await storage(source)).doc;
      assert.equal((await storage(target)).revision,changed.revision,'saving sections should not rebuild their own source');
      const lines=group(next);
      assert.equal(lines[0].sectionView.part.revision,changed.revision);
      assert.equal(lines[0].sectionKey,group(original)[0].sectionKey);
      assert.notDeepEqual(contour(next),contour(original));
      assert.ok(contour(original).some(([x,y])=>Math.abs(x-35)<.01&&Math.abs(y-43.5)<.01));
      assert.ok(contour(next).some(([x,y])=>Math.abs(x-39)<.01&&Math.abs(y-35.5)<.01));
      await p.reload();await p.locator('.kd-canvas').waitFor();
      await snap('final');await show();
      await form.getByLabel('Сечение',{exact:true}).selectOption({index:1});
      await hit(btn('Построить вид'));await check();
      await hit(form.getByLabel('Обратить направление взгляда'));
      await form.getByLabel('Угол, °').fill('30');
      await form.evaluate(el=>el.scrollTop=0);await snap('reverse');
      await hit(btn('Перестроить'));await form.waitFor({state:'detached'});
      await show();await form.getByLabel('Сечение',{exact:true}).selectOption({index:1});
      assert.ok(await form.getByLabel('Обратить направление взгляда').isChecked());
      assert.equal(await form.getByLabel('Угол, °').inputValue(),'30');
      await hit(btn('Удалить сечение'));await form.waitFor({state:'detached'});
      assert.equal(await p.locator('.kd-canvas [data-entity]').count(),next.sheets[0].entities.length-lines.length);
      await hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.undo"]').first());
      await hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.undo"]').first());
      assert.equal(await p.locator('.kd-canvas [data-entity]').count(),next.sheets[0].entities.length);
      await show();await form.getByLabel('Сечение',{exact:true}).selectOption({index:1});
      await hit(btn('Разрушить сечение'));await form.waitFor({state:'detached'});
      await show();assert.equal(await form.getByLabel('Сечение',{exact:true}).count(),0);
      await hit(btn('Отмена'));
      await hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.undo"]').first());
      await save();
      assert.deepEqual(group((await storage(source)).doc),lines);
      console.log('PASS linked sheet section, 12.5 to 16.5 cone, replay, flip, deletion, double undo');
      await remote(next);
      return next;
    }
  };
}
