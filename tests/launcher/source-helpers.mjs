// Project a point on the edge through the displayed camera, including on
// orthographic views. The default point is on a 40 mm deep, 10 mm high plate.
export async function pickWorld(page,phone,x,y,z){
  const [u,v]=await page.locator('[data-testid=cad-viewport] canvas[data-camera-snapshot]').evaluate((c,point)=>{
    const s=JSON.parse(c.dataset.cameraSnapshot)
    const p=new DOMMatrix(s.projectionMatrix).multiply(new DOMMatrix(s.viewMatrix)).transformPoint(point)
    return [s.rect.left+(1+p.x/p.w)*s.rect.width/2,s.rect.top+(1-p.y/p.w)*s.rect.height/2]
  },{x,y,z})
  if(phone)await page.touchscreen.tap(u,v)
  else await page.mouse.click(u,v)
}

export async function pickEdge(page,phone,x=0,y=-20,z=10){
  await pickWorld(page,phone,x,y,z)
  await page.locator('[data-selected-surface=edge]').waitFor()
}

export function partActions(page,phone){
  const hit=loc=>phone?loc.tap():loc.click()
  const button=name=>page.getByRole('button',{name,exact:true})
  const click=name=>hit(button(name))
  const ready=(mode,n)=>page.locator('.asa-editor-root[data-mode="'+mode+'"] .cad-app[data-recompute-status=clean][data-feature-count="'+n+'"] [data-bounds*=","] canvas').waitFor({timeout:45000})
  async function mode(m,n=2){
    await page.locator('.part-editor-select').selectOption(m)
    await ready(m,n)
  }
  return {hit,button,click,ready,mode}
}
