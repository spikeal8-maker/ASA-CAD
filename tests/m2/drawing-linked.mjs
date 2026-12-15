import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {root} from './drawing-lab.mjs';

await mkdir(root,{recursive:true});
const browser=await chromium.launch();
async function run(touch){
  const prefix=root+'/'+(touch?'phone':'desktop')+'-linked';
  const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},hasTouch:touch,isMobile:touch});
  p.setDefaultTimeout(15000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const hit=l=>touch?l.tap():l.click();
  const btn=name=>p.getByRole('button',{name,exact:true});
  const snap=id=>p.screenshot({path:prefix+'-'+id+'.png'});
  const canvas=p.locator('.kd-canvas'),d=p.locator('dialog.kd-solid');
  const dialog=p.locator('dialog.asa-link-dialog');
  const ready=p.locator('[data-testid="cad-viewport"][data-bounds*=","]');
  const go3d=()=>hit(p.locator('.kd-viewbar .kd-to-part'));
  const storage=url=>p.evaluate(url=>{
    const value=localStorage.getItem('asa-cad-local-project:'+url.split('/').pop()+':state');
    const data=JSON.parse(value);
    return {revision:data.revision,doc:JSON.parse(data.serializedDocument)};
  },url);
  async function draw(type,points){
    await hit(btn('Все команды · Геометрия'));
    await hit(p.locator('.kd-palette [data-command-id="draft.'+type+'"]').first());
    if(touch&&await p.locator('.kd-panel').isVisible())await hit(btn('К листу'));
    for(const [x,y] of points){
      await p.getByLabel('Координата X, мм').fill(String(x));
      await p.getByLabel('Координата Y, мм').fill(String(y));
      await p.keyboard.press('Enter');
    }
    if(await p.locator('.kd-stop').isVisible())await hit(p.locator('.kd-stop'));
  }
  async function edit(x,y,label,value){
    const q=await p.locator('[data-model]').evaluate((g,pt)=>{
      const v=new DOMPoint(...pt).matrixTransform(g.getScreenCTM());return [v.x,v.y];
    },[x,y]);
    if(touch)await p.touchscreen.tap(...q);else await p.mouse.click(...q);
    if(touch&&!await p.locator('.kd-panel').isVisible())await hit(p.getByLabel('Параметры',{exact:true}).first());
    await p.locator('.kd-panel').getByLabel(label,{exact:true}).fill(String(value));
    await hit(btn('Применить'));
    if(touch&&await p.locator('.kd-panel').isVisible())await hit(btn('К листу'));
    await hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.save"]').first());
    await p.locator('.kd-title[data-document-dirty="false"]').waitFor({timeout:60000});
    await p.locator('.asa-link-report').waitFor();
  }
  try{
    await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await hit(btn('Компас'));await hit(p.locator('[data-kind=drawing]'));
    await p.getByLabel('Шаблон чертежа').selectOption('a4');
    await hit(btn('Создать и открыть'));await canvas.waitFor();
    const source=p.url();
    await draw('rectangle',[[40,65],[120,115]]);
    await draw('polyline',[[40,135],[120,135],[120,155],[70,155],[70,175],[40,175],[40,135]]);
    await draw('polyline',[[140,135],[190,135],[190,175],[150,175],[150,155],[140,155],[140,135]]);
    await draw('circle',[[90,145],[95,145]]);
    await draw('circle',[[55,85],[59,85]]);
    assert.equal(await p.locator('[data-entity]').count(),5);
    await snap('sheet');await go3d();await hit(btn('По проекциям'));
    assert.equal(await d.locator('polygon.outer').count(),3);
    assert.equal(await d.locator('polygon.hole').count(),2);
    await d.getByLabel('Название детали').fill('Ступень');
    await d.evaluate(el=>el.scrollTop=0);await snap('profiles');
    await hit(btn('Построить 3D'));
    await ready.locator('canvas').waitFor({timeout:90000});await snap('preview');
    await hit(btn('Создать в новой вкладке'));await d.waitFor({state:'detached'});
    await ready.locator('canvas').waitFor({timeout:60000});const target=p.url();
    assert.notEqual(source,target);
    const before=await storage(target);
    assert.equal(before.doc.features.length,4);
    await p.reload();await ready.locator('canvas').waitFor({timeout:60000});
    await hit(p.locator('.asa-link-button'));await hit(btn('Открыть чертёж'));await canvas.waitFor();
    assert.equal(p.url(),source);
    await edit(95,145,'Радиус',6);
    assert.match(await p.locator('.asa-link-report').innerText(),/Перестроено/);
    const after=await storage(target);
    assert.equal(after.doc.documentId,before.doc.documentId);
    assert.equal(after.doc.sketches.flatMap(s=>s.entities).find(e=>e.type==='circle'&&e.data.diameter===12)?.data.diameter,12);
    await writeFile(prefix+'-drawing.asa-cad.json',JSON.stringify((await storage(source)).doc));
    await writeFile(prefix+'-part.asa-cad.json',JSON.stringify(after.doc));
    await snap('saved');
    await hit(btn('Закрыть сообщение о связи'));
    await edit(80,115,'Ширина',90);
    assert.match(await p.locator('.asa-link-report').innerText(),/Ширина/);
    assert.deepEqual(await storage(target),after);
    await snap('conflict');await hit(btn('Закрыть сообщение о связи'));
    await edit(80,115,'Ширина',80);
    await hit(p.getByRole('tab',{name:'Ступень'}));
    await ready.locator('canvas').waitFor({timeout:60000});assert.equal(p.url(),target);
    await snap('reopened');
    await hit(p.locator('.asa-link-button'));await hit(btn('Разорвать связь'));
    await dialog.waitFor({state:'detached'});
    await p.reload();await ready.waitFor({timeout:60000});
    assert.equal(await p.locator('.asa-link-button').count(),0);
    await hit(p.locator('.kd-documents [role=tab]').first());await canvas.waitFor();
    await go3d();await hit(btn('По проекциям'));await hit(btn('Построить 3D'));
    await ready.locator('canvas').waitFor({timeout:60000});
    await hit(btn('Связать существующую'));await hit(btn('Связать и открыть'));
    await d.waitFor({state:'detached'});await ready.waitFor({timeout:60000});
    assert.equal(p.url(),target);await p.locator('.asa-link-button').waitFor();
    await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await hit(p.locator('.workshop-lessons button').filter({hasText:'Ступенчатая опора'}));
    await canvas.waitFor();await snap('lesson');await go3d();await hit(btn('По проекциям'));
    assert.equal(await d.locator('polygon.outer').count(),3);
    assert.equal(await d.locator('polygon.hole').count(),2);
    assert.deepEqual(errors,[]);
    console.log(touch?'phone':'desktop','PASS three profiles, transverse hole edit, same part, failure recovery, unlink');
  }catch(e){await snap('failure');console.log(errors,(await d.allTextContents()).join('').slice(0,540));throw e;}
  finally{await p.close();}
}
try{await run(false);await run(true);}finally{await browser.close();}
