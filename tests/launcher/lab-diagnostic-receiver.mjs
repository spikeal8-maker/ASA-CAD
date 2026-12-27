import assert from 'node:assert/strict';

// Keep intentional project failures visible in the hosted browser fixtures.
export function receiveDiagnostic(route, events) {
  const req = route.request();
  assert.equal(req.method(), 'POST');
  assert.equal(req.headers().referer, undefined);
  const data = req.postDataJSON();
  assert.equal(data.module, 'three-d');
  assert.match(data.eventId, /^[\da-f-]{36}$/);
  events?.push(data);
  return route.fulfill({ status: 202, json: { accepted: true } });
}
