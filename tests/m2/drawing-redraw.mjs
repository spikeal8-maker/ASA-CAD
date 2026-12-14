import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import {measure,compare} from './profile-measure.mjs';
import {root} from './drawing-lab.mjs';

const dir=process.env.ASA_KOMPAS_SAMPLES;
const out=root+'/redraw';
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
const sample=['0','SECTION','2','ENTITIES','0','LWPOLYLINE','90','4','70','1','10','0','20','0','42','-1',
  '10','0','20','60','10','140','20','60','42','-1','10','140','20','0','0','ENDSEC','0','EOF'].join('\n');
async function draw(name,plan,mobile){
  const device=mobile?'touch':'desktop';
  const file=out+'/'+device+'-'+name;
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},hasTouch:mobile,isMobile:mobile});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(6000);
  const hit=el=>mobile?el.tap():el.click();
  const button=name=>p.getByRole('button',{name,exact:true});
  const cmd=async(group,id)=>{
    const selector='[data-command-id="'+id+'"]';
    if(!mobile&&id==='draft.download'){
      await hit(p.locator('.kd-menu').getByRole('button',{name:'Файл',exact:true}));
      await hit(p.locator(selector).first());
    }else if(group==='Ещё'&&!mobile)await hit(p.locator('.kd-ribbon '+selector).first());
    else{
      await hit(button('Все команды · '+group));
      await hit(p.locator('.kd-palette '+selector).first());
    }
  };
  const entities=p.locator('[data-entity]');
  const point=async([x,y])=>{
    await p.getByLabel('Координата X, мм').fill(x.toFixed(11));
    const v=p.getByLabel('Координата Y, мм');
    await v.fill(y.toFixed(11));
    if(mobile)await hit(p.getByTitle('Указать точку по координатам'));
    else await v.press('Enter');
  };
  try{
    await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await hit(button('Компас'));
    await hit(p.locator('[data-kind=drawing]'));
    await p.getByLabel('Шаблон чертежа').selectOption('a4');
    await hit(button('Создать и открыть'));
    await p.locator('.kd-canvas').waitFor();
    assert.equal(await entities.count(),0);
    await cmd('Ещё','drawing.sheet');
    await p.locator('select[name=orientation]').selectOption(plan.orientation);
    await p.locator('select[name=scale]').selectOption(String(plan.scale));
    await p.locator('input[name=name]').fill('Профиль '+name);
    await hit(button('Применить'));
    await cmd('Геометрия','draft.autoline');
    const chain=p.locator('.kd-chain');
    const step=label=>hit(chain.getByRole('button',{name:label,exact:true}));
    let count=0;
    for(const path of plan.paths){
      if(await chain.getByLabel('Начать новый контур').isEnabled())await hit(chain.getByLabel('Начать новый контур'));
      await point(path[0].a);
      for(const {mid,b} of path){
        if(mid){await step('Дуга');await point(mid);}
        if(b.every((v,i)=>v===path[0].a[i]))await step('Замкнуть');
        else await point(b);
        await entities.nth(count++).waitFor({state:'attached'});
      }
    }
    await hit(p.locator('.kd-stop'));
    const quick=id=>hit(p.locator((mobile?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.'+id+'"]').first());
    const arcs=entities.locator('path');
    const arc=arcs.nth(await arcs.evaluateAll(nodes=>{
      const lengths=nodes.map(n=>n.getTotalLength());
      return lengths.indexOf(Math.max(...lengths));
    }));
    const [x,y,length]=await arc.evaluate(el=>{
      const l=el.getTotalLength(),q=el.getPointAtLength(l/2).matrixTransform(el.getScreenCTM());
      return [q.x,q.y,l];
    });
    await cmd('Правка','draft.divide');
    if(mobile)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    assert.ok(await arc.evaluate(n=>!!n.closest('[data-selected]')),'Wrong curve under pointer');
    await p.getByLabel('Способ деления').selectOption('length');
    const cut=p.getByLabel('От начала, мм');
    await cut.fill('0');await hit(button('Применить'));
    await p.locator('.kd-error').waitFor({state:'attached'});
    assert.equal(await entities.count(),count);
    await cut.fill(String(length/3));await hit(button('Применить'));
    await entities.nth(count).waitFor({state:'attached'});
    const divided=await arcs.evaluateAll(nodes=>nodes.slice(-2).map(n=>n.getTotalLength()));
    assert.ok(Math.abs(divided[0]-length/3)<length*.003,'Unexpected division '+divided);
    await quick('undo');assert.equal(await entities.count(),count);
    await quick('redo');assert.equal(await entities.count(),count+1);
    await quick('undo');await quick('save');
    await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
    await p.reload();await entities.nth(count-1).waitFor({state:'attached'});
    await p.screenshot({path:file+'.png'});
    await cmd('Ещё','draft.download');
    await p.getByLabel('Имя файла').fill(name);
    const dl=p.waitForEvent('download');await hit(button('Скачать'));
    await (await dl).saveAs(file+'.asa-cad.json');
    const doc=JSON.parse(await readFile(file+'.asa-cad.json','utf8'));
    const sheet=doc.sheets[0];
    assert.equal(sheet.scale,plan.scale);
    assert.equal(sheet.orientation,plan.orientation);
    assert.deepEqual(errors,[]);
    const error=compare(plan.paths,sheet.entities);
    await writeFile(file+'.plan.json',JSON.stringify({...plan,error}));
    console.log(device,name,count,plan.paths.flat().filter(x=>x.mid).length,error,'PASS');
  }catch(err){
    await p.screenshot({path:file+'-error.png'});
    console.log(name,device,await entities.count(),await p.locator('.kd-status').allTextContents(),errors);throw err;
  }finally{await p.close();}
}
try{
  const names=dir?(await readdir(dir)).filter(n=>n.endsWith('.dxf')):['sample.dxf'];
  assert.ok(names.length);
  for(const name of names.sort((a,b)=>Number(b==='1509-5.dxf')-Number(a==='1509-5.dxf'))){
    const plan=measure(dir?await readFile(dir+'/'+name,'latin1'):sample);
    await Promise.all([false,true].map(m=>draw(name.slice(0,-4),plan,m)));
  }
}finally{await browser.close();}