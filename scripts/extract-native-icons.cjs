// Извлечение настоящих иконок Fusion 360 по явной таблице маппинга
// Источники: Fusion\UI\{FusionUI,FusionSurfaceUI,FusionSheetMetalUI}\Resources\<category>\<folder>\{32x32,16x16}.png|svg
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = path.join(process.env.LOCALAPPDATA, 'Autodesk', 'webdeploy', 'production', '39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e');
const OUT = path.join(ROOT, 'src/web/fusion/native-icons');
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT, {recursive: true});

const R = 'Fusion\\UI';
// commandId -> [категория, папка]
const MAPPING = {
  // === Sketch: создание ===
  DrawPolyline: [R+'\\FusionUI\\Resources\\sketch', 'draw_polyline'],
  SketchMidpointLine: [R+'\\FusionUI\\Resources\\sketch', 'draw_midpointLine'],
  ShapeRectangleTwoPoint: [R+'\\FusionUI\\Resources\\sketch', 'shape_rectangle_twopoint'],
  ShapeRectangleThreePoint: [R+'\\FusionUI\\Resources\\sketch', 'shape_rectangle_threepoint'],
  ShapeRectangleCenter: [R+'\\FusionUI\\Resources\\sketch', 'shape_rectangle_center'],
  CircleCenterRadius: [R+'\\FusionUI\\Resources\\sketch', 'circle_center_radius'],
  CircleTwoPoint: [R+'\\FusionUI\\Resources\\sketch', 'circle_two_point'],
  CircleThreePoint: [R+'\\FusionUI\\Resources\\sketch', 'circle_three_point'],
  CircleTanTanRadius: [R+'\\FusionUI\\Resources\\sketch', 'circle_tan_tan_radius'],
  CircleThreeTangent: [R+'\\FusionUI\\Resources\\sketch', 'circle_three_tangent'],
  CircleElipse: [R+'\\FusionUI\\Resources\\sketch', 'circle_elipse'],
  ArcThreePoint: [R+'\\FusionUI\\Resources\\sketch', 'arc_three_point'],
  ArcCenterTwoPoint: [R+'\\FusionUI\\Resources\\sketch', 'arc_center_radius'],
  ArcTangent: [R+'\\FusionUI\\Resources\\sketch', 'arc_tangent'],
  ShapePolygonCircumscribed: [R+'\\FusionUI\\Resources\\sketch', 'shape_polygon_circum'],
  ShapePolygonInscribed: [R+'\\FusionUI\\Resources\\sketch', 'shape_polygon_inscribed'],
  ShapePolygonEdge: [R+'\\FusionUI\\Resources\\sketch', 'shape_polygon_edge'],
  ShapeSlotCenterToCenter: [R+'\\FusionUI\\Resources\\sketch', 'shape_slot_center_center'],
  ShapeSlotOverall: [R+'\\FusionUI\\Resources\\sketch', 'shape_slot_overall'],
  ShapeSlotCenterPoint: [R+'\\FusionUI\\Resources\\sketch', 'shape_slot_center_point'],
  ShapeArcSlotThreePoint: [R+'\\FusionUI\\Resources\\sketch', 'shape_arc_slot_three_point'],
  ShapeArcSlotCenterTwoPoint: [R+'\\FusionUI\\Resources\\sketch', 'shape_arc_slot_center_two_point'],
  DrawSpline: [R+'\\FusionUI\\Resources\\sketch', 'draw_spline'],
  DrawCVMSpline3D: [R+'\\FusionUI\\Resources\\sketch', 'draw_3D_spline'],
  DrawCVMSpline5D: [R+'\\FusionUI\\Resources\\sketch', 'draw_5D_spline'],
  ConicCurveCmd: [R+'\\FusionUI\\Resources\\sketch', 'conic'],
  DrawPoint: [R+'\\FusionUI\\Resources\\sketch', 'draw_point'],
  MTextCmd: [R+'\\FusionUI\\Resources\\sketch', 'text_mline'],
  FitCurvesToSectionCommand: [R+'\\FusionUI\\Resources\\sketch', 'fit_curves_to_section'],
  MirrorSketchCommand: [R+'\\FusionUI\\Resources\\sketch', 'pattern_mirror'],
  CircularSketchPatternCommand: [R+'\\FusionUI\\Resources\\sketch', 'pattern_circular'],
  RectangularSketchPatternCommand: [R+'\\FusionUI\\Resources\\sketch', 'pattern_rectangular'],
  ProjectNewCmd: [R+'\\FusionUI\\Resources\\sketch', 'project'],
  IntersectCmd: [R+'\\FusionUI\\Resources\\sketch', 'project'],
  Include3DGeometry: [R+'\\FusionUI\\Resources\\sketch', 'include3dgeometry'],
  ProjectToSurface: [R+'\\FusionUI\\Resources\\sketch', 'project_tosurface'],
  IntersectionCurve: [R+'\\FusionUI\\Resources\\sketch', 'intersection_curve'],
  SpunProfileCmd: [R+'\\FusionUI\\Resources\\sketch', 'spun_profile'],
  SketchDimension: [R+'\\FusionUI\\Resources\\sketch', 'dimension'],
  // === Sketch: изменение ===
  FilletSketchCmd: [R+'\\FusionUI\\Resources\\sketch', 'fillet'],
  ChamferSketchEqualDistance: [R+'\\FusionUI\\Resources\\sketch', 'chamfer_equal_dist'],
  ChamferSketchDistanceAngle: [R+'\\FusionUI\\Resources\\sketch', 'chamfer_dist_ang'],
  ChamferSketchDistanceDistance: [R+'\\FusionUI\\Resources\\sketch', 'chamfer_dist_dist'],
  BlendG1CurveSketchCmd: [R+'\\FusionUI\\Resources\\sketch', 'blend_curve'],
  Offset: [R+'\\FusionUI\\Resources\\sketch', 'offset'],
  TrimSketchCmd: [R+'\\FusionUI\\Resources\\sketch', 'edit_trim'],
  ExtendSketchCmd: [R+'\\FusionUI\\Resources\\sketch', 'edit_extend'],
  BreakSketchCmd: [R+'\\FusionUI\\Resources\\sketch', 'break'],
  SketchScaleCmd: [R+'\\FusionUI\\Resources\\sketch', 'scale'],
  FusionMoveCommand: [R+'\\FusionUI\\Resources\\modify', 'move'],
  // === Sketch: ограничения ===
  SketchAutoConstraintAndDimCmd: [R+'\\FusionUI\\Resources\\sketch', 'Automatic'],
  ConstraintHorizontalVertical: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_HorizontalVertical'],
  ConstraintHorizontal: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Horizontal'],
  ConstraintVertical: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Vertical'],
  ConstraintCoincident: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Coincident'],
  ConstraintTangent: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Tangent'],
  ConstraintEqual: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Equal'],
  ConstraintParallel: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Parallel'],
  ConstraintPerpendicular: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Perpendicular'],
  ConstraintFix: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Fix'],
  ConstraintMidPoint: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_MidPoint'],
  ConstraintConcentric: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Concentric'],
  ConstraintCollinear: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Collinear'],
  ConstraintSymmetry: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Symmetry'],
  ConstraintSmooth: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Smooth'],
  SketchPolygonConstraintCmd: [R+'\\FusionUI\\Resources\\sketch', 'Constraint_Polygon'],
  // === Завершение/выбор ===
  SketchStop: [R+'\\FusionUI\\Resources\\sketch', 'sketch_stop'],
  SketchAutoConstrainAndFinish: [R+'\\FusionUI\\Resources\\finish', 'finishAndAutoConstrain'],
  SelectCommand: [R+'\\FusionUI\\Resources\\select', 'select'],
  SelectByBoundaryCommand: [R+'\\FusionUI\\Resources\\select', 'selectbyboundary'],
  SelectBodyPriorityCommand: [R+'\\FusionUI\\Resources\\select', 'select'],
  // === Inspect ===
  MeasureCommand: [R+'\\FusionUI\\Resources\\tools', 'measure'],
  FusionSelectBodiesBySizeCommand: [R+'\\FusionUI\\Resources\\tools', 'select_bysize'],
  // === Вставка ===
  FusionAddCanvasCommand: [R+'\\FusionUI\\Resources\\sketch', 'canvas_create'],
  SketchImportSVG: [R+'\\FusionUI\\Resources\\sketch', 'Import_SVG'],
  // === Solid: создание ===
  SketchCreate: [R+'\\FusionUI\\Resources\\sketch', 'sketch_create'],
  Extrude: [R+'\\FusionUI\\Resources\\solid', 'extrude'],
  FusionFilletEdgesCommand: [R+'\\FusionUI\\Resources\\solid', 'fillet'],
  FusionHoleCommand: [R+'\\FusionUI\\Resources\\solid', 'hole'],
  Revolve: [R+'\\FusionUI\\Resources\\solid', 'revolve'],
  Sweep: [R+'\\FusionUI\\Resources\\solid', 'sweep'],
  SolidLoft: [R+'\\FusionUI\\Resources\\solid', 'loft'],
  FusionRibCommand: [R+'\\FusionUI\\Resources\\solid', 'rib'],
  FusionWebCommand: [R+'\\FusionUI\\Resources\\solid', 'web'],
  FusionThreadCommand: [R+'\\FusionUI\\Resources\\solid', 'thread'],
  PrimitiveBox: [R+'\\FusionUI\\Resources\\solid', 'primitive_box'],
  PrimitiveCylinder: [R+'\\FusionUI\\Resources\\solid', 'primitive_cylinder'],
  PrimitiveSphere: [R+'\\FusionUI\\Resources\\solid', 'primitive_sphere'],
  PrimitiveTorus: [R+'\\FusionUI\\Resources\\solid', 'primitive_torus'],
  PrimitiveCoil: [R+'\\FusionUI\\Resources\\solid', 'primitive_coil'],
  PrimitivePipe: [R+'\\FusionUI\\Resources\\solid', 'primitive_pipe'],
  ChamferCmd: [R+'\\FusionUI\\Resources\\solid', 'chamfer'],
  FusionChamferCommand: [R+'\\FusionUI\\Resources\\solid', 'chamfer'],
  // === Solid: изменение ===
  PatternRectangular: [R+'\\FusionUI\\Resources\\pattern', 'pattern_rectangular'],
  PatternCircular: [R+'\\FusionUI\\Resources\\pattern', 'pattern_circular'],
  PatternOnPath: [R+'\\FusionUI\\Resources\\pattern', 'pattern_path'],
  MirrorCommand: [R+'\\FusionUI\\Resources\\pattern', 'pattern_mirror'],
  ModifyScale: [R+'\\FusionUI\\Resources\\modify', 'scale'],
  CombineCmd: [R+'\\FusionUI\\Resources\\modify', 'combine'],
  SplitBodyCmd: [R+'\\FusionUI\\Resources\\modify', 'split'],
  DeleteCmd: [R+'\\FusionUI\\Resources\\modify', 'delete'],
  FusionPressPullCommand: [R+'\\FusionUI\\Resources\\modify', 'presspull'],
  PressPullCmd: [R+'\\FusionUI\\Resources\\modify', 'presspull'],
  // === Конструкции ===
  ConstructionPlaneAtAngleCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_angle'],
  ConstructionPlaneOffsetFromPlaneCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_offset'],
  ConstructionPlanePerpendicularToPlaneCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_perpendicular_plane'],
  ConstructionPlaneFromThreePointsCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_three_points'],
  ConstructionPlaneAlongPathCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_onpath'],
  ConstructionPlaneFromTwoEdgesCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_point_face'],
  ConstructionMidPlaneCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_midplane'],
  ConstructionTangentPlaneCommand: [R+'\\FusionUI\\Resources\\construction', 'plane_tangent'],
  ConstructionAxisThroughEdgeCommand: [R+'\\FusionUI\\Resources\\construction', 'axis_line'],
  ConstructionAxisThroughTwoPointsCommand: [R+'\\FusionUI\\Resources\\construction', 'axis_two_points'],
  ConstructionAxisThroughCylinderCommand: [R+'\\FusionUI\\Resources\\construction', 'axis_center'],
  ConstructionAxisFromTwoPlanesCommand: [R+'\\FusionUI\\Resources\\construction', 'axis_two_planes'],
  ConstructionAxisNormalToFaceCommand: [R+'\\FusionUI\\Resources\\construction', 'axis_at_point'],
  ConstructionPointFromPointCommand: [R+'\\FusionUI\\Resources\\construction', 'point_vertex'],
  ConstructionPointThroughTwoEdgesCommand: [R+'\\FusionUI\\Resources\\construction', 'point_two_edges'],
  ConstructionPointFromThreePlanesCommand: [R+'\\FusionUI\\Resources\\construction', 'point_three_planes'],
  ConstructionPointAlongPathCommand: [R+'\\FusionUI\\Resources\\construction', 'point_onpath'],
  ConstructionPointFromCircleOrSphereCommand: [R+'\\FusionUI\\Resources\\construction', 'point_center'],
  ConstructionPointAtEdgeAndPlaneCommand: [R+'\\FusionUI\\Resources\\construction', 'point_edge_plane'],
  // === Вид ===
  OrthographicViewCommand: [R+'\\FusionUI\\Resources\\view', 'orthographic'],
  PerspectiveViewCommand: [R+'\\FusionUI\\Resources\\view', 'perspective'],
  StyleShadedCommand: [R+'\\FusionUI\\Resources\\view', 'style_shaded'],
  StyleShadedWithEdgesCommand: [R+'\\FusionUI\\Resources\\view', 'style_shaded_edges'],
  StyleHiddenLineRemovedCommand: [R+'\\FusionUI\\Resources\\view', 'style_hiddenline_removed'],
  StyleWireframeCommand: [R+'\\FusionUI\\Resources\\view', 'style_wireframe'],
  // === Конфигурации/сборка/прочее (добавлено после повторного скана) ===
  FusionStartDesignConfigModeCmd: [R+'\\FusionUI\\Resources\\Modeling', 'DesignConfigurationMode'],
  FusionConfigurationRulesCmd: [R+'\\FusionUI\\Resources\\Modeling', 'ConfigurationRules'],
  FusionShowDesignConfigPanelCmd: [R+'\\FusionUI\\Resources\\DesignConfigurations', 'SwitchConfiguration'],
  NewAssemblyFromPartCommand: [R+'\\FusionUI\\Resources\\Assembly', 'NewAssemblyFromPart'],
  PullDeriveCommand: [R+'\\FusionUI\\Resources\\File', 'PushDerive'],
  FusionHalfSectionViewCommand: [R+'\\FusionUI\\Resources\\VisualAnalysis', 'HalfSection'],
  AutomatedModelingCommand: [R+'\\FusionUI\\Resources\\solid', 'automated_modeling'],
  FusionShellBodyCommand: [R+'\\FusionUI\\Resources\\solid', 'shell'],
  FusionCombineCommand: [R+'\\FusionUI\\Resources\\modify', 'combine'],
  FusionSplitBodyCommand: [R+'\\FusionUI\\Resources\\modify', 'split'],
  TSplineBaseFeatureCreationCommand: [R+'\\FusionUI\\Resources\\TSpline', 'TSplineBaseFeatureCreation'],
};

// Приоритет вариантов файлов
const PREFS = ['32x32.svg', '32x32-weave_light.svg', '24x24-weave_light.svg', '24x24.svg', '16x16-weave_light.svg', '16x16.svg', '32x32@2x.png', '32x32.png', '16x16@2x.png', '24x24.png', '16x16.png'];

const manifest = {};
const missing = [];
for (const [id, [category, folder]] of Object.entries(MAPPING)) {
  const dir = path.join(BASE, category, folder);
  if (!fs.existsSync(dir)) { missing.push(id + ' (папка ' + folder + ')'); continue; }
  let chosen = null;
  for (const p of PREFS) {
    if (fs.existsSync(path.join(dir, p))) { chosen = p; break; }
  }
  if (!chosen) { missing.push(id + ' (нет иконки в ' + folder + ')'); continue; }
  const ext = path.extname(chosen);
  const dest = path.join(OUT, id + ext);
  fs.copyFileSync(path.join(dir, chosen), dest);
  manifest[id] = {file: 'native-icons/' + id + ext, source: category + '\\' + folder + '\\' + chosen, variant: chosen};
}

fs.writeFileSync(path.join(__dirname, 'native-icons-manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Извлечено:', Object.keys(manifest).length, 'из', Object.keys(MAPPING).length);
console.log('Не найдено:', missing.length);
missing.forEach(m => console.log('  -', m));
const svg = Object.values(manifest).filter(m => m.file.endsWith('.svg')).length;
console.log('SVG (вектор):', svg, '| PNG:', Object.keys(manifest).length - svg);