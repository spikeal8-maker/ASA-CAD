import {useEffect,useRef} from 'react';
import type {CadCommandResult} from '../contracts/commands';
import type {CadSketchId} from '../contracts/ids';
import type {CadReferenceCaptureRequest} from '../contracts/runtime';
import type {PartFeatureControllerOptions} from './usePartFeatureController';

type Capture=(request:CadReferenceCaptureRequest)=>Promise<CadCommandResult>;
const command='part.sketch.create';

/** Both editors consume the same face pick, whether the command or the
 * support was selected first. Base planes retain the editor's own chooser. */
export function useSketchSupport(o:PartFeatureControllerOptions,createFromFace:Capture){
  const {app,document,selectedPick,selectedPlane,activeCommand}=o;
  const busy=useRef(false);
  const manualFace=useRef(false);
  const hasSolid=document.kind==='part'&&!!document.bodies.length;
  const sketchPlane=selectedPlane??'XY';

  function chooseSupport(){
    o.setActiveCommand(command);
    o.setPanel('parameters');
    if(hasSolid&&o.renderModelAvailable){
      o.beginPartSelection('face');
      o.setActiveWorkspace('solid');
      o.setNotice('Выберите плоскую грань или плоскость');
    }else{
      o.beginPartSelection('none');
      o.setActiveWorkspace('sketch');
      if(!selectedPlane)o.selectBasePlane('XY');
      o.setNotice('Выберите плоскость и создайте эскиз');
    }
  }

  function beginCreateSketch(confirmFace=false){
    if(document.kind!=='part'||busy.current)return;
    manualFace.current=confirmFace;
    if(!confirmFace&&hasSolid&&selectedPick?.kind==='face'&&selectedPick.sourceFeatureId){
      // Never expose the plane chooser while capturing an existing pick.
      return commitCreateSketch();
    }
    chooseSupport();
  }

  async function commitCreateSketch(){
    if(busy.current||document.kind!=='part'||app.getDocument()!==document)return;
    const onFace=hasSolid&&!selectedPlane;
    busy.current=true;
    try{
      let result:CadCommandResult;
      if(onFace){
        if(selectedPick?.kind!=='face'||!selectedPick.sourceFeatureId)return o.setNotice('Выберите плоскую грань модели');
        const {sourceFeatureId,point}=selectedPick;
        const source=document.features.filter(f=>!f.suppressed).at(-1);
        if(source?.id!==sourceFeatureId)throw Error('Модель изменилась. Выберите грань заново');
        result=await createFromFace({kind:'face',sourceFeatureId,point,semanticRole:'sketch-support-face'});
      }else{
        result=await app.execute({id:'sketch.create',payload:{support:sketchPlane}});
      }
      const id=result.createdIds?.[0] as CadSketchId|undefined;
      if(!result.ok||!id)throw Error(result.error?.message??'Не удалось создать эскиз');
      if(app.getDocument()!==document)return;
      o.activateSketch(id);
      o.setActiveCommand(null);
      o.setPanel(onFace&&window.innerWidth<900?'closed':'tree');
      o.setActiveWorkspace('sketch');
      o.clearTransientSelection();
      o.setNotice('Создан эскиз на '+(onFace?'выбранной грани':'плоскости '+sketchPlane));
    }catch(error){
      if(onFace&&app.getDocument()===document){
        o.clearTransientSelection();
        chooseSupport();
      }
      o.setNotice(error instanceof Error?error.message:String(error));
    }finally{
      busy.current=false;
    }
  }

  useEffect(()=>{
    if(activeCommand===command&&!manualFace.current&&selectedPick?.kind==='face'){
      void commitCreateSketch();
    }
  },[activeCommand,selectedPick]);

  return {sketchPlane,beginCreateSketch,commitCreateSketch};
}
