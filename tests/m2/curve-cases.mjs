// Model coordinates on an A4 landscape sheet. Each case is undone back to the same fixture.
const top=[85,165],side=[45,120],right=[190,135],rim=[105,125],other=[165,125],box=[215,145];
const first=[70,80],second=[160,80],third=[140,110];
const path=[first,[85,115],[125,60],second];
export const setup=[
  ['line',[[45,165],[175,165]]],['line',[[45,80],[45,165]]],
  ['line',[[190,70],[190,175]]],['line',[[25,95],[80,95]]],
  ['circle',[[85,125],rim]],['circle',[[145,125],other]],
  ['rectangle',[[215,95],[260,160]]],['polyline',[[65,65],[85,65],[105,80],[140,80]]],
  ['line',[[155,60],[175,60]]],['line',[[195,60],[215,60]]],['guideX',[[75,185]]]
];
export const geometry={
  ellipseTangent:[side,top,third],roundAll:[box],bevelAll:[box],
  pointGap:[first,second],allCross:[side],guideOuter:[rim,first,third],guideCommon:[rim,other,[120,150]],
  centerAngleRect:[first,second,third],arcSweep:[first,second],ellipseBox:[first,third],
  ellipseTilt:[first,second,third],ellipsePara:[first,second,third],ellipseCenterPara:[first,second,third],
  ellipseFit:[[125,110],[175,110],[125,140],[155,134]],ellipseArc:[first,second,third,[105,115]],
  splinePoles:[...path,[195,155]],
  autoline:[first,second],rectangle:[first,third],line:[first,second],circle:[first,second],
  arc:[first,second,third],aux:[first,second],chamfer:[box],fillet:[box],hatch:[box],
  polyline:path,polygon:[first,third],ellipse:[first,third],point:[first],offset:[top,third],
  circleTwo:[first,second],circleThree:[first,second,third],arcThree:[first,second,third],
  centerRect:[third,first],tiltedRect:[first,second,third],halfPoint:[first,second],
  normalMid:[first,second],guideX:[first],guideY:[first],parallelLine:[top,first,second],
  normalLine:[top,first,third],tangentLine:[rim,second,first],triEllipse:[first,second,third],
  diamond:[first,second,third],bisector:[first,second,third],
  slot:[first,second,third],arcSlot:[first,second,third,[170,80]],multiLine:[first,second,third],
  splinePoints:path,bezier:path,conic:path.slice(0,3),arcEnds:[first,second],arcTangent:[top,third],
  circleOn:[top,first],touchCircle:[top,third],touchTwo:[top,side,[55,155]],
  touchThree:[top,side,right,[115,95]],tangentAt:[rim,first],commonTangent:[rim,other,[120,150]],
  onCurve:[top],crossPoint:[top,side,[45,160]],dividePoints:[top],
  guideParallel:[top,first],guideNormal:[top,first],guideTouch:[rim],
  joinChain:[top],likeObject:[rim,third],fillShape:[box]
};
export const edit={
  rotateBox:[[30,145],[70,175],first,second,third],scaleBox:[[30,145],[70,175],first,second,third],
  moveBy:[rim,first,second],copyPath:[rim,top],copyRings:[rim,[125,125],[175,125]],
  trimSpan:[top,[135,165]],restoreSpan:[[165,60],[205,60]],alignEdge:[right,[155,165]],
  removeCorner:[[216.5,158.5]],stretchBox:[[30,145],[70,175],first,second],
  clearBox:[[210,85],[275,170]],removeGuides:[[100,185]],toSpline:[[75,65]],
  trim:[[30,95]],move:[rim],copy:[],extend:[[155,165]],rotate:[top],array:[rim],
  split:[top],mirror:[rim],scale:[rim],polarArray:[rim,[125,125]],
  copyVector:[rim,first,second],reflectLine:[rim,[115,90],[115,150]],
  divide:[rim],explode:[box],select:[rim],edit:[],delete:[]
};
export const diff={
  roundAll:7,bevelAll:7,
  allCross:2,rotateBox:0,scaleBox:0,
  chamfer:1,fillet:1,hatch:0,fillShape:0,slot:4,arcSlot:4,multiLine:2,dividePoints:6,joinChain:-1,
  moveBy:0,copyPath:6,copyRings:11,restoreSpan:-1,alignEdge:0,removeCorner:-1,stretchBox:0,clearBox:-1,
  removeGuides:-1,toSpline:0,trim:0,move:0,extend:0,rotate:0,array:3,mirror:0,scale:0,polarArray:5,
  reflectLine:0,divide:5,explode:3,edit:0,delete:-1
};
