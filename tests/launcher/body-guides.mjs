import assert from 'node:assert/strict';

// Compare the rendered part with the layout grid on and off. Only sample
// pixels surrounded by solid face colour, away from antialiased silhouettes.
export async function checkBodyGuides(page, hit) {
  const canvas=page.getByTestId('cad-viewport').locator('canvas');
  const menu=page.getByRole('button',{name:'Сетка и привязки',exact:true});
  async function toggle(show) {
    await hit(menu);
    await hit(page.getByLabel('Показать сетку',{exact:true}));
    await hit(menu);
    await page.locator('.live-workarea[data-grid-visible="'+(show?'on':'off')+'"]').waitFor();
    await page.mouse.move(1,1);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  }
  const capture=async()=> (await canvas.screenshot()).toString('base64');
  await page.locator('.live-toast').waitFor({state:'detached'});
  await toggle(false);
  const off=await capture();
  await toggle(true);
  const on=await capture();
  const result=await page.evaluate(async images=>{
    const c=document.createElement('canvas');
    const ctx=c.getContext('2d',{willReadFrequently:true});
    async function pixels(data) {
      const img=new Image();
      img.src='data:image/png;base64,'+data;
      await img.decode();
      c.width=img.width; c.height=img.height;
      ctx.drawImage(img,0,0);
      return ctx.getImageData(0,0,c.width,c.height).data;
    }
    const a=await pixels(images.off), b=await pixels(images.on);
    const w=c.width, h=c.height;
    const face=i=>a[i]>75&&a[i]<195&&a[i+2]-a[i]>10&&a[i+2]-a[i]<50&&a[i+1]>a[i];
    let changed=0,solid=0,grid=0,axis=0;
    for(let y=Math.ceil(h*.23);y<h*.77;y++)for(let x=Math.ceil(w*.18);x<w*.82;x++){
      const i=(y*w+x)*4, delta=Math.abs(a[i]-b[i]);
      if(a[i]>246&&delta>4)changed++;
      if(!face(i-20)||!face(i+20)||!face(i-w*20)||!face(i+w*20))continue;
      solid++;
      if(face(i)&&delta>3)grid++;
      if(a[i]-a[i+1]>25||a[i+2]-a[i+1]>35)axis++;
    }
    return {changed,solid,grid,axis};
  },{off,on});
  console.log('Layout grid / solid',result);
  assert.ok(result.changed>100 && result.solid>3000,'Both grid and solid must be in frame');
  assert.ok(result.grid<8 && result.axis<8,'Layout guides leaked across the solid');
}
