const test = require('node:test');
const assert = require('node:assert/strict');
const {hashPassword, verifyPassword, strongPassword, recoveryCode} = require('../lib/password');

test('hash nie zawiera hasła i weryfikuje tylko właściwe', () => {
  const stored = hashPassword('Haslo1!');
  assert.equal(stored.includes('Haslo1!'), false);
  assert.match(stored, /^pbkdf2\$120000\$/);
  assert.equal(verifyPassword('Haslo1!', stored), true);
  assert.equal(verifyPassword('Haslo1?', stored), false);
  assert.equal(verifyPassword('Haslo1!', 'demo123'), false);
});

test('reguły hasła i kod odzyskiwania', () => {
  assert.equal(strongPassword('Haslo1!'), true);
  assert.equal(strongPassword('haslo1!'), false);
  assert.equal(strongPassword('Haslo!'), false);
  assert.equal(recoveryCode().length, 32);
});
