import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir} from 'node:fs/promises';
import {root} from './drawing-lab.mjs';
import {geometry,edit,setup,diff} from './curve-cases.mjs';

await mkdir(root,{recursive:true});
const browser=await chromium.launch();
const touch=process.argv.includes('--touch');
const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},hasTouch:touch,isMobile:touch});
const errors=[];
p.on('pageerror',err=>errors.push(err.message));
p.on('dialog',d=>d.accept());
p.setDefaultTimeout(4500);
const btn=name=>p.getByRole('button',{name,exact:true});
const hit=el=>touch?el.tap():el.click();
const entities=p.locator('[data-entity]');
const tool=name=>'[data-command-id="'+name+'"]';
const command=async(group,id)=>{
  await hit(btn('Все команды · '+group));
  await hit(p.locator('.kd-palette '+tool(id==='hatch'?'drawing.hatch':'draft.'+id)).first());
};
async function point(pt){
  const [x,y]=await p.locator('[data-model]').evaluate((g,pt)=>{
    const q=new DOMPoint(...pt).matrixTransform(g.getScreenCTM());
    return [q.x,q.y];
  },pt);
  if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
}
const undo=()=>hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+tool('system.undo')).first());
const geom=async(id,points,group='Геометрия')=>{
  await command(group,id);
  if(touch&&points.length&&await p.locator('.kd-panel').isVisible())await hit(btn('К листу'));
  for(const pt of points)await point(pt);
  if(id==='polyline')await hit(p.locator('.kd-viewbar '+tool('draft.finish')));
};
const stop=async()=>{
  if(await p.locator('.kd-stop').isVisible())await hit(p.locator('.kd-stop'));
};
const model=()=>entities.evaluateAll(ns=>ns.map(n=>n.innerHTML).join(''));
let current='setup';
try{
  await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await hit(btn('Компас'));await hit(p.locator('[data-kind=drawing]'));
  await p.getByLabel('Шаблон чертежа').selectOption('a4');
  await hit(btn('Создать и открыть'));await p.locator('.kd-canvas').waitFor();
  for(const [group,commands] of [['Геометрия',geometry],['Правка',edit]]){
    await hit(btn('Все команды · '+group));
    const dialog=p.locator('.kd-palette');
    const ids=await dialog.locator('[data-command-id]').evaluateAll(ns=>ns.map(n=>n.dataset.commandId.split('.').at(-1)));
    assert.deepEqual(ids.filter(id=>!geometry[id]&&!edit[id]),[]);
    assert.deepEqual(Object.keys(commands).filter(id=>!ids.includes(id)),[]);
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(group==='Геометрия'){
      await p.getByLabel('Найти инструмент').fill('дуговой паз');
      assert.deepEqual(await dialog.locator('[data-command-id]').allTextContents(),['Дуговой паз']);
    }
    await hit(btn('Закрыть инструменты'));
  }
  for(const [id,pts] of setup){current='setup '+id;await geom(id,pts);await stop();}
  assert.equal(await entities.count(),setup.length);
  for(const [group,commands] of [['Геометрия',geometry],['Правка',edit]]){
    for(const [id,pts] of Object.entries(commands)){
      if(process.env.ONLY&&!process.env.ONLY.split(',').includes(id))continue;
      current=id;
      if(id==='removeCorner')await geom('fillet',[[215,155]]);
      if(['copy','edit','delete'].includes(id)){
        await geom('select',[[105,125]],'Правка');
      }
      const before=await model(),n=await entities.count();
      await geom(id,pts,group);
      if(id==='select'){
        assert.equal(await p.locator('[data-selected]').count(),1);
        console.log(id,'PASS');continue;
      }
      if(id==='edit'){
        await p.locator('.kd-form input[name=x0]').first().fill('90');
      }
      if(['edit','move','rotate','array','mirror','scale','polarArray','divide','explode'].includes(id)){
        if(touch&&id==='polarArray')await hit(p.locator('.kd-parameters'));
        await hit(p.locator('.kd-panel').getByRole('button',{name:'Применить',exact:true}));
      }
      assert.equal(await entities.count(),n+(diff[id]??1),id+' '+await p.locator('.kd-status').innerText());
      assert.ok(before!==await model(),id+' left geometry unchanged');
      await stop();await undo();
      assert.equal(await entities.count(),n);
      if(id==='removeCorner')await undo();
      assert.equal(await entities.count(),setup.length);
      console.log(id,'PASS');
    }
  }
  assert.deepEqual(errors,[]);
} catch(err){
  console.log('FAILED',current,errors,await p.locator('.kd-status').allTextContents());
  await p.screenshot({path:root+'/matrix-'+(touch?'phone':'desktop')+'.png'});throw err;
}finally{await browser.close();}
