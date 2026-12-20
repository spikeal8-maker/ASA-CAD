import assert from 'node:assert/strict';
import {createFusionPart, saveFusionDocument} from '../m3/FusionBrowserHarness.mjs';
import {home, makeXYRectangleSketch, runExtrudeCase, clickWorld, projectWorld} from '../m3/fusion-solid-flow-support.mjs';

// Sample the captured WebGL frame itself. Selection state alone cannot detect
// the old regression where all 12 edges changed colour at once.
async function stroke(page,points,file){
  // Measure the projection only after the new command panel has resized
  // the canvas. Otherwise the screenshot and probes can use different poses.
  await page.locator('.cad-viewport').evaluate(async view=>{
    const pose=()=>[view.dataset.cameraPosition,view.dataset.cameraTarget,view.clientWidth,view.clientHeight].join('/');
    let last=pose(), frames=0;
    for(let i=0;i<40&&frames<3;i++){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const now=pose();
      frames=now===last?frames+1:0;
      last=now;
    }
  });
  const probes=await Promise.all(points.map(async p=>{
    const {x,y}=await projectWorld(page,p);
    return [Math.round(x),Math.round(y)];
  }));
  const png=await page.screenshot({path:file});
  const counts=await page.evaluate(async ({probes,bytes})=>{
    const im=new Image(); im.src='data:image/png;base64,'+bytes; await im.decode();
    const c=document.createElement('canvas'); c.width=im.width;c.height=im.height;
    const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);
    return probes.map(([x,y])=>{
      const px=g.getImageData(x-4,y-4,9,9).data;
      let n=0;
      for(let i=0;i<px.length;i+=4)if(px[i]<40&&px[i+1]>75&&px[i+1]<145&&px[i+2]>185)n++;
      return n;
    });
  },{probes,bytes:png.toString('base64')});
  assert.ok(counts[0]>15 && counts[1]<3,'picked edge must be blue, neighbour neutral '+counts);
}

export async function checkEdgeTools(browser,phone){
  const page=await browser.newPage({viewport:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  const errors=[];
  page.setDefaultTimeout(16000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS false/.test(m.text()))errors.push(m.text());});
  const hit=l=>phone?l.tap():l.click();
  const scene=page.locator('.cad-viewport');
  const pick=async p=>clickWorld(page,p,phone);
  const ready=n=>page.locator('.cad-app[data-feature-count="'+n+'"][data-runtime-status=ready] [data-bounds*=","] canvas').waitFor({timeout:60000});
  const out=name=>'artifacts/launcher-browser/'+(phone?'phone':'desktop')+'-'+name+'.png';
  try{
    await page.goto(home,{waitUntil:'networkidle',timeout:60000});
    const id=await createFusionPart(page,'Пластина с радиусом');
    await makeXYRectangleSketch(page,60,40);
    await runExtrudeCase(page,id,{direction:'forward',reverse:false,symmetric:false,
      bounds:{minX:-30,minY:-20,minZ:0,maxX:30,maxY:20,maxZ:10},boundsText:'-30,-20,0,30,20,10',label:'edge'});
    if(phone)await page.setViewportSize({width:390,height:844});
    await ready(1);
    const a=[0,-20,10],b=[30,0,10];
    await pick(a);
    await page.locator('[data-selected-surface=edge]').waitFor();
    await hit(page.locator('[data-surface-action="part.fillet"]'));
    const panel=page.locator('.live-parameters[data-command="part.fillet"]');
    await panel.getByLabel('Радиус').fill('2');
    await stroke(page,[a,b],out('fusion-radius'));
    const initial=await scene.getAttribute('data-picked-index');
    await pick(b);
    assert.notEqual(await scene.getAttribute('data-picked-index'),initial);
    await stroke(page,[b,a],out('fusion-change-edge'));
    await hit(panel.locator('.live-commit'));
    await ready(2);
    await page.locator('.part-editor-select').selectOption('kompas');
    await ready(2);
    await hit(page.locator('.k-qa [data-qa="iso"]'));
    await pick(a);
    await hit(page.locator('.k-command-ribbon [data-command-id="part.fillet"]').first());
    const frame=page.locator('[data-command-title="Скругление"]:visible');
    await frame.getByLabel('Радиус, мм').fill('1,5');
    await stroke(page,[a,[0,20,10]],out('kompas-radius'));
    await hit(frame.locator('[data-param-commit]'));
    await ready(3);
    await page.locator('.part-editor-select').selectOption('fusion');
    await ready(3);
    const saved=(await saveFusionDocument(page,id)).document;
    assert.deepEqual(saved.features.slice(-2).map(f=>f.parameters.radius),[2,1.5]);
    await page.screenshot({path:out('edge-result')});
    assert.deepEqual(errors,[]);
    console.log('Single-edge highlight and two radius edits PASS',phone);
  }catch(e){await page.screenshot({path:out('edge-failure')});throw e;}
  finally{await page.close();}
}
