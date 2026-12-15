import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const activeWork = JSON.parse(readFileSync(new URL('../../spec/process/active-work.v1.json', import.meta.url), 'utf8'));
const status = readFileSync(new URL('../../docs/STATUS.md', import.meta.url), 'utf8').replace(/\r\n?/g, '\n');

// The journal survives a counter reset. Pending #312 is deliberately not in this history.
const ACCEPTED_BASELINE = [303, 305, 309, 311, 313, 413, 416, 417, 420, 421, 422, 427, 424];
const RECOVERY_SHA = '13c310f82d61e3078c4fdfc9fc62dd1f415b1915';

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
  const completed = data.completedSliceCadences ?? [];
  const recovery = completed.find(entry => entry.sinceAcceptedAuditPr === 236);
  if (recovery?.auditedSha !== RECOVERY_SHA) problems.push('recovery archive missing or changed');
  for (const pr of ACCEPTED_BASELINE) {
    if (!recovery?.acceptedPermanentSlices?.includes(pr)) problems.push(`accepted slice #${pr} regressed out of the cadence journal`);
  }
  const seen = new Set();
  for (const cycle of [...completed, cadence].filter(Boolean)) {
    for (const pr of cycle.acceptedPermanentSlices) {
      if (seen.has(pr)) problems.push(`duplicate accepted slice #${pr}`);
      seen.add(pr);
    }
    if (cycle.currentCount !== cycle.acceptedPermanentSlices.length) problems.push(`currentCount ${cycle.currentCount} !== journal length ${cycle.acceptedPermanentSlices.length}`);
    if (cycle.auditRequired !== (cycle.currentCount >= 3)) problems.push('auditRequired inconsistent with accepted slice count');
    for (const pending of cycle.pendingAcceptance ?? []) {
      if (cycle.acceptedPermanentSlices.includes(pending.pr)) problems.push(`pending #${pending.pr} auto-counted before acceptance`);
    }
  }
  if (!cadence) {
    problems.push('acceptedSliceCadence missing');
  } else {
    if (!cadence.sinceAuditedSha || cadence.sinceAuditedSha !== completed.at(-1)?.auditedSha
      || cadence.sinceAuditedSha !== data.fullRepositoryHealthAudit?.auditedSha) {
      problems.push('cadence reset without matching audit');
    }
  }
  if (data.threeEditors?.gate !== 370 || data.threeEditors.editor?.id !== 'vassalite'
    || data.threeEditors.editor?.label !== 'ASA 3D' || data.threeEditors.editor?.card !== 3) {
    problems.push('owner decision for ASA 3D missing');
  }
  if (directive?.threeEditorsPlan?.entryGate !== 'threeEditors.decision') {
    problems.push('recovery must reference the single P03 decision');
  }
  if (data.productCodeStartAllowed && (directive?.status !== 'ACCEPTED'
    || data.threeEditors?.decision !== 'ACCEPTED_FOR_CLIENT_DEVELOPMENT_ON_AUDIT_MERGE'
    || !['R1', 'R2', 'R3', 'R4', 'R5'].every(key => directive.controlPointStates?.[key]?.startsWith('CLOSED'))
    || !['GREEN', 'YELLOW_ACCEPTED'].includes(data.fullRepositoryHealthAudit?.outcome)
    || cadence?.auditRequired)) problems.push('feature start without accepted recovery and audit');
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
rejects('cadence regression', data => { data.completedSliceCadences[0].acceptedPermanentSlices = [303]; }, undefined, /#305 regressed out/);
rejects('archive loss', data => { delete data.completedSliceCadences; }, undefined, /recovery archive missing/);
rejects('counter reset', data => { delete data.acceptedSliceCadence.sinceAuditedSha; }, undefined, /reset without matching/);
rejects('double count', data => { data.acceptedSliceCadence.acceptedPermanentSlices.push(427); }, undefined, /duplicate accepted/);
rejects('unapproved start', data => { data.productCodeStartAllowed = true; data.productRecoveryDirective.status = 'IN_PROGRESS'; }, undefined, /feature start without/);
rejects('third card regression', data => { delete data.threeEditors; }, undefined, /owner decision/);
rejects('P03 pending', data => { data.productCodeStartAllowed = true; data.threeEditors.decision = 'PENDING'; }, undefined, /feature start without/);
rejects('shadow decision', data => { data.productRecoveryDirective.threeEditorsPlan.entryGate = 'PENDING'; }, undefined, /single P03 decision/);
rejects('R5 pending', data => { data.productCodeStartAllowed = true; data.productRecoveryDirective.controlPointStates.R5 = 'PENDING'; }, undefined, /feature start without/);
rejects('count mismatch', data => { data.acceptedSliceCadence.currentCount += 1; }, undefined, /currentCount \d+ !== journal length/);
rejects('audit flag drift', data => { data.acceptedSliceCadence.auditRequired = !data.acceptedSliceCadence.auditRequired; }, undefined, /auditRequired inconsistent/);
rejects('pending auto-count', data => {
  const cadence = data.acceptedSliceCadence;
  cadence.pendingAcceptance = [{ pr: 90001 }];
  cadence.acceptedPermanentSlices.push(90001);
  cadence.currentCount += 1;
}, undefined, /auto-counted before acceptance/);
rejects('fit regression', data => { data.fusionWork.visibleFitRepair.status = 'IN_PROGRESS'; }, undefined, /visibleFitRepair ACCEPTED record regressed/);
rejects('status directive loss', undefined, text => text.replace(/PRODUCT RECOVERY 2026-12-09/g, 'recovery'), /STATUS\.md lost the recovery directive marker/);
rejects('status head drift', undefined, text => text.replace(activeWork.observedRepositoryState.integrationHead, '0'.repeat(40)), /out of sync with integration head/);

console.log(`Product recovery contract PASS: directive PRODUCT-RECOVERY-20261209 present, cadence ${activeWork.acceptedSliceCadence.currentCount}/3 (audit ${activeWork.acceptedSliceCadence.auditRequired ? 'REQUIRED' : 'not required'}), ${ACCEPTED_BASELINE.length}-slice baseline protected against regression`);
