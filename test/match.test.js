const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {normCV, evidence, matchInfo, industriesCompatible, decision} = require('../lib/match');

const cvText = fs.readFileSync(path.join(__dirname, '..', 'docs', 'CV_TESTOWE.txt'), 'utf8');
const frontendCv = {rawText: cvText, industry: 'IT', position: 'Junior Frontend Developer'};
const frontendJob = {
  title: 'Junior Frontend Developer',
  category: 'Frontend',
  industry: 'IT',
  requirements: ['HTML', 'CSS', 'JavaScript', 'Git']
};
const cookJob = {
  title: 'Kucharz / Kucharka',
  category: 'Gastronomia',
  industry: 'Gastronomia',
  requirements: ['Gotowanie', 'Kuchnia', 'HACCP', 'Organizacja pracy']
};

test('normCV składa warianty zapisu i ogonki', () => {
  assert.equal(normCV('Front-end Łódź'), 'frontend lodz');
  assert.equal(normCV('Back end'), 'backend');
});

test('evidence łapie całe terminy i aliasy, nie fragmenty', () => {
  assert.equal(evidence('Znam JavaScript i Git.', 'JavaScript'), true);
  assert.equal(evidence('Znam Java i Git.', 'JavaScript'), false);
  assert.equal(evidence('Tester oprogramowania.', 'Testing'), true);
  assert.equal(evidence('Nie wspominam testów.', 'Testing'), false);
});

test('CV testowe daje 100% na Junior Frontend i 0% na kucharza', () => {
  assert.equal(matchInfo(frontendJob, frontendCv).score, 100);
  assert.deepEqual(matchInfo(frontendJob, frontendCv).missing, []);
  assert.equal(matchInfo(cookJob, frontendCv).score, 0);
});

test('próg 60% zostawia ofertę, gdy branża i wynik nie przechodzą', () => {
  assert.equal(industriesCompatible(frontendCv, cookJob), false);
  const verdict = decision(frontendCv, cookJob);
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /zostaje w kolejce/);
  assert.equal(decision(null, frontendJob).ok, false);
  assert.equal(decision(frontendCv, frontendJob).ok, true);
});
