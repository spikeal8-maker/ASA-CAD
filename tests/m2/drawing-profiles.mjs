import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {readdir,readFile,mkdir} from 'node:fs/promises';
import {root} from './drawing-lab.mjs';

const folder=process.env.ASA_KOMPAS_SAMPLES;
const out=root+'/curve-tests';
await mkdir(out,{recursive:true});
const b=await chromium.launch();
const simple=['0','SECTION','2','ENTITIES','0','LWPOLYLINE','90','4','70','1','10','0','20','0','42','-1',
  '10','0','20','60','10','140','20','60','42','-1','10','140','20','0','0','ENDSEC','0','EOF'].join('\n');
try{
  for(const mobile of [false,true]){
    const device=mobile?'touch':'desktop';
    const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:840},hasTouch:mobile,isMobile:mobile});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7500);
    const btn=name=>p.getByRole('button',{name,exact:true});
    const hit=el=>mobile?el.tap():el.click();
    const entities=p.locator('[data-entity]');
    const command=async(group,id)=>{
      if(group!=='Ещё'||mobile){
        await hit(btn('Все команды · '+group));
        await hit(p.locator('.kd-palette [data-command-id="draft.'+id+'"]'));
      }else await hit(p.locator('.kd-ribbon [data-command-id="draft.'+id+'"]').first());
    };
    const point=async xy=>{
      const [x,y]=await p.locator('[data-model]').evaluate((g,pt)=>{
        const q=new DOMPoint(...pt).matrixTransform(g.getScreenCTM());
        return [q.x,q.y];
      },xy);
      assert.ok(await p.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('.kd-canvas'),[x,y]),'Point outside viewport '+x+','+y);
      if(mobile)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    };
    try{
      await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
      await hit(p.locator('.workshop-lessons button').first());
      await p.locator('.kd-canvas').waitFor();
      const names=folder?(await readdir(folder)).filter(f=>f.endsWith('.dxf')):['profile.dxf'];
      assert.ok(names.length);
      for(const name of names){
        const buffer=folder?await readFile(folder+'/'+name):Buffer.from(simple);
        await command('Ещё','import');
        await p.locator('input[type=file]').setInputFiles({name,mimeType:'application/octet-stream',buffer});
        const title=name.split('.')[0];
        await p.getByLabel('Имя проекта').fill(title);
        await hit(btn('Открыть в новой вкладке'));
        await p.getByRole('tab',{name:title,selected:true,exact:true}).waitFor();
        await entities.first().waitFor({state:'attached'});
        await p.waitForTimeout(170);
        const n=await entities.count();
        const arcs=await entities.locator('path').count();
        assert.ok(arcs>0,name);
        const snap=kind=>p.screenshot({path:out+'/'+device+'-'+title+'-'+kind+'.png'});
        await snap('import');
        if(!folder||name==='1509-608.dxf'){
          if(mobile)await command('Геометрия','slot');
          else{
            await hit(btn('Все команды · Геометрия'));
            const search=p.getByLabel('Найти инструмент');
            await search.fill('паз');
            await search.press('Enter');
            await p.locator('.kd-palette').waitFor({state:'detached'});
            assert.equal(await p.locator('.kd-canvas').getAttribute('data-mode'),'slot');
          }
          const origin=folder?[11730,-7330]:[35,30];
          for(const [x,y] of [[0,0],[70,0],[35,10]]){
            if(mobile)await point([origin[0]+x,origin[1]+y]);
            else{
              const h=p.getByLabel('Координата X, мм'),v=p.getByLabel('Координата Y, мм');
              await h.click();await h.fill(String(origin[0]+x));await h.press('Enter');
              assert.ok(await v.evaluate(n=>document.activeElement===n));
              await v.fill(String(origin[1]+y));await v.press('Enter');
            }
          }
          await entities.nth(n+3).waitFor({state:'attached'});
          assert.equal(await entities.count(),n+4);
          await snap('slot');
        }
        const before=await entities.count();
        const path=entities.locator('path').first();
        const middle=await path.evaluate(el=>{
          const p=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM());
          return [p.x,p.y];
        });
        await command('Правка','divide');
        if(mobile)await p.touchscreen.tap(...middle);else await p.mouse.click(...middle);
        await p.getByLabel('Число частей').fill('3');
        await hit(btn('Применить'));
        assert.equal(await entities.count(),before+2);
        const quick=id=>hit(p.locator((mobile?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.'+id+'"]').first());
        await quick('undo');assert.equal(await entities.count(),before);
        await quick('redo');assert.equal(await entities.count(),before+2);
        await quick('save');await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
        await p.reload();await entities.first().waitFor({state:'attached'});
        assert.equal(await entities.count(),before+2);
        console.log(device,name,n,arcs,'PASS');
      }
      assert.deepEqual(errors,[]);
    }catch(err){
      await p.screenshot({path:out+'/error-'+device+'.png'});
      console.log(await p.locator('.kd-status').allTextContents(),errors);throw err;
    }finally{await p.close();}
  }
}finally{await b.close();}
