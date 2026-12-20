import assert from 'node:assert/strict';

export function makePart(){
  return {
    schemaVersion:4,engineVersion:'0.1.0-m1',documentId:'doc_support',title:'Опора',kind:'part',
    units:'mm',metadata:{cadEditor:'kompas'},linkedDocuments:[],variables:{},origin:{planes:['XY','XZ','YZ']},
    bodies:[{id:'body_1',name:'Опора',visible:true}],stableReferences:[],constraints:[],sketches:[],dimensions:[],features:[{
      id:'feature_1',name:'Опора',type:'objects',inputReferences:[],suppressed:false,
      parameters:{objects:[{id:'object_1',name:'Корпус',color:'#237ec1',z:0,
        shape:{kind:'box',cut:false,x:0,y:0,width:30,length:18,height:8,wall:1,angle:0}}]},
    }],
  };
}

export async function assemblyFlow(p,{assemblyId,partId,read,editSource,shot,versions,deny}){
  const button=(where,name)=>where.getByRole('button',{name,exact:true});
  const row=i=>p.locator('.kd-part-list tbody tr').nth(i);
  const ready=()=>p.locator('.kd-assembly-view[data-state="ready"]').waitFor({timeout:50000});
  const dialog=p.getByRole('dialog',{name:'Обновление компонента'});
  const save=async expected=>{
    await p.keyboard.press('Control+s');
    await p.locator('.kd-title[data-document-dirty=false]').waitFor({timeout:24000});
    const result=await read();
    assert.deepEqual(result.occurrences.map(o=>o.source.revision),expected);
    return result;
  };
  const fresh=async expected=>{
    await p.reload();await ready();
    assert.deepEqual(await read(),expected);
  };
  await p.goto('/cad/projects/'+assemblyId);
  await p.getByLabel('Деталь',{exact:true}).selectOption(partId);
  await button(p,'Добавить компонент').click();
  await row(0).waitFor();
  await button(row(0),'Изменить').click();
  await row(0).getByLabel('Угол, °').fill('45');
  await button(row(0),'Повернуть').click();
  await row(0).getByLabel('X',{exact:true}).fill('55');
  await button(row(0),'Дублировать').click();
  await button(row(1),'Скрыть').click();
  const old=await save([1,1]);
  const [first,second]=old.occurrences;
  assert.deepEqual(second.transform.translation,[55,0,0]);
  assert.deepEqual(second.transform.rotationQuaternion,first.transform.rotationQuaternion);
  assert.ok(Math.abs(first.transform.rotationQuaternion[2]-Math.sin(Math.PI/8))<1e-9);
  assert.equal(second.visible,false);
  await fresh(old);
  await shot('01-pinned');
  await editSource(2);
  await fresh(old);
  if(deny){
    deny('preview');
    await button(row(0),'Проверить редакцию').click();
    await dialog.getByRole('alert').waitFor();
    await button(dialog,'Закрыть').click();
    deny(null);assert.deepEqual(await read(),old);
  }
  await button(row(0),'Проверить редакцию').click();
  await button(dialog,'Применить редакцию 2').waitFor();
  await dialog.locator('input[type=checkbox]').check();
  await shot('02-update');
  if(deny){
    deny('checkpoint');
    await button(dialog,'Применить редакцию 2').click({timeout:50000});
    await dialog.getByRole('alert').waitFor();
    assert.deepEqual(await read(),old);
    await shot('03-declined');
    deny(null);
    await button(dialog,'Проверить снова').click();
    await button(dialog,'Применить редакцию 2').waitFor();
    await dialog.locator('input[type=checkbox]').check();
  }
  assert.equal(await dialog.locator('input[type=checkbox]').isChecked(),true);
  await button(dialog,'Применить редакцию 2').click({timeout:50000});
  await dialog.waitFor({state:'hidden'});
  const newer=await save([2,2]);await ready();
  assert.deepEqual(newer.occurrences.map(o=>o.transform),old.occurrences.map(o=>o.transform));
  assert.equal(newer.occurrences[1].visible,false);
  assert.equal(newer.occurrences[0].part.features[0].parameters.objects[0].shape.height,20);
  await fresh(newer);
  await button(row(1),'Показать').click();
  const both=await save([2,2]);await ready();
  assert.equal(both.occurrences[1].visible,true);
  await shot('04-updated');
  await editSource(3);
  await button(row(0),'Проверить редакцию').click();
  await button(dialog,'Применить редакцию 3').click({timeout:50000});
  await dialog.waitFor({state:'hidden'});
  const mixed=await save([3,2]);
  await fresh(mixed);
  assert.equal(mixed.occurrences[0].part.features[0].parameters.objects[0].shape.height,35);
  assert.equal(mixed.occurrences[1].part.features[0].parameters.objects[0].shape.height,20);
  await shot('05-mixed');
  await p.setViewportSize({width:390,height:844});
  await button(row(0),'Изменить').click();
  await row(0).scrollIntoViewIfNeeded();
  assert.ok(await p.locator('.kd-assembly article').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await shot('06-mobile');
  const history=await versions();
  assert.ok(history.some(v=>v.label?.includes('с ред. 1 до 2')));
  assert.ok(history.some(v=>v.label?.includes('с ред. 2 до 3')));
  console.log('PASS assembly persisted both pins, transformations, visibility and checkpoints',history.map(v=>v.versionNo));
  return {old,newer,mixed};
}
