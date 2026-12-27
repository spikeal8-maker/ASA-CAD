import path from 'node:path'
import {readFile} from 'node:fs/promises'
import {receiveDiagnostic} from './lab-diagnostic-receiver.mjs'

// A private in-memory ASA Lab project contract. No requests are allowed through.
const origin='https://cad-views.invalid'
const dist=path.resolve(process.env.ASA_CAD_DIST??'dist/asa')
const template=JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url))).open.response
const red='#ca1f28',yellow='#f9cc18'
const box=(id,x,y,z,width,length,height,cut=false,kind='box',color=red)=>({id,name:id,color,z,shape:{kind,x,y,width,length,height,cut,wall:1,angle:0}})
const objs=[{id:'house',name:'Домик',color:red,mode:'union',children:[
 box('Wall',0,0,0,20,20,20),box('Cavity',0,0,-1,18,18,22,true),
 box('Door',3.6,-10,-1,7,5,16,true),box('Window',-5,-10,6,5,5,9,true)
]},box('Roof',0,0,20,20,20,21.5,false,'pyramid',yellow)]
export async function setup(browser,phone){
 const mem=structuredClone(template),part=mem.draft.document
 part.title=mem.project.title='Дом с выемкой'
 part.metadata={cadEditor:'vassalite'}
 part.features=[{id:'feature_1',name:'Объекты ASA 3D',type:'objects',inputReferences:[],suppressed:false,parameters:{objects:structuredClone(objs)}}]
 part.bodies=[{id:'body_1',name:'Объекты',visible:true}]
 const initial=structuredClone(mem.draft.document);const homeID=mem.project.id, sheetID='88f27cfe-78ef-44fb-beb8-44cbfd2e4155'
 const db={[homeID]:mem},errs=[], errorlog=[],requests=[]
 const api=async route=>{
  const q=route.request(),u=new URL(q.url()),p=u.pathname,m=q.method(),out=(json,status=200)=>route.fulfill({status,json})
  if(u.origin!==origin)return route.abort()
  if(p==='/api/diagnostics/client')return receiveDiagnostic(route,errorlog)
  if(!p.startsWith('/api/')){
    const name=p.startsWith('/cad/projects/')?'index.html':p.slice(5)
    const file=path.resolve(dist,name)
    if(!p.startsWith('/cad/')||!file.startsWith(dist+path.sep))return route.abort()
    const headers={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'}
    if(name==='index.html')return route.fulfill({headers,contentType:'text/html',body:
      (await readFile(file,'utf8')).replace('<base href="/">','<base href="/cad/">')})
    return route.fulfill({headers,path:file})
  }
  if(p==='/api/class-join/me')return out({authenticated:true,student:{seatId:'seat'}})
  const id=p.split('/')[3],row=db[id]
  if(m==='GET'&&p==='/api/projects')return out({items:[{...mem.project,preview:{descriptor:{cadKind:'part'}}}]})
  if(m==='GET'&&row&&p.endsWith('/preview'))return out({moduleKey:'cad',projectId:id,revision:row.draft.revision,document:row.draft.document})
  if(m==='GET'&&row)return out(row)
  if(m==='POST'&&p==='/api/projects'){
   const b=q.postDataJSON();requests.push(['new',b.cadKind,b.cadEditor])
   if(b.cadKind!=='drawing')return out({},400)
   const next=structuredClone(template);next.project.id=next.draft.projectId=sheetID
   next.project.title=b.title;next.draft.document={...b.cadDocument,documentId:'doc_drawing_copy'};next.draft.revision=1;db[sheetID]=next
   return out({project:next.project,created:true},201)
  }
  if(m==='PUT'&&row){
   const b=q.postDataJSON();requests.push([id===homeID?'model':'drawing',p.split('/').pop(),b.document?.kind||'image'])
   if(p.endsWith('/draft')){
    if(row.draft.revision!==b.baseRevision)return out({},409)
    row.draft.revision++;row.draft.document=b.document
    return out({draft:row.draft})
   }
   if(p.endsWith('/snapshot'))return out({})
  }
  errs.push([m,p]);return route.abort()
 }


 const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1400,height:875},hasTouch:phone,isMobile:phone})
 await ctx.route('**/*',api)
 const src=origin+'/cad/projects/'+homeID+'?returnTo=%2Fprojects'
 const page=await ctx.newPage()
 page.setDefaultTimeout(20000)
 page.on('pageerror',e=>errs.push(e.message))
 return {ctx,page,src,mem,initial,homeID,sheetID,db,errs,errorlog,requests}
}
