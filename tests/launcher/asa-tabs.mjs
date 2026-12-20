import assert from 'node:assert/strict';

export async function checkAsaTabs({ page, phone, mode, hit, part, snap, ready, expected, equalPose }) {
  const active = page.locator('.a3-documents');
  await mode('vassalite');
  await active.waitFor();
  assert.equal(await active.getByRole('tab',{includeHidden:true}).count(),3);
  await snap('asa-tabs');
  const canvas=page.getByTestId('cad-viewport').locator('canvas');
  const pixels=await page.evaluate(async data=>{
    const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
    const p=ctx.getImageData(0,0,c.width,c.height).data;
    let cells=0,solid=0;
    // The support spans Z=-20…20. Its right half ends exactly at Z=0.
    // Sample the solid area on that side, away from holes and the inspector.
    for(let y=Math.floor(c.height*.46);y<c.height*.54;y++)for(let x=Math.floor(c.width*.53);x<c.width*.59;x++){
      const i=4*(y*c.width+x);cells++;if(p[i]>1.5*p[i+1]&&p[i]>1.5*p[i+2])solid++;
    }
    return solid/cells;
  },(await canvas.screenshot()).toString('base64'));
  console.log('ASA 3D coverage at Z=0',pixels);
  assert.ok(pixels>.55,'XY workplane covered the right side of the solid');
  if(phone){
    const picker=active.getByRole('combobox',{name:'Перейти к документу'});
    const target=await picker.locator('option').filter({hasText:'Рабочий лист'}).getAttribute('value');
    await picker.selectOption(target);
  }else await hit(active.getByRole('tab',{name:'Рабочий лист'}));
  await page.locator('.kd-canvas').waitFor();
  assert.equal(await page.locator('.part-editor-select').inputValue(),'fusion');
  await hit(part);
  await active.waitFor();
  assert.equal(await page.locator('.part-editor-select').inputValue(),'vassalite');
  await mode('kompas');
  await ready();
  await equalPose(expected);
}
