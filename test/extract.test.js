const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const {extractText} = require('../lib/extract');

function u16(value) {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
}

function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value >>> 0);
  return buffer;
}

function zipStore(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const data = Buffer.from(file.data);
    const crc = zlib.crc32(data);
    const local = Buffer.concat([
      u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0),
      u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0),
      name, data
    ]);
    const central = Buffer.concat([
      u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0),
      u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0),
      u16(0), u16(0), u32(0), u32(offset), name
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.concat([
    u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
    u32(centralDir.length), u32(offset), u16(0)
  ]);
  return Buffer.concat([...locals, centralDir, eocd]);
}

function pdfWithText(text) {
  const stream = `BT /F1 12 Tf 50 100 Td (${text}) Tj ET`;
  const parts = ['%PDF-1.4\n'];
  const offsets = [0];
  const add = (object) => {
    offsets.push(Buffer.byteLength(parts.join('')));
    parts.push(object);
  };
  add('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  add('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  add('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n');
  add(`4 0 obj\n<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream\nendobj\n`);
  add('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  const startxref = Buffer.byteLength(parts.join(''));
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  for (let index = 1; index <= 5; index++) xref += String(offsets[index]).padStart(10, '0') + ' 00000 n \n';
  parts.push(xref);
  parts.push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`);
  return Buffer.from(parts.join(''));
}

test('TXT i DOCX oddają polskie znaki', async () => {
  const plain = Buffer.from('Zażółć gęślą jaźń\nHTML CSS', 'utf8');
  assert.match(await extractText('txt', plain), /Zażółć gęślą jaźń/);
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Zażółć gęślą jaźń HTML CSS JavaScript Git</w:t></w:r></w:p></w:body></w:document>`;
  const types = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const docx = zipStore([
    {name: '[Content_Types].xml', data: types},
    {name: 'word/document.xml', data: document}
  ]);
  assert.match(await extractText('docx', docx), /Zażółć gęślą jaźń/);
});

test('PDF z warstwą tekstową zwraca treść strony', async () => {
  const text = await extractText('pdf', pdfWithText('HTML CSS JavaScript Git'));
  assert.match(text, /HTML CSS JavaScript Git/);
});
