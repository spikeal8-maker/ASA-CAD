import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

export const root='test-results/kompas-drawing';
export async function exercise(name,work,template='a4') {
  await mkdir(root,{recursive:true});
  const browser=await chromium.launch();
  const p=await browser.newPage({viewport:{width:1920,height:1040}});
  const errors=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',err=>errors.push(err.message));
  const snap=id=>p.screenshot({path:root+'/after-'+id+'.png'});
  const button=text=>p.getByRole('button',{name:text,exact:true});
  const key=k=>p.keyboard.press(k);
  const action=async id=>{
    const a=p.locator('[data-command-id="'+id+'"]').first();
    if(!(await a.count())){
      const menu={'draft.download':'Файл','draft.help':'Справка','draft.tree':'Вид','draft.properties':'Вид','draft.removeSheet':'Управление'}[id]??(['polarArray','reflectLine','divide','explode','copyVector'].includes(id.split('.')[1])?'Правка':'Черчение');
      assert.ok(menu,'No command surface for '+id);await p.locator('.kd-menu').getByRole('button',{name:menu,exact:true}).click();
    }
    await a.click();
  };
  const entities=p.locator('[data-entity]');
  const canvas=p.locator('.kd-canvas');
  async function click(x,y) {
    const screen=await p.locator('[data-model]').evaluate((g,pt)=>{
      const q=new DOMPoint(...pt).matrixTransform(g.getScreenCTM());
      return [q.x,q.y];
    },[x,y]);
    await p.mouse.click(...screen);
  }
  async function draw(id,...points) { await action(id);for(const q of points)await click(...q); }
  async function save(){
    await key('Control+s');
    await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
  }
  try{
    await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await button('Компас').click();
    await p.locator('[data-kind=drawing]').click();
    if(template)await p.getByLabel('Шаблон чертежа').selectOption(template);
    await button('Создать и открыть').click();
    await canvas.waitFor();
    await work({p,action,draw,save,snap,key,click,button,canvas,entities});
    assert.deepEqual(errors,[]);
    console.log(name+' PASS');
  }catch(e){await snap(name+'-error');console.error(errors,await p.locator('.kd-status').textContent({timeout:500}).catch(()=>''));throw e;}
  finally{await browser.close();}
}
