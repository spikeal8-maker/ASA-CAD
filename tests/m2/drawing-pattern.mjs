import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {inspectProfile} from './profile-check.mjs';

import {root} from './drawing-lab.mjs';

const out=root+'/patterns';
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
async function draw(mobile){
  const name='1509-5';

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
    const source=(process.env.ASA_PATTERN_FOLDER??root+'/dimensioned')+'/'+device+'-1509-5.asa-cad.json';
    const original=JSON.parse(await readFile(source,'utf8')).sheets[0];
    await p.locator('input[type=file]').setInputFiles(source);
    await hit(button('Открыть в новой вкладке'));
    await entities.nth(187).waitFor({state:'attached'});
    const quick=id=>hit(p.locator((mobile?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.'+id+'"]').first());
    const tree=async()=>{
      if(!await p.locator('.kd-patterns').isVisible())await hit(p.getByLabel('Дерево',{exact:true}));
    };
    const save=async()=>{
      await quick('save');await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
      await p.reload();await entities.nth(187).waitFor({state:'attached'});
    };
    const open=async()=>{
      await tree();
      if(!await p.locator('.kd-patterns details[open]').isVisible())await hit(p.locator('.kd-patterns summary').first());
    };
    const download=async label=>{
      await cmd('Ещё','draft.download');
      await p.getByLabel('Имя файла').fill(name+' '+label);
      const dl=p.waitForEvent('download');await hit(button('Скачать'));
      const path=file+'-'+label+'.asa-cad.json';
      await (await dl).saveAs(path);
      return JSON.parse(await readFile(path,'utf8')).sheets[0];
    };
    await tree();
    if(!original.patterns?.length){
      await hit(button('Найти массив профилей'));await hit(button('Связать профили'));
    }
    await p.locator('.kd-patterns summary').first().waitFor();
    await save();
    const before=await download('before');
    assert.equal(before.patterns[0].rows.length,6);
    await open();
    const height=p.getByLabel('Высота образца, мм'),pitch=p.getByLabel('Шаг массива, мм');
    assert.equal(await height.inputValue(),'180');
    assert.equal(await pitch.inputValue(),'829.228');
    const ink=()=>entities.evaluateAll(es=>es.map(e=>e.innerHTML));
    const baseline=await ink();
    const apply=()=>hit(button('Перестроить'));
    await pitch.fill('900');await apply();
    await p.locator('.kd-patterns [role=alert]').waitFor();
    assert.deepEqual(await ink(),baseline);
    await pitch.fill('829,228');await height.fill('210');await apply();
    await p.locator('.kd-title[data-document-dirty=true]').waitFor();
    const taller=await ink();assert.notDeepEqual(taller,baseline);
    await open();await pitch.fill('832');await apply();
    await p.locator('.kd-patterns summary').filter({hasText:'832 мм'}).waitFor();
    const changed=await ink();assert.notDeepEqual(changed,taller);
    await quick('undo');assert.deepEqual(await ink(),taller);
    await quick('undo');assert.deepEqual(await ink(),baseline);
    await quick('redo');await quick('redo');assert.deepEqual(await ink(),changed);
    await save();
    await open();
    assert.equal(await height.inputValue(),'210');assert.equal(await pitch.inputValue(),'832');
    await p.screenshot({path:file+'-parameters.png'});
    if(mobile)await hit(p.getByLabel('Свернуть панель',{exact:true}));
    const grid=p.locator('.kd-viewbar [data-command-id="draft.grid"]');
    if(await grid.getAttribute('aria-pressed')==='true')await hit(grid);
    await p.screenshot({path:file+'-sheet.png'});
    const after=await download('after');
    const a=before.entities,b=after.entities;
    await inspectProfile(a);await inspectProfile(b,832);
    assert.deepEqual(b.map(e=>[e.id,e.links]),a.map(e=>[e.id,e.links]));
    const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
    const radius=([o,q])=>Math.hypot(o[0]-q[0],o[1]-q[1]);
    for(const [i,e] of b.entries())if(e.type==='arc')near(radius(e.points),radius(a[i].points));
    const spans=before.repeats?.findIndex(f=>f.layout.kind==='grid'&&f.layout.nx===5&&f.layout.ny===1)??-1;
    if(spans>=0)assert.equal(after.repeats[spans].layout.x,-832);
    const rows=after.patterns[0].rows;
    const get=id=>b.find(e=>e.id===id);
    for(const [i,row] of rows.entries()){
      const first=get(row[0]).points[0],top=get(row[4]).points[0];
      near(top[1]-first[1],210);near(first[0],get(rows[0][0]).points[0][0]-832*i);
    }
    assert.deepEqual(errors,[]);
    console.log(device,'6 profiles, 64 tangencies, dimensions, closure, undo, redo, reopen PASS');
  }catch(e){
    await p.screenshot({path:file+'-error.png'});
    console.log(errors,await p.locator('.kd-patterns').allTextContents());throw e;
  }finally{await p.close();}
}
try{for(const mobile of [false,true])await draw(mobile);}
finally{await browser.close();}