import assert from 'node:assert/strict';
import { receiveDiagnostic } from './lab-diagnostic-receiver.mjs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {assemblyFlow,makePart} from './lab-assembly-flow.mjs';

// A real assembled CAD bundle and modelling worker, served entirely from
// browser routes. The simulated host has no credentials and performs no I/O.
const baseURL='https://assembly.invalid';
const dist=path.resolve(process.env.ASA_ASSEMBLY_DIST||'dist/asa');
const folder='test-results/assembly-ui';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{});
const ctx=await browser.newContext({baseURL,viewport:{width:1440,height:900},locale:'ru-RU'});
const assemblyId='assembly-1',partId='part-1',history=[],errors=[];
const project={id:assemblyId,moduleKey:'cad',status:'active',scope:'personal',title:'Парные опоры'};
const draft={projectId:assemblyId,revision:1,document:{
  kind:'assembly',schemaVersion:4,units:'mm',title:'Сборка',engineVersion:'0.1.0-m1',metadata:{cadEditor:'kompas'},
  documentId:'doc_assembly',linkedDocuments:[],occurrences:[],mates:[],variables:{},stableReferences:[],
}};
const source={projectId:partId,moduleKey:'cad',revision:1,document:makePart()};
let denied=null;
await ctx.route('**/*',async r=>{
  const {origin,pathname:url}=new URL(r.request().url());
  if(origin!==baseURL)return r.abort();
  const reply=json=>r.fulfill({json});
  const forbidden=()=>r.fulfill({status:403,json:{error:'denied'}});
  if(url==='/api/diagnostics/client')return receiveDiagnostic(r);
  if(url==='/api/class-join/me')return reply({authenticated:true,student:{seatId:'seat-1',displayName:'Ученик'}});
  if(url==='/api/projects')return reply({items:[
    {...project,preview:{descriptor:{cadKind:'part'}}},
    {...project,id:'restored-drawing',title:'Контур'},
    {...project,id:'restored-assembly',title:'Узел',preview:{descriptor:{}}},
    {...project,id:partId,title:'Опора',preview:{descriptor:{cadKind:'part'}}},
  ]});
  if(url==='/api/projects/'+partId+'/preview')return denied==='preview'?forbidden():reply(source);
  const root='/api/projects/'+assemblyId;
  if(url===root)return reply({project,draft,versions:history});
  if(url===root+'/preview')return reply({...draft,moduleKey:'cad'});
  if(url===root+'/draft'){
    const input=r.request().postDataJSON();
    assert.equal(input.baseRevision,draft.revision);
    draft.document=input.document;draft.revision++;
    return reply({draft});
  }
  if(url===root+'/checkpoints'){
    if(denied==='checkpoint')return forbidden();
    const version={projectId:assemblyId,id:'v_'+history.length,versionNo:history.length+1,
      label:r.request().postDataJSON().label,document:structuredClone(draft.document)};
    history.push(version);return reply({version});
  }
  if(url===root+'/snapshot')return reply({});
  if(url.startsWith('/assets/avatars/')||url.endsWith('favicon.ico'))return r.fulfill({status:204});
  // The Docker image sets <base href="/cad/">. The local build serves assets from /.
  const filename=url.startsWith('/cad/projects/')?'index.html':url.replace(/^\/(?:cad\/)?/,'');
  if(!/^[\w./-]+$/.test(filename)||filename.includes('..'))return r.abort();
  return r.fulfill({path:path.join(dist,filename),headers:{
    'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
  }}).catch(()=>r.abort());
});
const p=await ctx.newPage();
p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
p.setDefaultTimeout(16000);
const shot=name=>p.screenshot({path:path.join(folder,name+'.png')});
try{
  const results=await assemblyFlow(p,{
    assemblyId,partId,shot,read:()=>structuredClone(draft.document),deny:value=>{denied=value;},
    editSource:revision=>{
      source.revision=revision;
      source.document.features[0].parameters.objects[0].shape.height=revision===2?20:35;
    },
    versions:()=>history,
  });
  assert.deepEqual(history[0].document,results.old);
  const picker=p.getByLabel('Деталь',{exact:true});
  await picker.waitFor();
  assert.deepEqual(await picker.locator('option').evaluateAll(options=>options.map(o=>o.value)),[partId]);
  assert.equal(await picker.inputValue(),partId);
  assert.equal(history.length,2);assert.deepEqual(errors,[]);
} catch(e){
  console.log('Visible state', (await p.locator('body').innerText()).slice(-800));
  await shot('failed');throw e;
}finally{await browser.close();}
