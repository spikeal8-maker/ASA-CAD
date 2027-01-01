import {checkPressHandle,commitAfterDrag} from './press-pull-drag.mjs';
import assert from 'node:assert/strict';
import {launchFusionBrowser,createFusionPart,saveFusionDocument} from './FusionBrowserHarness.mjs';
import {home,clickWorld} from './fusion-solid-flow-support.mjs';

const browser=await launchFusionBrowser();
const out=process.env.ASA_FACE_DIR;
async function verify(phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  page.setDefaultTimeout(14000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const L=s=>page.locator(s);
  const click=l=>phone?l.tap():l.click();
  const shot=async key=>{if(out)await page.screenshot({path:out+'/'+key+(phone?'-phone':'-desktop')+'.png'});};
  const group=id=>click(L('[data-native-group="Solid'+id+'Panel"]'));
  const menu=id=>click(L('.live-ribbon-menu [data-native-menu-command="'+id+'"]'));
  const view=page.getByTestId('cad-viewport');
  const quick=id=>click(L('.live-quickbuttons [data-command-id="system.'+id+'"]'));
  const mode=async key=>{
    await page.getByLabel('Редактор детали',{exact:true}).selectOption(key);
    await L('[data-mode="'+key+'"] .cad-app[data-recompute-status=clean]').waitFor();
    await view.locator('canvas').waitFor();
  };
  const bounds=expected=>page.waitForFunction(expected=>{
    const actual=document.querySelector('[data-testid=cad-viewport]')?.getAttribute('data-bounds')?.split(',').map(Number);
    return actual?.length===6&&expected.every((n,i)=>Math.abs(n-actual[i])<.001);
  },expected);
  const show=async id=>{
    await click(L(phone?'.live-workspace-compact':'.live-workspace'));
    await click(L('.live-ribbon-menu [data-item=views]'));
    await click(L('.live-ribbon-menu [data-command-id="view.'+id+'"]'));
    await L('[data-testid="cad-viewport"][data-view-name="'+(id==='iso'?'isometric':id)+'"]').waitFor();
  };
  const fields=L('.press-pull:visible');
  const input=fields.getByLabel('Смещение, мм');
  const commit=L('.live-parameters .live-commit:visible,.k-params-panel [data-param-commit]:visible');
  const press=async (point,kompas=false,offset=false)=>{
    if(kompas)await click(L('.k-command-ribbon [data-command-id="part.offsetFace"]').first());
    else if(offset){await group('Modify');await menu('FusionOffsetFacesCommand');}
    else await click(L('[data-native-command=FusionPressPullCommand]').first());
    await fields.waitFor();
    assert.ok(await commit.isDisabled());
    await clickWorld(page,point,phone);
    await L('.press-pull:not([data-face-axis=""])').first().waitFor();
    return fields.getAttribute('data-face-axis');
  };
  const box=async()=>{
    await group('Create');await menu('PrimitiveBox');
    const panel=L('.live-box-parameters');
    await click(panel.locator('.live-commit'));
    await panel.waitFor({state:'detached',timeout:45000});
  };
  try{
    if(process.env.ASA_FACE_FIXTURE){
      const {verifySupport}=await import('./press-pull-support.mjs');
      await verifySupport(page,{phone,L,view,bounds,show,shot,press,input,click,commit,fields,quick,mode});
    }
    await page.goto(home,{waitUntil:'networkidle'});
    const id=await createFusionPart(page,'Сдвиг одной грани');
    await box();
    const base=[-30,-20,0,30,20,10];
    await bounds(base);
    await show('right');
    assert.equal(await press([30,0,5]),'+X');
    await checkPressHandle(page,phone,input,true,shot);
    const dragged=Number(await input.inputValue());
    await commitAfterDrag(page,phone,commit);await bounds([-30,-20,0,30+dragged,20,10]);
    await quick('undo');await bounds(base);
    await show('right');await press([30,0,5]);
    await input.fill('-60');
    assert.ok(await commit.isDisabled());
    await input.press('Escape');
    await fields.waitFor({state:'detached'});
    await bounds(base);
    const cases=[['right',0,1,5],['back',1,1,-4],['bottom',2,-1,3],
      ['left',0,-1,-6],['front',1,-1,1.5],['top',2,1,8]];
    const expected=[...base];
    for(const [name,axis,sign,delta] of cases){
      const index=axis+(sign>0?3:0);
      await show(name);
      const point=[0,0,5];
      point[axis]=expected[index];
      const face=await press(point,false,name==='back');
      assert.equal(face,(sign>0?'+':'−')+'XYZ'[axis]);
      await input.fill(String(delta).replace('.',','));
      if(name==='right')await shot('shift');
      if(name==='left')await input.press('Enter');
      else if(name==='front')await page.keyboard.press('Enter');
      else await click(commit);
      await fields.waitFor({state:'detached'});
      expected[index]+=sign*delta;
      await bounds(expected);
      if(name==='right'){
        await quick('undo');await bounds(base);
        await quick('redo');await bounds(expected);
      }
    }
    await show('iso');
    const saved=(await saveFusionDocument(page,id)).document;
    assert.deepEqual(saved.features.map(f=>f.type),['extrude']);
    assert.deepEqual(saved.dimensions.map(d=>d.value),[59,37.5]);
    assert.equal(saved.features[0].parameters.start,-3);
    assert.equal(saved.features[0].parameters.distance,21);
    await page.reload();await bounds(expected);
    await mode('vassalite');await bounds(expected);await shot('asa-shift');
    await mode('kompas');await bounds(expected);
    assert.equal(await press([0,0,18],true),'+Z');
    await checkPressHandle(page,phone,input,false,shot);
    await input.fill('-2');
    await input.press('Escape');await fields.waitFor({state:'detached'});
    await bounds(expected);
    await press([0,0,18],true);
    await input.fill('-2');await shot('kompas-shift');
    if(phone)await commitAfterDrag(page,phone,commit);
    else await input.press('Enter');
    await fields.waitFor({state:'detached'});
    expected[5]-=2;await bounds(expected);
    await mode('fusion');await bounds(expected);
    await saveFusionDocument(page,id);await page.reload();await bounds(expected);
    await page.goto(home,{waitUntil:'networkidle'});
    const button=name=>click(page.getByRole('button',{name,exact:true}));
    await button('Создать проект — ASA 3D');
    await page.getByLabel('Название проекта',{exact:true}).fill('Брусок без эскиза');
    await button('Создать и открыть');
    await L('.a3-stage canvas').waitFor();
    const freeId=new URL(page.url()).pathname.split('/').at(-1);
    await button('Брусок');
    await click(L('.a3-stage canvas'));
    await L('.a3-editor[data-objects="1"][data-recompute-status="clean"]').waitFor({timeout:60000});
    await mode('fusion');
    await show('top');
    await L('[data-testid="cad-viewport"][data-bounds*=","]').waitFor();
    const limits=(await view.getAttribute('data-bounds')).split(',').map(Number);
    const center=[(limits[0]+limits[3])/2,(limits[1]+limits[4])/2,limits[5]];
    assert.equal(await press(center),'+Z');
    await input.fill('9');
    await click(fields.getByLabel('Обратить направление'));
    await click(commit);
    limits[5]-=9;
    await bounds(limits);
    const objects=(await saveFusionDocument(page,freeId)).document;
    assert.deepEqual(objects.features.map(f=>f.type),['objects']);
    assert.equal(objects.sketches.length,0);
    assert.equal(objects.features[0].parameters.objects[0].shape.height,limits[5]-limits[2]);
    await mode('kompas');await bounds(limits);
    await mode('vassalite');await bounds(limits);
    await page.reload();await bounds(limits);await shot('free');
    assert.deepEqual(errors,[]);
    console.log('PASS Fusion 6 faces, КОМПАС, ASA 3D, history & reload',phone,expected);
  }catch(error){
    await shot('error');
    console.log('face failure',phone,error.message,errors,await view.getAttribute('data-bounds'),(await L('body').innerText()).slice(-365));
    throw error;
  }finally{await page.close();}
}
try{await Promise.allSettled([verify(false),verify(true)]).then(rs=>{for(const r of rs)if(r.status==="rejected")throw r.reason;});}finally{await browser.close();}
