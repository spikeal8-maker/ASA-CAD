import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {checkProfile} from './solver-check.mjs';

import {root} from './drawing-lab.mjs';

const out=root+'/solver';
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
const cases={"1509-1":[53,315,54,625,55],"1509-2":[69,285,70,630,71],"1509-7":[101,11,102,31,108],"1509-608":[8,34,3,226],"1509-701":[2,22,0,110],"1509-702":[5,10,8,152],"Open loop test":[38,310,39,620,40]};
async function draw(mobile,name,[arc,radius,line,length,other]){

  const device=mobile?'touch':'desktop';
  const file=out+'/'+device+'-'+name;
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},hasTouch:mobile,isMobile:mobile});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(12000);
  const hit=el=>mobile?el.tap():el.click();
  const button=name=>p.getByRole('button',{name,exact:true});
  const cmd=async(group,id)=>{
    const selector='[data-command-id="'+id+'"]';
    if(!mobile&&group==='Размеры')await hit(p.locator('.kd-ribbon '+selector).first());
    else if(!mobile&&id==='draft.download'){
      await hit(p.locator('.kd-menu').getByRole('button',{name:'Файл',exact:true}));
      await hit(p.locator(selector).first());
    }else if(group==='Ещё'&&!mobile)await hit(p.locator('.kd-ribbon '+selector).first());
    else{
      await hit(button('Все команды · '+group));
      await hit(p.locator('.kd-palette '+selector).first());
    }
  };
  const entities=p.locator('[data-entity]');
  try{
    await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await hit(button('Компас'));
    await hit(p.locator('[data-kind=drawing]'));
    await p.getByLabel('Шаблон чертежа').selectOption('a4');
    await hit(button('Создать и открыть'));
    await p.locator('.kd-canvas').waitFor();
    assert.equal(await entities.count(),0);
    await cmd('Ещё','draft.import');
    const source=(process.env.ASA_SOLVER_FOLDER??root+'/redraw')+'/'+device+'-'+name+'.asa-cad.json';
    const original=JSON.parse(await readFile(source,'utf8')).sheets[0];
    await p.locator('input[type=file]').setInputFiles(source);
    await hit(button('Открыть в новой вкладке'));
    await entities.nth(original.entities.length-1).waitFor({state:'attached'});
    const quick=id=>hit(p.locator((mobile?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.'+id+'"]').first());
    const save=async()=>{
      await quick('save');await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
      await p.reload();await entities.nth(original.entities.length-1).waitFor({state:'attached'});
    };
    const download=async label=>{
      await cmd('Ещё','draft.download');
      await p.getByLabel('Имя файла').fill(name+' '+label);
      const dl=p.waitForEvent('download');await hit(button('Скачать'));
      const path=file+'-'+label+'.asa-cad.json';
      await (await dl).saveAs(path);
      return JSON.parse(await readFile(path,'utf8')).sheets[0];
    };
    const d=p.locator('dialog.kd-rel');
    const open=()=>hit(button('Параметрика и история'));
    const close=()=>hit(button('Закрыть параметрику'));
    const field=t=>d.getByLabel(t,{exact:true});
    const wait=async()=>{
      await d.locator('fieldset:not([disabled])').waitFor();
      assert.deepEqual(await d.getByRole('alert').allTextContents(),[]);
    };
    const number=field('Значение ограничения');
    const add=async(kind,indices,value)=>{
      await field('Вид ограничения').selectOption(kind);
      for(const [i,n] of indices.entries())await field('Объект '+(i+1)).selectOption(original.entities[n].id);
      if(value)await number.fill(String(value));
      await hit(button('Добавить ограничение'));
      if(!value)await wait();
    };
    const update=async(title,x)=>{
      await hit(d.locator('.kd-rel-list button').filter({hasText:title}).first());
      await number.fill(String(x));await hit(button('Перестроить'));await wait();
    };
    await open();
    await hit(button('Распознать связи'));await hit(button('Применить связи'));await wait();
    if(other)await add('equal',[arc,other]);
    await add('length',[line]);await add('radius',[arc]);
    await close();await save();
    const before=await download('before');
    await open();
    await hit(d.getByRole('button',{name:/^История/}));
    await hit(button('Изменить размер').first());
    assert.equal(await field('Вид ограничения').inputValue(),'length');
    await number.fill(String(length));await hit(button('Перестроить'));await wait();
    await update('Радиус',radius);
    const alert=d.getByRole('alert');
    await add('radius',[arc],radius+10);await alert.waitFor();
    await close();await quick('undo');await quick('redo');await save();
    const changed=await download('after');
    assert.equal(changed.track.steps.length,before.track.steps.length+2);
    await open();
    await hit(d.getByRole('button',{name:/^История/}));
    await hit(button('← Назад'));await wait();await close();
    const partial=await download('step');
    assert.equal(partial.track.cursor,changed.track.cursor-1);
    assert.equal(partial.equations.rules.at(-1).value,before.equations.rules.at(-1).value);
    await save();await open();await hit(d.getByRole('button',{name:/^История/}));
    await hit(button('Вперёд →'));await wait();
    await hit(d.getByRole('button',{name:/^Ограничения/}));
    await hit(d.locator('.kd-rel-list button').filter({hasText:'Радиус'}).first());
    assert.equal(await number.inputValue(),String(radius));
    assert.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth+1));
    await p.screenshot({path:file+'-editor.png'});
    await close();
    const grid=p.locator('.kd-viewbar [data-command-id="draft.grid"]');
    if(await grid.getAttribute('aria-pressed')==='true')await hit(grid);
    await p.screenshot({path:file+'-sheet.png'});
    assert.deepEqual((await download('restored')).entities,changed.entities);
    checkProfile(original,before,partial,changed,cases[name]);
    assert.deepEqual(errors,[]);
    console.log(device,name,changed.entities.length,changed.equations.rules.length,'PASS');
  }catch(e){
    await p.screenshot({path:file+'-error.png'});
    console.log(name,errors,await p.locator('dialog.kd-rel [role=alert]').allTextContents());throw e;
  }finally{await p.close();}
}
try{for(const mobile of [false,true])for(const [name,data] of Object.entries(cases))await draw(mobile,name,data);}
finally{await browser.close();}