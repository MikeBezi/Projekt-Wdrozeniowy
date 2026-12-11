const test = require('node:test');
const assert = require('node:assert/strict');
const {createLimiter} = require('../lib/limit');

test('limiter puszcza max żądań w oknie', () => {
  const allow = createLimiter({windowMs: 60_000, max: 2});
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), false);
  assert.equal(allow('b'), true);
});
