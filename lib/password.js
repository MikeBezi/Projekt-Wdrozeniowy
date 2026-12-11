const crypto = require('crypto');

const ITERATIONS = 120000;

function hashPassword(password, salt = crypto.randomBytes(16)) {
  const buf = Buffer.isBuffer(salt) ? salt : Buffer.from(salt, 'base64url');
  const hash = crypto.pbkdf2Sync(String(password), buf, ITERATIONS, 32, 'sha256');
  return `pbkdf2$${ITERATIONS}$${buf.toString('base64url')}$${hash.toString('base64url')}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 500000) return false;
  let salt;
  let expected;
  try {
    salt = Buffer.from(parts[2], 'base64url');
    expected = Buffer.from(parts[3], 'base64url');
  } catch {
    return false;
  }
  if (!salt.length || !expected.length) return false;
  const actual = crypto.pbkdf2Sync(String(password), salt, iterations, expected.length, 'sha256');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function recoveryCode() {
  return crypto.randomBytes(16).toString('hex');
}

function strongPassword(value) {
  return typeof value === 'string'
    && value.length >= 6
    && /\p{Ll}/u.test(value)
    && /\p{Lu}/u.test(value)
    && /\d/.test(value)
    && /[^\p{L}\p{N}\s]/u.test(value);
}

const DUMMY_HASH = hashPassword('not-a-real-password');

module.exports = {hashPassword, verifyPassword, recoveryCode, strongPassword, DUMMY_HASH};
