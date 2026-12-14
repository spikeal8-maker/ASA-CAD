import {plans} from './workshop-plans.mjs';
import {checkWorkshop} from './workshop-check.mjs';
import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {root} from './drawing-lab.mjs';

const out=root+'/workshop';
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
async function draw(name,plan,mobile){
  const device=mobile?'touch':'desktop';
  const file=out+'/'+device+'-'+name;
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},hasTouch:mobile,isMobile:mobile});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(15000);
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
    const d=p.locator('dialog.kd-rel');
    const open=async()=>{
      await hit(button('Параметрика и история'));
      await hit(d.getByRole('button',{name:/^Построения/}));
    };
    const close=()=>hit(button('Закрыть параметрику'));
    const field=t=>d.getByLabel(t,{exact:true});
    const fill=(t,x)=>field(t).fill(String(x));
    const execute=async label=>{
      await hit(button(label));await d.locator('fieldset:not([disabled])').waitFor();
      assert.deepEqual(await d.locator('[role=alert]').allTextContents(),[]);
    };
    const quick=id=>hit(p.locator((mobile?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.'+id+'"]').first());
    const reload=async()=>{
      const count=await entities.count();
      await quick('save');await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
      await p.reload();await entities.nth(count-1).waitFor({state:'attached'});
      assert.equal(await entities.count(),count);
    };
    const download=async label=>{
      await cmd('Ещё','draft.download');
      await p.getByLabel('Имя файла').fill(name+' '+label);
      const dl=p.waitForEvent('download');await hit(button('Скачать'));
      const path=file+'-'+label+'.asa-cad.json';
      await (await dl).saveAs(path);
      await p.screenshot({path:file+'-'+label+'.png'});
      return JSON.parse(await readFile(path,'utf8')).sheets[0];
    };
    await open();
    let pointer=0;
    for(const [i,{title,x,y,steps,grid,snap,anchor}] of plan.parts.entries()){
      if(i)await hit(button('＋ Контур'));
      if(title==='Указатель')pointer=await entities.count()+1;
      await fill('Имя построения',title);
      if(snap||anchor){
        const [n,k]=snap??anchor;
        await field('Привязка базы').selectOption({label:'№'+(snap?pointer+n:n)+' · '+k});
      }
      const ref=snap||anchor?'Смещение':'База';
      await fill(ref+' X',x+(snap||anchor?0:plan.origin[0]));
      await fill(ref+' Y',y+(snap||anchor?0:plan.origin[1]));
      await hit(d.getByText('Вставить таблицу размеров',{exact:true}));
      await fill('Таблица размеров',steps.join('\n'));
      await hit(button('Заполнить участки'));
      await execute('Построить контур');
      assert.equal(await field('Построение').locator('option').count(),i+2);
      if(grid){
        await hit(d.getByText('Массив построения',{exact:true}));
        for(const [j,label] of ['Столбцы','Строки','Шаг X','Шаг Y'].entries())await fill(label,grid[j]);
        await execute('Создать сетку');
      }
    }
    await close();await reload();
    const before=await download('before');
    await open();
    const [index,d1,v1,d2,v2]=plan.change;
    const select=()=>field('Построение').selectOption({index:index+1});
    await select();await fill(d1,v1);await execute('Перестроить операцию');
    await select();await fill(d2,v2);await execute('Перестроить операцию');
    await select();
    assert.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth+1));
    await p.screenshot({path:file+'-editor.png'});
    await close();await quick('undo');await quick('redo');await reload();
    const after=await download('after');
    await open();await select();
    assert.equal(+await field(d1).inputValue(),v1);assert.equal(+await field(d2).inputValue(),v2);
    await hit(d.getByRole('button',{name:/^История/}));
    await p.screenshot({path:file+'-history.png'});
    await execute('0 Исходное состояние');
    assert.equal(await entities.count(),0);
    await hit(d.locator('.kd-rel-step').last().locator('button').first());
    await close();
    const restored=await download('replay');
    assert.deepEqual(restored.entities,after.entities);
    assert.deepEqual(restored.features,after.features);
    assert.deepEqual(errors,[]);
    const stats=await checkWorkshop(name,plan,before,after);
    console.log(device,name,JSON.stringify(stats),'PASS');
  }catch(error){
    console.log(name,device,errors,await p.locator('[role=alert],.kd-features small').allTextContents());
    await p.screenshot({path:file+'-error.png'});throw error;
  }finally{await p.close();}
}
try{
  for(const [name,plan] of Object.entries(plans)){
    if(process.env.ONLY&&!process.env.ONLY.split(',').includes(name))continue;
    for(const mobile of [false,true])await draw(name,plan,mobile);
  }
}finally{await browser.close();}