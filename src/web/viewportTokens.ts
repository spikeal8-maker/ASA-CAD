export const VIEWPORT_VISUAL_TOKENS = Object.freeze({
  solid: 0xc8d3df,
  facePreselection: 0xa9d7f5,
  faceSelection: 0x66b9e8,
  edge: 0x4b5966,
  edgePreselection: 0x35a7dd,
  edgeSelection: 0x0f82c1,
  markerPreselection: 0x35a7dd,
  markerSelection: 0x0f82c1,
  hemisphereSky: 0xffffff,
  hemisphereGround: 0x657080,
  light: 0xffffff,
});

/**
 * Fusion presentation tokens (display-only). The default Fusion modeling body
 * is a light steel blue-gray with a soft satin highlight, dark crisp edges and
 * a three-light neutral studio setup so no visible face falls to near-black on
 * the white canvas. Ground grid tokens are neutral grays at constant opacity;
 * the ground axes use Fusion's red X and blue-violet second axis. KOMPAS/Vassalite
 * keep the legacy VIEWPORT_VISUAL_TOKENS.
 */
export const FUSION_VISUAL_TOKENS = Object.freeze({
  solid: 0xb1bfcb,
  facePreselection: 0x9ccdef,
  faceSelection: 0x3d9cdd,
  edge: 0x2b3946,
  edgePreselection: 0x1b86c7,
  edgeSelection: 0x0a6aa6,
  edgeOpacity: 0.92,
  edgeHighlightOpacity: 1,
  roughness: 0.37,
  metalness: 0.08,
  hoverRoughness: 0.35,
  selectionRoughness: 0.33,
  hemisphereSky: 0xfafcff,
  hemisphereGround: 0xbcc6d0,
  hemisphereIntensity: 1.55,
  keyLight: 0xffffff,
  keyIntensity: 2.05,
  fillLight: 0xedf2ff,
  fillIntensity: 0.85,
  gridMajor: 0xafafaf,
  gridMinor: 0xd3d3d3,
  gridMajorOpacity: 0.48,
  gridMinorOpacity: 0.24,
  axisX: 0xdf7575,
  axisY: 0x7f61cb,
  axisOpacity: 0.85,
  originMarker: 0x9a9a9a,
  originMarkerOpacity: 0.8,
});
