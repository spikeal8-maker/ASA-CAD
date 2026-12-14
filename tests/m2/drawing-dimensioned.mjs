import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {inspectProfile} from './profile-check.mjs';
import {sequence} from './profile-dimensions.mjs';
import {root} from './drawing-lab.mjs';

const out=root+'/dimensioned';
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
async function draw(mobile){
  const name='1509-5';
  const plan={orientation:'landscape',scale:.04};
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
    const snap=async(index,side=2)=>{
      const [x,y]=await entities.nth(index).locator('line').first().evaluate((l,i)=>{
        const at=k=>i?Number(l.getAttribute(k+i)):(Number(l.getAttribute(k+1))+Number(l.getAttribute(k+2)))/2;
        const q=new DOMPoint(at('x'),at('y')).matrixTransform(l.getScreenCTM());
        return [q.x,q.y];
      },side);
      if(mobile)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    };
    const quick=id=>hit(p.locator((mobile?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.'+id+'"]').first());
    let count=0,tooth,head,tail;
    const field=(label,value)=>p.getByLabel(label,{exact:true}).fill(String(value));
    const snapBase=async base=>{
      if(!base)await point([1150,2400]);
      else if(Array.isArray(base))await snap(0,1);
      else if(base==='tail')await snap(tail,1);
      else await snap(base==='tooth'?tooth:base==='head'?head:count-1);
    };
    for(const [label,base,legs,array] of sequence){
      await cmd('Геометрия','draft.autoline');
      await snapBase(base);
      await hit(button('По размерам'));
      const editor=p.locator('.kd-chain-editor');
      if(Array.isArray(base)){
        await field('От базы по X, мм',base[0]);await field('От базы по Y, мм',base[1]);
      }
      const n=legs.length+legs.filter(a=>a[2]).length;
      if(label==='Выступ')tooth=count+n-1;
      if(label==='Указатель'){tail=count;head=count+n-1;}
      for(const [u,v,r,polar] of legs){
        await editor.getByLabel('Следующая сторона').selectOption(polar||'xy');
        await editor.locator('[name=u]').fill(String(u));
        await editor.locator('[name=v]').fill(String(v));
        if(r)await editor.locator('[name=r]').fill(String(r));
        await hit(button('Добавить сторону'));
        assert.deepEqual(await editor.locator('[role=alert]').allTextContents(),[]);
      }
      if(label==='Выступ'){
        for(const y of [170,180]){
          await editor.getByLabel('Сторона контура').selectOption('1');
          await editor.locator('[name=v]').fill(String(y));
          await hit(button('Обновить сторону'));
          assert.deepEqual(await editor.locator('[role=alert]').allTextContents(),[]);
        }
        await p.screenshot({path:file+'-chain.png'});
      }
      await hit(button('Создать контур'));count+=n;
      await entities.nth(count-1).waitFor({state:'attached'});
      if(array){
        await cmd('Правка','draft.array');
        await hit(p.getByLabel('Последний контур целиком',{exact:false}));
        for(const [key,value] of Object.entries({'Столбцов':array.nx??1,'Строк':array.ny??1,'Смещение X':array.x??0,'Смещение Y':array.y??0}))await field(key,value);
        if(array.gaps)await p.getByLabel('Разные шаги X').fill(array.gaps);
        const before=count;
        count+=n*((array.nx??array.ny)-1);
        await hit(button('Применить'));
        await entities.nth(count-1).waitFor({state:'attached'});
        if(label==='Выступ'){
          await quick('undo');assert.equal(await entities.count(),before);
          await quick('redo');assert.equal(await entities.count(),count);
          await p.screenshot({path:file+'-array.png'});
        }
      }
      assert.equal(await entities.count(),count);console.log(device,label,count);
    }
    for(const [id,a,i,b,j,x,y] of [
      ['horizontalSize',85,0,5,0,3800,2040],
      ['verticalSize',2,0,21,0,6990,3300],
      ['horizontalSize',56,0,31,0,5650,4580]
    ]){
      await cmd('Размеры','draft.'+id);
      await snap(a,i);await snap(b,j);await point([x,y]);
      await entities.nth(count++).waitFor({state:'attached'});
      await hit(p.locator('.kd-stop'));
    }
    await quick('save');
    await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
    await p.reload();await entities.nth(count-1).waitFor({state:'attached'});
    const grid=p.locator('.kd-viewbar [data-command-id="draft.grid"]');
    if(await grid.getAttribute('aria-pressed')==='true')await hit(grid);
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
    assert.equal(sheet.entities.length,count);
    await inspectProfile(sheet.entities);
    console.log(device,count,'PASS');
  }catch(err){
    await p.screenshot({path:file+'-error.png'});
    console.log(device,await entities.count(),await p.locator('.kd-status,.kd-alert').allTextContents(),errors);throw err;
  }finally{await p.close();}
}
try{for(const mobile of [false,true])await draw(mobile);}
finally{await browser.close();}