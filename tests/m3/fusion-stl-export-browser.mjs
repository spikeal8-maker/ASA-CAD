import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {launchFusionBrowser,createFusionPart,assertNoPageErrors,saveFusionDocument,savedFusionProject} from './FusionBrowserHarness.mjs';

const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const out=process.env.ASA_FUSION_STL_DIR;
const browser=await launchFusionBrowser();

// Parse the downloaded file independently of the exporter. Check triangle
// winding, unit normals, paired edges, signed volume and physical extents.
function inspect(data,expected){
  const count=data.readUInt32LE(80);
  assert.ok(count>0);
  assert.equal(data.length,84+50*count);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const edges=new Map();
  let volume=0;
  const vector=i=>[data.readFloatLE(i),data.readFloatLE(i+4),data.readFloatLE(i+8)];
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
  const sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const key=v=>v.map(n=>Math.round(n*100000)).join(',');
  for(let i=84;i<data.length;i+=50){
    const n=vector(i),a=vector(i+12),b=vector(i+24),c=vector(i+36);
    assert.equal(data.readUInt16LE(i+48),0);
    assert.ok(Math.abs(dot(n,n)-1)<1e-5);
    const dir=cross(sub(b,a),sub(c,a));
    assert.ok(dot(n,dir)>Math.hypot(...dir)*.99999);
    volume+=dot(a,cross(b,c))/6;
    for(const [p,q] of [[a,b],[b,c],[c,a]]){
      p.forEach((v,k)=>{assert.ok(Number.isFinite(v));min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);});
      const x=key(p),y=key(q);
      if(x===y)continue;
      const edge=x<y?x+'|'+y:y+'|'+x;
      edges.set(edge,(edges.get(edge)??0)+(x<y?1:-1));
    }
  }
  assert.equal([...edges.values()].filter(v=>v!==0).length,0,'unpaired edges');
  assert.ok(Math.abs(volume-expected.volume)<expected.volume*.02,'unexpected volume '+volume);
  for(const [i,n] of [...min,...max].entries())assert.ok(Math.abs(n-expected.bounds[i])<.15,'extent '+i+': '+n);
  return count;
}

async function verify(phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const click=loc=>phone?loc.tap():loc.click();
  const L=selector=>page.locator(selector);
  const dialog=L('.live-mesh-export');
  const workspace=L(phone?'.live-workspace-compact':'.live-workspace');
  const item=L('.live-ribbon-menu [data-native-menu-command="ThreeDprintCmdDef"]');
  const download=async name=>{
    await dialog.getByLabel('Имя файла',{exact:true}).fill(name+'.STL');
    const [result]=await Promise.all([page.waitForEvent('download'),click(dialog.getByRole('button',{name:'Скачать STL'}))]);
    assert.equal(result.suggestedFilename(),name+'.stl');
    await dialog.waitFor({state:'detached'});
    const bytes=await readFile(await result.path());
    if(out&&!phone)await writeFile(out+'/'+result.suggestedFilename(),bytes);
    return bytes;
  };
  await page.goto(base,{waitUntil:'networkidle'});
  const id=await createFusionPart(page,'Экспорт сетки');
  await click(workspace);
  assert.ok(await item.isDisabled(),'no empty STL');
  await click(workspace);
  for(const [key,x] of [['Cylinder',0],['Sphere',45]]){
    await click(L('[data-native-group="SolidCreatePanel"]'));
    await click(L('[data-native-menu-command="Primitive'+key+'"]'));
    const panel=L('.live-box-parameters');
    await panel.getByLabel('Центр X').fill(String(x));
    await click(panel.locator('.live-commit'));
    await panel.waitFor({state:'detached'});
    await L('.cad-app[data-recompute-status="clean"]').waitFor();
  }
  const snapshot=(await saveFusionDocument(page,id)).document;
  await click(workspace);await click(item);
  await dialog.waitFor();
  if(out)await page.screenshot({path:out+'/stl-'+(phone?'phone':'desktop')+'.png'});
  assert.match(await dialog.innerText(),/72 × 30 × 30 мм/);
  const box=await dialog.boundingBox();
  const {width,height}=page.viewportSize();
  assert.ok(box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height);
  if(phone)assert.ok((await dialog.getByRole('button',{name:'Скачать STL'}).boundingBox()).height>=44);
  await click(dialog.getByRole('button',{name:'Отмена'}));
  await dialog.waitFor({state:'detached'});
  await L('.live-search').fill('stl');
  await click(L('.live-search-results [data-command-id="fusion.export.stl"]'));
  const select=dialog.getByRole('combobox');
  assert.equal(await select.locator('option').count(),3);
  await select.selectOption({index:1});
  assert.match(await dialog.innerText(),/24 × 24 × 24 мм/);
  const cylinder={volume:Math.PI*144*24,bounds:[-12,-12,0,12,12,24]};
  const one=inspect(await download('Цилиндр'),cylinder);
  await click(L('[data-native-tab="ParaMeshOuterTab"]'));
  await click(L('[data-native-command="ThreeDprintCmdDef"]'));
  const all=inspect(await download('Проект'),{
    volume:cylinder.volume+4*Math.PI*15**3/3,bounds:[-12,-15,0,60,15,30],
  });
  assert.ok(all>one);
  assert.deepEqual((await savedFusionProject(page,id)).document,snapshot);
  assert.equal(await L('.kd-tab.kd-title').getAttribute('data-document-dirty'),'false');
  await page.getByLabel('Редактор детали',{exact:true}).selectOption('vassalite');
  await L('.a3-editor[data-objects="2"]').waitFor();
  const button=name=>page.getByRole('button',{name,exact:true});
  await click(button('Список объектов'));
  await click(button('Выбрать · Сфера 1'));
  await click(button('Скрыть'));
  await L('.a3-editor[data-document-dirty="true"][data-recompute-status="clean"]').waitFor();
  await page.getByLabel('Редактор детали',{exact:true}).selectOption('fusion');
  await click(workspace);
  await click(item);
  assert.equal(await select.locator('option').count(),2,'hidden sphere absent');
  assert.equal(inspect(await download('Без сферы'),cylinder),one);
  assertNoPageErrors(errors,'STL export');
  console.log('✓',phone?'touch 390×844':'1440×900','STL facets',one,'/',all);
  await page.close();
}
try{await verify(false);await verify(true);}finally{await browser.close();}
