import {checkToolSwitching} from './tool-transitions.mjs';
import {checkCompact} from './compact-controls.mjs';
import {checkLettering} from './linked-lettering.mjs';
import {checkBounds} from './plane-selection.mjs';
import {checkRepeat} from './repeat-copy.mjs';
import {checkOnField} from './on-field.mjs';
import {checkFreePlane} from './free-plane.mjs';
import {checkGrips} from './handle-gestures.mjs';
import {checkDirect} from './direct-placement.mjs';
import {checkCard} from './selection-card.mjs';
import {checkParameters} from './shape-parameters.mjs';

export async function checkSurface(surface){
  await checkDirect(surface);
  await checkGrips(surface);
  await checkFreePlane(surface);
  await checkOnField(surface);
  await checkRepeat(surface);
  await checkBounds(surface);
  await checkLettering(surface);
  await checkCompact(surface);
  await checkParameters(surface);
  await checkCard(surface);
  await checkToolSwitching(surface);
}
