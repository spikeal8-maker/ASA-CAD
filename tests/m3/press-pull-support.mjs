import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {saveFusionDocument} from './FusionBrowserHarness.mjs';
import {home} from './fusion-solid-flow-support.mjs';

// Optional local regression on the original five-operation stepped support.
// ASA_FACE_FIXTURE points at support.asa-cad.json, opened as a copy.
export async function verifySupport(page,{phone,L,view,bounds,show,shot,press,input,click,commit,fields,quick,mode}){
  await page.goto(home,{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Открыть проект — Fusion',exact:true}).click();
  await L('.cad-import input[type=file]').setInputFiles(process.env.ASA_FACE_FIXTURE);
  await L('.cad-import button').click();
  await view.locator('canvas').waitFor({timeout:45000});
  const id=new URL(page.url()).pathname.split('/').at(-1);
  const base=[-40,-25,-20,40,25,20];
  await bounds(base);
  const expected=[...base];
  await show('iso');await shot('support-before');
  await show('top');
  assert.equal(await press([-30,-12,20]),'+Z');
  await input.fill('4');await shot('support-preview');
  await click(commit);await fields.waitFor({state:'detached'});
  expected[5]+=4;await bounds(expected);
  await quick('undo');await bounds(base);
  await quick('redo');await bounds(expected);
  await show('iso');await shot('support-added');
  const saved=(await saveFusionDocument(page,id)).document;
  assert.equal(saved.features.at(-1).type,'face-prism');
  assert.equal(saved.features.at(-1).parameters.offset,4);
  assert.equal(saved.features.at(-1).inputReferences.length,1);
  assert.equal(saved.features.length,6);
  await page.reload();await bounds(expected);
  await mode('vassalite');await bounds(expected);
  await mode('kompas');await bounds(expected);
  assert.equal(await press([-30,-12,24],true),'+Z');
  await input.fill('-2');await shot('support-cut');
  await click(commit);await fields.waitFor({state:'detached'});
  expected[5]-=2;await bounds(expected);
  await mode('fusion');await bounds(expected);
  const final=(await saveFusionDocument(page,id)).document;
  assert.equal(final.features.length,7);
  assert.equal(final.features.at(-1).parameters.offset,-2);
  assert.deepEqual(final.features.slice(0,6),saved.features);
  await page.reload();await bounds(expected);
  if(!phone&&process.env.ASA_FACE_DIR){
    await writeFile(process.env.ASA_FACE_DIR+'/support-shifted.asa-cad.json',JSON.stringify(final,null,2));
  }
  await show('iso');await shot('support-done');
  console.log('PASS stepped support',phone,expected);
}
