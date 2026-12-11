const test = require('node:test');
const assert = require('node:assert/strict');
const {detectUpload} = require('../lib/sniff');

test('rozszerzenie nie wygrywa z nagłówkiem pliku', () => {
  assert.equal(detectUpload('cv.pdf', Buffer.from('%PDF-1.7 rest')), 'pdf');
  assert.equal(detectUpload('cv.pdf', Buffer.from('to nie jest pdf')), null);
  assert.equal(detectUpload('cv.txt', Buffer.from('zwykły tekst')), 'txt');
  assert.equal(detectUpload('cv.exe', Buffer.from('%PDF-1.7')), null);
  const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('....word/document.xml')]);
  assert.equal(detectUpload('cv.docx', docx), 'docx');
  assert.equal(detectUpload('cv.docx', Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])), null);
});
