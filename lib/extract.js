async function extractText(kind, buffer) {
  if (kind === 'txt') return buffer.toString('utf8');
  if (kind === 'docx') return (await require('mammoth').extractRawText({buffer})).value;
  if (kind === 'pdf') {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await pdfjs.getDocument({data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: true}).promise;
    let text = '';
    try {
      for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 100); pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        text += (await page.getTextContent()).items.reduce((acc, item, index, items) => {
          const prev = items[index - 1];
          const gap = prev && item.transform && prev.transform ? item.transform[4] - prev.transform[4] - prev.width : Infinity;
          const sameLine = prev && item.transform && prev.transform && Math.abs(item.transform[5] - prev.transform[5]) < 2;
          const glue = index && !prev.hasEOL
            ? (sameLine && gap < Math.max(1, (item.height || 10) * 0.15) ? '' : sameLine ? ' ' : '\n')
            : '';
          return acc + glue + item.str + (item.hasEOL ? '\n' : '');
        }, '') + '\n';
      }
    } finally {
      await pdf.destroy();
    }
    return text;
  }
  const error = new Error('Nieobsługiwany format');
  error.status = 400;
  throw error;
}

module.exports = {extractText};
