import assert from 'node:assert/strict';
import commandRegistryJson from '../../spec/ui/command-registry.v1.json';
import {
  createCadUiActions,
  executeCadUiAction,
  indexCadUiActions,
  searchCadUiActions,
  type CadUiCommandDefinition,
} from '../../src/web/CadUiAction';

const definitions = commandRegistryJson.commands as CadUiCommandDefinition[];
let sweepCount = 0;
let saveCount = 0;
let rectangleCount = 0;
let revolveCount = 0;

const actions = createCadUiActions(definitions, {
  'system.save': { execute: () => { saveCount += 1; } },
  'sketch.rectangle': {
    execute: () => { rectangleCount += 1; },
    enabled: false,
    disabledReason: 'Сначала создайте эскиз',
  },
  'part.sweep': { execute: () => { sweepCount += 1; } },
  'part.hole.conical': { execute: () => { throw new Error('planned command must never execute'); } },
  'part.revolve': { execute: () => { revolveCount += 1; } },
});

const byId = indexCadUiActions(actions);
const save = byId.get('system.save');
assert.ok(save, 'system.save action missing');
assert.equal(save.label, 'Сохранить');
assert.equal(save.status, 'implemented');
assert.equal(save.enabled, true);

// The exact same action object can be handed to desktop and mobile renderers.
const desktopSave = save;
const mobileSave = save;
assert.equal(desktopSave, mobileSave);
assert.equal(await executeCadUiAction(desktopSave), true);
assert.equal(await executeCadUiAction(mobileSave), true);
assert.equal(saveCount, 2);

const rectangle = byId.get('sketch.rectangle');
assert.ok(rectangle, 'sketch.rectangle action missing');
assert.equal(rectangle.enabled, false);
assert.equal(rectangle.disabledReason, 'Сначала создайте эскиз');
assert.equal(await executeCadUiAction(rectangle), false);
assert.equal(rectangleCount, 0);

const sweep = byId.get('part.sweep');
assert.ok(sweep);
assert.equal(sweep.status, 'implemented');
assert.equal(await executeCadUiAction(sweep), true);
assert.equal(sweepCount, 1);

const planned = byId.get('part.hole.conical');
assert.ok(planned, 'part.hole.conical action missing');
assert.equal(planned.status, 'planned');
assert.equal(planned.enabled, false, 'planned action must stay disabled even if an executor was accidentally supplied');
assert.equal(await executeCadUiAction(planned), false);

const revolve = byId.get('part.revolve');
assert.ok(revolve, 'part.revolve action missing');
assert.equal(revolve.status, 'implemented');
assert.equal(revolve.enabled, true);
assert.equal(await executeCadUiAction(revolve), true);
assert.equal(revolveCount, 1);

const cutRevolve = byId.get('part.cutRevolve');
assert.ok(cutRevolve, 'part.cutRevolve action missing');
assert.equal(cutRevolve.status, 'implemented');

const search = searchCadUiActions(actions, 'сохран');
assert.ok(search.some((action) => action.id === 'system.save'));
assert.equal(searchCadUiActions(actions, '   ').length, 0);

assert.throws(
  () => indexCadUiActions([save, save]),
  /Duplicate CadUiAction id/,
);

console.log('M2O O4 shared CadUiAction model PASS (registry metadata + state binding + shared execution/search)');
