import {selectFinished} from './PartSketchSelection';
import {useState,type Dispatch,type SetStateAction} from 'react';
import type {CadApplication} from '../contracts/application';
import type {CadSketch} from '../contracts/document';
import type {CadSketchEntityId,CadSketchId} from '../contracts/ids';
import type {CadWorkspacePanel, SetWorkspace} from './PartSketchWorkspaceTypes';
import {findSketch,partDocument} from './PartSketchWorkspaceModel';
import {useSketchLineTool} from './EditorLine';
import {useSketchCircleTool} from './useSketchCircleTool';
import {useSketchArcTool} from './useSketchArcTool';
import {useSketchRectangleTool} from './useSketchRectangleTool';
import {commitParametricRectangle} from './SketchParametricRectangleOwner';

export interface SketchEditingControllerOptions {
  app: CadApplication; activeSketchId: CadSketchId | null; sketch: Readonly<CadSketch> | null;
  activeCommand: string | null; setActiveCommand: Dispatch<SetStateAction<string | null>>;
  setActiveWorkspace: SetWorkspace; setPanel(panel: CadWorkspacePanel): void;
  setNotice(message: string): void; clearTransientSelection(): void; finishSession(): void;
}

export function useSketchEditingController(options: SketchEditingControllerOptions) {
  const {
    app,activeSketchId,sketch,activeCommand,setActiveCommand,
    setActiveWorkspace,setPanel,setNotice,clearTransientSelection,finishSession,
  } = options;
  const [rectangleWidth,setRectangleWidth]=useState(60);
  const [rectangleHeight,setRectangleHeight]=useState(40);
  const [circleDiameter,setCircleDiameter]=useState(12);

  const onToolCommitted = () => {
    setActiveCommand(null);
    setPanel('tree');
    setActiveWorkspace('sketch');
    clearTransientSelection();
  };

  const bind = (id:string) => ({ app, sketchId: activeSketchId, active: activeCommand === id });
  const lineTool = useSketchLineTool({
    ...bind('sketch.line'), setNotice, onCommitted: onToolCommitted,
  });
  const rectangleTool = useSketchRectangleTool({
    ...bind('sketch.rectangle'), setNotice,
    onCommitted: (width, height) => {
      setRectangleWidth(width);
      setRectangleHeight(height);
      onToolCommitted();
    },
  });
  const circleTool = useSketchCircleTool({
    ...bind('sketch.circle'),
    defaultDiameter: circleDiameter, setNotice,
    onCommitted: (diameter) => {
      setCircleDiameter(diameter);
      onToolCommitted();
    },
    onParametric: (diameter) => commitCircle(diameter),
  });
  const arcTool = useSketchArcTool({
    ...bind('sketch.arc'),
    setNotice,
  });

  const current=()=>findSketch(partDocument(app.getDocument()),activeSketchId);

  function beginLine() {
    if (!sketch) return;
    lineTool.reset();
    setActiveCommand('sketch.line');
    setPanel('closed');
    clearTransientSelection();
    setNotice('Укажите начальную точку отрезка');
  }

  function beginRectangle() {
    if (!sketch) return;
    rectangleTool.reset();
    setActiveCommand('sketch.rectangle');
    setPanel('closed');
    clearTransientSelection();
    setNotice('Укажите первый угол прямоугольника');
  }

  async function commitRectangle() {
    const target = current();
    if (!target) { setNotice('Сначала создайте эскиз'); return; }
    if (!(rectangleWidth > 0) || !(rectangleHeight > 0)) {
      setNotice('Размеры прямоугольника должны быть больше нуля');
      return;
    }
    const rectangle = await commitParametricRectangle(app,target.id,rectangleWidth,rectangleHeight);
    if (!rectangle.ok) {
      setNotice(rectangle.error ?? 'Не удалось создать прямоугольник');
      return;
    }
    setActiveCommand(null);
    setPanel('tree');
    setNotice(`Прямоугольник ${rectangleWidth}×${rectangleHeight} мм создан`);
  }

  function beginCircle() {
    if (!sketch) return;
    circleTool.reset();
    setActiveCommand('sketch.circle');
    setPanel('parameters');
    clearTransientSelection();
    setNotice('Укажите центр окружности');
  }

  function beginArc() {
    if (!sketch) return;
    arcTool.reset();
    setActiveCommand('sketch.arc');
    setPanel('parameters');
    clearTransientSelection();
    setNotice('Укажите центр дуги');
  }

  async function commitCircle(diameterOverride?: number) {
    const target = current();
    if (!target) { setNotice('Сначала создайте эскиз'); return false; }
    const value = diameterOverride ?? circleDiameter;
    if (!(value > 0)) { setNotice('Диаметр должен быть больше нуля'); return false; }
    const circle = await app.execute({
      id: 'sketch.circle',
      payload: { sketchId: target.id, center: [0, 0], diameter: value },
    });
    if (!circle.ok || !circle.createdIds?.[0]) {
      setNotice(circle.error?.message ?? 'Не удалось создать окружность');
      return false;
    }
    const diameter = await app.execute({
      id: 'dimension.diameter',
      payload: {
        sketchId: target.id,
        entityId: circle.createdIds[0] as CadSketchEntityId,
        value,
        name: 'diameter',
      },
    });
    if (!diameter.ok) {
      setNotice(diameter.error?.message ?? 'Не удалось создать диаметральный размер');
      return false;
    }
    setCircleDiameter(value);
    setActiveCommand(null);
    setPanel('tree');
    setNotice(`Окружность Ø${value} мм создана`);
    return true;
  }

  async function finishSketch() {
    const target = current();
    if (!target) return;
    const result = await app.execute({ id: 'sketch.finish', payload: { sketchId: target.id } });
    if (!result.ok) { setNotice(result.error?.message ?? 'Не удалось завершить эскиз'); return; }
    setActiveCommand(null);
    setPanel('tree');
    setActiveWorkspace('solid');
    clearTransientSelection();
    finishSession();
    selectFinished(app.getDocument(),target.id);
    setNotice('Эскиз завершен');
  }

  function resetActiveTool(command: string | null) {
    const tools = { 'sketch.line': lineTool, 'sketch.rectangle': rectangleTool, 'sketch.circle': circleTool, 'sketch.arc': arcTool };
    tools[command as keyof typeof tools]?.reset();
  }

  return {
    rectangleWidth,setRectangleWidth,rectangleHeight,setRectangleHeight,
    circleDiameter,setCircleDiameter,beginLine,
    lineDraft:lineTool.draft,lineCommitting: lineTool.committing,lineInput:lineTool.input,
    handleSketchLinePointMove: lineTool.move, handleSketchLinePoint: lineTool.point,
    beginRectangle,commitRectangle,
    rectangleDraft: rectangleTool.draft, rectangleCommitting: rectangleTool.committing,
    handleSketchRectanglePointMove: rectangleTool.move, handleSketchRectanglePoint: rectangleTool.point,
    beginCircle, commitCircle,
    circleInput: circleTool.input,
    circleDraft: circleTool.draft, circleCommitting: circleTool.committing,
    handleSketchCirclePointMove: circleTool.move, handleSketchCirclePoint: circleTool.point,
    beginArc, arcInput: arcTool.input, arcDraft: arcTool.draft, arcCommitting: arcTool.committing,
    handleSketchArcPointMove: arcTool.move, handleSketchArcPoint: arcTool.point,
    finishSketch, resetActiveTool,
    commitLinePreview: lineTool.commitPreview,
    commitRectanglePreview: rectangleTool.commitPreview,
    commitCirclePreview: circleTool.commitPreview,
    commitArcPreview: arcTool.commitPreview,
    hasRectangleDraft: Boolean(rectangleTool.draft.first),
    hasCircleDraft: Boolean(circleTool.draft.center),
  };
}
