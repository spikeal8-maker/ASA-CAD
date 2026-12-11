import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const activeWork = JSON.parse(readFileSync(new URL('../../spec/process/active-work.v1.json', import.meta.url), 'utf8'));
const status = readFileSync(new URL('../../docs/STATUS.md', import.meta.url), 'utf8').replace(/\r\n?/g, '\n');

// Accepted permanent slices since audit #236 that must never regress out of the cadence journal.
// #312/#313 stay in pendingAcceptance until independent review accepts them (do not auto-count).
const ACCEPTED_BASELINE = [303, 305, 309, 311];

function validate(data, statusText) {
  const problems = [];
  const directive = data.productRecoveryDirective;
  if (!directive) {
    problems.push('productRecoveryDirective lost through a stacked/tree-equivalent merge');
  } else {
    if (directive.id !== 'PRODUCT-RECOVERY-20261209') problems.push(`directive id is ${directive.id}`);
    if (!['IN_PROGRESS', 'ACCEPTED'].includes(directive.status)) problems.push(`directive status is ${directive.status}`);
    if (!Array.isArray(directive.controlPoints) || directive.controlPoints.length !== 5) problems.push('controlPoints must hold R1-R5');
    if (directive.resumeRoadmap !== 'AFTER_BASE_USER_SCENARIO_PROVEN_AND_DEMONSTRATED') problems.push('resumeRoadmap missing');
    const states = directive.controlPointStates ?? {};
    for (const key of ['R1', 'R2', 'R3', 'R4', 'R5']) {
      if (typeof states[key] !== 'string' || states[key].length === 0) problems.push(`controlPointStates.${key} missing`);
    }
  }
  const cadence = data.acceptedSliceCadence;
  if (!cadence) {
    problems.push('acceptedSliceCadence missing');
  } else {
    for (const pr of ACCEPTED_BASELINE) {
      if (!cadence.acceptedPermanentSlices.includes(pr)) problems.push(`accepted slice #${pr} regressed out of the cadence journal`);
    }
    if (cadence.currentCount !== cadence.acceptedPermanentSlices.length) problems.push(`currentCount ${cadence.currentCount} !== journal length ${cadence.acceptedPermanentSlices.length}`);
    if (cadence.auditRequired !== (cadence.currentCount >= 3)) problems.push('auditRequired inconsistent with accepted slice count');
    for (const pending of cadence.pendingAcceptance ?? []) {
      if (cadence.acceptedPermanentSlices.includes(pending.pr)) problems.push(`pending #${pending.pr} auto-counted before acceptance`);
    }
  }
  const fit = data.fusionWork?.visibleFitRepair;
  if (!fit || fit.status !== 'ACCEPTED' || !fit.mergeSha) problems.push('visibleFitRepair ACCEPTED record regressed');
  if (!/PRODUCT RECOVERY 2026-12-09/.test(statusText)) problems.push('STATUS.md lost the recovery directive marker');
  const head = data.observedRepositoryState?.integrationHead;
  if (!head || !/^[0-9a-f]{40}$/.test(head)) problems.push('observedRepositoryState.integrationHead is not a 40-hex SHA');
  else if (!statusText.includes(head)) problems.push(`STATUS.md is out of sync with integration head ${head}`);
  return problems;
}

assert.deepEqual(validate(activeWork, status), [], 'Product recovery contract must hold at this head');

function rejects(name, mutateActive, mutateStatus, expected) {
  const data = structuredClone(activeWork);
  let text = status;
  mutateActive?.(data);
  if (mutateStatus) text = mutateStatus(text);
  assert.match(validate(data, text).join('\n'), expected, name);
}

// The exact regressions observed when #311's tree-equivalent review representation overwrote #307.
rejects('directive loss', data => { delete data.productRecoveryDirective; }, undefined, /productRecoveryDirective lost/);
rejects('cadence regression', data => { data.acceptedSliceCadence.acceptedPermanentSlices = [303]; data.acceptedSliceCadence.currentCount = 1; data.acceptedSliceCadence.auditRequired = false; }, undefined, /#305 regressed out/);
rejects('count mismatch', data => { data.acceptedSliceCadence.currentCount += 1; }, undefined, /currentCount \d+ !== journal length/);
rejects('audit flag drift', data => { data.acceptedSliceCadence.auditRequired = !data.acceptedSliceCadence.auditRequired; }, undefined, /auditRequired inconsistent/);
rejects('pending auto-count', data => { data.acceptedSliceCadence.acceptedPermanentSlices.push(data.acceptedSliceCadence.pendingAcceptance[0].pr); data.acceptedSliceCadence.currentCount += 1; }, undefined, /auto-counted before acceptance/);
rejects('fit regression', data => { data.fusionWork.visibleFitRepair.status = 'IN_PROGRESS'; }, undefined, /visibleFitRepair ACCEPTED record regressed/);
rejects('status directive loss', undefined, text => text.replace(/PRODUCT RECOVERY 2026-12-09/g, 'recovery'), /STATUS\.md lost the recovery directive marker/);
rejects('status head drift', undefined, text => text.replace(activeWork.observedRepositoryState.integrationHead, '0'.repeat(40)), /out of sync with integration head/);

console.log(`Product recovery contract PASS: directive PRODUCT-RECOVERY-20261209 present, cadence ${activeWork.acceptedSliceCadence.currentCount}/3 (audit ${activeWork.acceptedSliceCadence.auditRequired ? 'REQUIRED' : 'not required'}), ${ACCEPTED_BASELINE.length}-slice baseline protected against regression`);