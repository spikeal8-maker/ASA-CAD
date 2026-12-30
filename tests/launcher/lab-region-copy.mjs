import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src/contracts/document.ts';
import {buildPrismProfiles} from '../../src/application/SketchProfile.ts';

/** Only the local, intercepted ASA Lab endpoint may receive the POST. */
export async function checkLabCopy({ctx,page,panel,db,mem,ready,click,shot,reopened}){
  await panel.getByText(/Изменения чертежа не обновят эту копию/).waitFor();
  assert.equal(await panel.getByLabel('Связать с чертежом').count(),0);
  const source=structuredClone(mem.draft.document.sheets);
  const target='74790cbe-7672-4252-9ee3-cae70c015125';
  let calls=0;
  await ctx.route('https://cad-views.invalid/api/projects',async route=>{
    const req=route.request();
    if(req.method()!=='POST')return route.fallback();
    calls++;
    const b=req.postDataJSON();
    assert.equal(b.cadKind,'part');
    assert.equal(b.scope,'personal');
    assert.ok(req.headers()['idempotency-key']);
    const document=parseCadDocument(b.cadDocument);
    assert.deepEqual(document.features,reopened.features);
    assert.deepEqual(document.sketches,reopened.sketches);
    assert.deepEqual(document.linkedDocuments,[]);
    const row=db[target]=structuredClone(mem);
    Object.assign(row.project,{id:target,title:b.title,scope:'personal',moduleKey:'cad'});
    Object.assign(row.draft,{projectId:target,revision:1,document});
    await route.fulfill({json:{project:row.project,created:true}});
  });
  await click('Создать независимую копию в ASA Lab');
  await page.waitForURL(u=>u.pathname.endsWith(target),{timeout:30000});
  await ready('kompas',1);
  assert.equal(calls,1);
  assert.deepEqual(mem.draft.document.sheets,source);
  await page.reload();await ready('kompas',1);
  assert.deepEqual(buildPrismProfiles(db[target].draft.document.sketches[0]).map(p=>p.holes.length),[1,1,1]);
  await shot('regions-copy');
  console.log('PASS separate ASA Lab part POST + reload, 3 regions, unchanged source drawing');
}
