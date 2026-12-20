import assert from 'node:assert/strict';

// A correct saved support alone is insufficient: an isometric WebGL body
// used to sit behind a flat sketch, making the bore appear on the top face.
export async function verifySideProjection(page,z,file){
  const canvas=page.getByTestId('cad-viewport').locator('canvas');
  const dot=page.locator('[data-sketch-layer="points"] .cad-sketch-point-center-dot');
  await dot.waitFor();
  const s=await canvas.evaluate(async (node,z)=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const {viewMatrix,projectionMatrix,rect}=JSON.parse(node.dataset.cameraSnapshot);
    const mul=(m,v)=>[0,1,2,3].map(i=>m[i]*v[0]+m[i+4]*v[1]+m[i+8]*v[2]+m[i+12]*v[3]);
    const grid=document.querySelector('[data-sketch-layer="grid"] > g').getScreenCTM();
    const project=(y,h,x=30)=>{
      const eye=mul(viewMatrix,[x,y,h,1]);
      const clip=mul(projectionMatrix,eye);
      const u=rect.left+(1+clip[0]/clip[3])*rect.width/2;
      const v=rect.top+(1-clip[1]/clip[3])*rect.height/2;
      const p=new DOMPoint(y,-h).matrixTransform(grid);
      return {u,v,depth:-eye[2],error:Math.hypot(u-p.x,v-p.y)};
    };
    return {
      corners:[project(-20,0),project(20,0),project(20,10),project(-20,10)],
      front:project(0,5),back:project(0,5,-30),bore:project(0,z),
      inside:[project(-8,3),project(8,7)],outside:[project(-8,-3),project(8,13)],
    };
  },z);
  const png=await page.screenshot({path:file});
  const details=JSON.stringify(s);
  assert.ok(s.corners.every(p=>Math.abs(p.depth-s.front.depth)<.001),'Side face is not square to the camera '+details);
  assert.ok(Math.abs(s.back.depth-s.front.depth-60)<.001,'The near face must be +X '+details);
  assert.ok([...s.corners,s.front,s.bore].every(p=>p.error<1),'Model/grid mismatch '+details);
  const b=await dot.boundingBox();
  assert.ok(b&&Math.hypot(b.x+b.width/2-s.bore.u,b.y+b.height/2-s.bore.v)<1,'Circle not at the projected bore '+details);

  // Verify actual pixels inside and outside both long edges of the 40x10
  // end face. Camera and SVG metadata alone cannot prove the mesh was drawn.
  const contrast=await page.evaluate(async ({bytes,inside,outside})=>{
    const img=new Image();img.src='data:image/png;base64,'+bytes;await img.decode();
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
    const brightness=({u,v})=>{
      const data=ctx.getImageData(Math.round(u)-3,Math.round(v)-3,7,7).data;
      // Use a median so individual grid lines cannot act as a face.
      const levels=[];
      for(let i=0;i<data.length;i+=4)levels.push((data[i]+data[i+1]+data[i+2])/3);
      return levels.sort((a,b)=>a-b)[24];
    };
    return inside.map((p,i)=>brightness(outside[i])-brightness(p));
  },{bytes:png.toString('base64'),inside:s.inside,outside:s.outside});
  assert.ok(contrast.every(n=>n>20),'Missing visible end face '+contrast+' '+details);
}
