import assert from 'node:assert/strict';
import { gatePlaneHover } from '../../src/web/viewport/planeHoverGate';

const base = {
  hoverCandidate: { kind: 'base-plane', planeId: 'XY' },
  selectedCommandCandidate: { kind: 'base-plane', planeId: 'XY' },
  selectedPlaneId: 'XY',
} as unknown as Parameters<typeof gatePlaneHover>[0];

// Plain hover while no command asks for a plane: nothing may highlight.
assert.equal(gatePlaneHover(base, false).hoverCandidate, null, 'base-plane hover must be dropped when plane pick is inactive');
// The same snapshot is untouched while the sketch command is open.
assert.equal(gatePlaneHover(base, true), base, 'plane pick command keeps the hover candidate');
assert.equal(gatePlaneHover(base, true).hoverCandidate?.kind, 'base-plane');

// Face hover and explicit selection are never gated.
const face = { hoverCandidate: { kind: 'face', bodyId: 'b', faceId: 'f' } } as unknown as Parameters<typeof gatePlaneHover>[0];
assert.equal(gatePlaneHover(face, false), face, 'face hover is untouched');
assert.equal(gatePlaneHover(base, false).selectedPlaneId, 'XY', 'selection state is untouched');
assert.equal(gatePlaneHover(base, false).selectedCommandCandidate?.kind, 'base-plane', 'command selection is untouched');

console.log('plane hover gate PASS');
