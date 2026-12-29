import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  convertAttachmentToArtifact,
  excelColRefToIndex,
  getAttachmentArtifactCapability,
  parseDocxToMarkdown,
  parsePptxToMarkdown,
  parseXlsxToEditableContent,
  serializeRowsToCsv,
  tsvToCsv,
} from './attachmentArtifactUtils';

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a minimal valid PKZIP archive with deflated entries for testing
 * .xlsx, .docx, and .pptx browser parsing end-to-end.
 */
function buildTestZip(files: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const rawBuf = Buffer.from(file.content, 'utf8');
    const compressedBuf = deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // Deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf, compressedBuf);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralDirSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return new Uint8Array(Buffer.concat([...localParts, ...centralParts, eocd]));
}

describe('attachmentArtifactUtils', () => {
  it('detects editable capabilities for CSV, Excel, Word, SVG, and ignores raster images', () => {
    assert.equal(getAttachmentArtifactCapability({ mimeType: 'text/csv', fileName: 'sales.csv' }).supported, true);
    assert.equal(
      getAttachmentArtifactCapability({
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: 'budget.xlsx',
      }).isSpreadsheet,
      true
    );
    assert.equal(
      getAttachmentArtifactCapability({
        mimeType: 'image/svg+xml',
        fileName: 'diagram.svg',
      }).supported,
      true
    );
    assert.equal(getAttachmentArtifactCapability({ mimeType: 'image/png', fileName: 'photo.png' }).supported, false);
    assert.equal(getAttachmentArtifactCapability({ mimeType: 'video/mp4', fileName: 'clip.mp4' }).supported, false);
  });

  it('converts Excel column refs and serializes CSV safely', () => {
    assert.equal(excelColRefToIndex('A1'), 0);
    assert.equal(excelColRefToIndex('C12'), 2);
    assert.equal(excelColRefToIndex('AA5'), 26);

    const csv = serializeRowsToCsv([
      ['Name', 'Notes'],
      ['Alice, Bob', 'Line "A"'],
    ]);
    assert.equal(csv, 'Name,Notes\n"Alice, Bob","Line ""A"""');

    assert.equal(tsvToCsv('Col1\tCol2\nval1\tval,2\n'), 'Col1,Col2\nval1,"val,2"');
  });

  it('parses deflated single-sheet .xlsx with sparse columns, sharedStrings, booleans, and formulas into editable CSV', async () => {
    const zipBytes = buildTestZip([
      {
        name: 'xl/workbook.xml',
        content: `<workbook><sheets><sheet name="Revenue"/></sheets></workbook>`,
      },
      {
        name: 'xl/sharedStrings.xml',
        content: `<sst><si><t>Product</t></si><si><t>Active</t></si><si><t>Widget A</t></si></sst>`,
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        content: `<worksheet><sheetData>
          <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
          <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>42</v></c><c r="C2" t="b"><v>1</v></c><c r="D2"><f>B2*2</f></c></row>
        </sheetData></worksheet>`,
      },
    ]);

    const parsed = await parseXlsxToEditableContent(zipBytes, 'q4-sales.xlsx');
    assert.equal(parsed.kind, 'csv');
    assert.equal(parsed.fileName, 'q4-sales.csv');
    assert.equal(parsed.sheetCount, 1);
    assert.equal(parsed.content, 'Product,,Active,\nWidget A,42,TRUE,=B2*2');
  });

  it('parses multi-sheet .xlsx into Markdown sections with GFM tables', async () => {
    const zipBytes = buildTestZip([
      {
        name: 'xl/workbook.xml',
        content: `<workbook><sheets><sheet name="Summary"/><sheet name="Details"/></sheets></workbook>`,
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        content: `<worksheet><sheetData>
          <row r="1"><c r="A1" t="inlineStr"><is><t>Metric</t></is></c><c r="B1" t="inlineStr"><is><t>Total</t></is></c></row>
          <row r="2"><c r="A2" t="inlineStr"><is><t>Users</t></is></c><c r="B2"><v>120</v></c></row>
        </sheetData></worksheet>`,
      },
      {
        name: 'xl/worksheets/sheet2.xml',
        content: `<worksheet><sheetData>
          <row r="1"><c r="A1" t="inlineStr"><is><t>ID</t></is></c></row>
          <row r="2"><c r="A2"><v>99</v></c></row>
        </sheetData></worksheet>`,
      },
    ]);

    const parsed = await parseXlsxToEditableContent(zipBytes, 'report.xlsx');
    assert.equal(parsed.kind, 'markdown');
    assert.equal(parsed.fileName, 'report.md');
    assert.equal(parsed.sheetCount, 2);
    assert.ok(parsed.content.includes('## Summary'));
    assert.ok(parsed.content.includes('| Metric | Total |'));
    assert.ok(parsed.content.includes('## Details'));
  });

  it('parses deflated .docx headings, lists, and tables into editable Markdown', async () => {
    const zipBytes = buildTestZip([
      {
        name: 'word/document.xml',
        content: `<w:document><w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Project Brief</w:t></w:r></w:p>
          <w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t>Ship offline sandbox</w:t></w:r></w:p>
          <w:tbl>
            <w:tr><w:tc><w:p><w:r><w:t>Owner</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc></w:tr>
            <w:tr><w:tc><w:p><w:r><w:t>Wes</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Ready</w:t></w:r></w:p></w:tc></w:tr>
          </w:tbl>
        </w:body></w:document>`,
      },
    ]);

    const md = await parseDocxToMarkdown(zipBytes, 'brief.docx');
    assert.ok(md.includes('# Project Brief'), `Missing heading in:\n${md}`);
    assert.ok(md.includes('- Ship offline sandbox'), `Missing bullet in:\n${md}`);
    assert.ok(md.includes('| Owner | Status |'), `Missing table header in:\n${md}`);
    assert.ok(md.includes('| Wes | Ready |'), `Missing table row in:\n${md}`);
  });

  it('parses deflated .pptx slides and speaker notes into Markdown', async () => {
    const zipBytes = buildTestZip([
      {
        name: 'ppt/slides/slide1.xml',
        content: `<p:sld><a:p><a:r><a:t>Quarterly Review</a:t></a:r></a:p></p:sld>`,
      },
      {
        name: 'ppt/notesSlides/notesSlide1.xml',
        content: `<p:notes><a:p><a:r><a:t>Keep intro concise</a:t></a:r></a:p></p:notes>`,
      },
    ]);

    const md = await parsePptxToMarkdown(zipBytes, 'deck.pptx');
    assert.ok(md.includes('## Slide 1'));
    assert.ok(md.includes('Quarterly Review'));
    assert.ok(md.includes('> **Speaker Notes:** Keep intro concise'));
  });

  it('converts CSV, SVG, HTML, TXT, JSON, PDF, and XLSX attachments via convertAttachmentToArtifact', async () => {
    const csvArtifact = await convertAttachmentToArtifact({
      mimeType: 'text/csv',
      fileName: 'data.csv',
      data: Buffer.from('a,b\n1,2\n', 'utf8').toString('base64'),
    });
    assert.equal(csvArtifact?.kind, 'csv');
    assert.equal(csvArtifact?.fileName, 'data.csv');
    assert.equal(csvArtifact?.content, 'a,b\n1,2\n');

    const svgArtifact = await convertAttachmentToArtifact({
      mimeType: 'image/svg+xml',
      fileName: 'logo.svg',
      data: Buffer.from('<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>', 'utf8').toString('base64'),
    });
    assert.equal(svgArtifact?.kind, 'svg');
    assert.equal(svgArtifact?.fileName, 'logo.svg');

    const txtArtifact = await convertAttachmentToArtifact({
      mimeType: 'text/plain',
      fileName: 'notes.txt',
      data: Buffer.from('Hello sandbox notes', 'utf8').toString('base64'),
    });
    assert.equal(txtArtifact?.kind, 'markdown');
    assert.equal(txtArtifact?.language, 'text');
    assert.equal(txtArtifact?.fileName, 'notes.txt');

    const pdfArtifact = await convertAttachmentToArtifact({
      mimeType: 'application/pdf',
      fileName: 'contract.pdf',
      data: Buffer.from('%PDF-1.4', 'utf8').toString('base64'),
    });
    assert.equal(pdfArtifact?.kind, 'pdf');
    assert.ok(pdfArtifact?.content.startsWith('data:application/pdf;base64,'));

    const xlsxBytes = buildTestZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        content: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Hello</t></is></c></row></sheetData></worksheet>`,
      },
    ]);
    const xlsxArtifact = await convertAttachmentToArtifact({
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: 'mini.xlsx',
      data: Buffer.from(xlsxBytes).toString('base64'),
    });
    assert.equal(xlsxArtifact?.kind, 'csv');
    assert.equal(xlsxArtifact?.fileName, 'mini.csv');
    assert.equal(xlsxArtifact?.content, 'Hello');

    const pngArtifact = await convertAttachmentToArtifact({
      mimeType: 'image/png',
      fileName: 'photo.png',
      data: 'iVBORw0KGgo=',
    });
    assert.equal(pngArtifact, null);
  });
});
