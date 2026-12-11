function extension(name) {
  const match = String(name || '').match(/\.([a-z0-9]+)$/i);
  return match ? match[1].toLowerCase() : '';
}

function isZip(buffer) {
  return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b
    && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
}

function detectUpload(name, buffer) {
  const ext = extension(name);
  if (ext === 'txt') return 'txt';
  if (ext === 'pdf') {
    return buffer.length >= 5 && buffer.slice(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : null;
  }
  if (ext === 'docx') {
    return isZip(buffer) && buffer.includes(Buffer.from('word/')) ? 'docx' : null;
  }
  return null;
}

module.exports = {detectUpload, extension};
