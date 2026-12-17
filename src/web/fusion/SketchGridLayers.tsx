import React from 'react';
import type { SketchDisplayFrame } from '../viewport/SketchViewportGeometry';
import { visibleLocalBounds } from './SketchCameraStage';
import { sketchGridTicks } from './sketchPresentation';
import { sketchLocalPerPixel } from './sketchVisualGeometry';
import { sketchLayerStyle, sketchSvgBasis, useCameraPresentation } from './sketchLayerPresentation';

const PROFILE_HATCH_ID = 'asa-sketch-profile-hatch';

interface GridProps {
  frame: SketchDisplayFrame;
  step: number;
  unitPerPixel: number;
  grid: boolean;
  profiles: boolean;
  profile: string | null;
}
/** Grid and profile decoration share the active stage's exact display frame. */
export function SketchGridLayers({ frame, step, unitPerPixel, grid, profiles, profile }: GridProps) {
  const camera = useCameraPresentation();
  const bounds = camera ? visibleLocalBounds(camera) ?? frame : frame;
  const px = sketchLocalPerPixel(camera, unitPerPixel);
  const gridXs = sketchGridTicks(bounds.minX, bounds.maxX, step);
  const gridYs = sketchGridTicks(bounds.minY, bounds.maxY, step);
  const svgBasis = sketchSvgBasis(frame, camera);
  const hatchPitch = 13 * px;
  return <>
      {grid && <svg data-sketch-layer="grid" data-grid-minor-step={step} data-grid-major-step={step * 5}
        {...svgBasis} style={{ ...sketchLayerStyle, zIndex: 0 }} aria-hidden="true">
        <g transform={camera?.matrix}>
        <g className="live-sketch-grid-lines" strokeWidth="1">
          {gridXs.map(({ value: x, major }) => <line key={`x${x}`} data-grid-axis="x" data-grid-kind={major ? 'major' : 'minor'}
            x1={x} y1={bounds.minY} x2={x} y2={bounds.maxY} vectorEffect="non-scaling-stroke" />)}
          {gridYs.map(({ value: y, major }) => <line key={`y${y}`} data-grid-axis="y" data-grid-kind={major ? 'major' : 'minor'}
            x1={bounds.minX} y1={y} x2={bounds.maxX} y2={y} vectorEffect="non-scaling-stroke" />)}
        </g>
        <circle data-sketch-origin-ring="true" data-outer-radius-px="10" className="cad-sketch-origin-ring"
          cx={0} cy={0} r={9.5 * px} vectorEffect="non-scaling-stroke" />
        <line data-sketch-axis="x" className="cad-sketch-axis-x" x1={bounds.minX} y1={0} x2={bounds.maxX} y2={0}
          stroke="#e89797" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <line data-sketch-axis="y" className="cad-sketch-axis-y" x1={0} y1={bounds.minY} x2={0} y2={bounds.maxY}
          stroke="#97e897" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <g className="live-sketch-grid-labels" fontSize={13.5 * px} strokeWidth={2.6 * px}>
          {gridXs.filter(tick => tick.major && tick.value < 0).map(({ value }) =>
            <text key={`label-x${value}`} data-grid-label-axis="x" data-grid-label-value={value}
              transform={`translate(${value} ${8 * px}) rotate(90)`} dominantBaseline="middle">{value}</text>)}
          {gridYs.filter(tick => tick.major && tick.value < 0).map(({ value }) =>
            <text key={`label-y${value}`} data-grid-label-axis="y" data-grid-label-value={-value}
              transform={`translate(${10 * px} ${value - 3 * px}) rotate(90)`}
              dominantBaseline="middle" textAnchor="end">{-value}</text>)}
        </g>
        </g>
      </svg>}
      {profiles && <svg data-sketch-layer="profiles" data-closed-profile={profile ? 'true' : 'false'} {...svgBasis}
        style={{ ...sketchLayerStyle, zIndex: 1 }} aria-hidden="true">
        <defs>
          <pattern id={PROFILE_HATCH_ID} patternUnits="userSpaceOnUse" width={hatchPitch} height={hatchPitch}
            patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2={hatchPitch} stroke="#2f95c4" strokeOpacity="0.2" strokeWidth={px} />
          </pattern>
        </defs>
        <g transform={camera?.matrix}>
        {profile && <path data-sketch-profile-fill="true" d={profile} fill="#5eb4da" fillOpacity="0.15" fillRule="evenodd" />}
        {profile && <path data-sketch-profile-hatch="true" d={profile} fill={`url(#${PROFILE_HATCH_ID})`} fillRule="evenodd" />}
        </g>
      </svg>}
  </>;
}
