import assert from 'node:assert/strict';

/** In perspective neither parallel nor perpendicular screen lines are valid
 * references. Each witness line must continue its own adjacent model edge. */
export async function checkGuides(page){
  const {corners,lines}=await page.locator('.a3-frame').evaluate(root=>({
    corners:[...root.querySelector('polyline').points].slice(0,4).map(p=>[p.x,p.y]),
    lines:[...root.querySelectorAll('.a3-spans g')].slice(0,2).map(g=>
      g.style.display==='none'?null:g.querySelector('path').getAttribute('d'))
  }));
  let maxError=0;
  for(const [axis,line] of lines.entries()){
    assert.ok(line);
    const n=line.match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi).map(Number);
    assert.equal(n.length,12);
    for(const j of [0,1]){
      const [x,y]=n.slice(4*j);
      const corner=corners.findIndex(([u,v])=>Math.hypot(x-u,y-v)<.01);
      assert.notEqual(corner,-1,'Detached dimension origin');
      const [u,v]=corners[axis===0?3-corner:corner^1];
      const dx=x-u,dy=y-v;
      // Both the overrun and the arrowhead must be on the outward ray.
      for(const i of [4*j+2,8+2*j]){
        const a=n[i]-x,b=n[i+1]-y;
        assert.ok(a*dx+b*dy>0,'Inward extension');
        maxError=Math.max(maxError,Math.abs(a*dy-b*dx)/Math.hypot(dx,dy));
      }
    }
  }
  assert.ok(maxError<.05,'Dimension misses the model edge by '+maxError+' px');
  return maxError;
}
