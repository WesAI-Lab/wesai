import zlib from 'node:zlib';

const OFFICE_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const TEXT_COMPATIBLE_MIMES = new Set([
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-javascript',
  'application/x-python',
  'application/csv',
]);

const MAX_EXTRACTED_CHARS = 120_000;

interface ZipEntry {
  name: string;
  data: Buffer;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractZipEntries(zipBuffer: Buffer, wantedPrefixOrExact: (name: string) => boolean): Map<string, Buffer> {
  const result = new Map<string, Buffer>();
  if (zipBuffer.length < 22) return result;

  // Locate End of Central Directory (0x06054b50)
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return result;

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  if (centralDirOffset >= zipBuffer.length) return result;

  let offset = centralDirOffset;
  for (let idx = 0; idx < totalEntries && offset + 46 <= zipBuffer.length; idx++) {
    if (zipBuffer.readUInt32LE(offset) !== 0x02014b50) break;

    const compressionMethod = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const fileNameLen = zipBuffer.readUInt16LE(offset + 28);
    const extraLen = zipBuffer.readUInt16LE(offset + 30);
    const commentLen = zipBuffer.readUInt16LE(offset + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(offset + 42);

    const nameEnd = offset + 46 + fileNameLen;
    if (nameEnd > zipBuffer.length) break;
    const entryName = zipBuffer.toString('utf8', offset + 46, nameEnd);
    offset = nameEnd + extraLen + commentLen;

    if (!wantedPrefixOrExact(entryName)) continue;
    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length || dataStart < 0) continue;

    const slice = zipBuffer.subarray(dataStart, dataEnd);
    try {
      if (compressionMethod === 0) {
        result.set(entryName, Buffer.from(slice));
      } else if (compressionMethod === 8) {
        result.set(entryName, zlib.inflateRawSync(slice));
      }
    } catch {
      // Skip malformed entry
    }
  }

  return result;
}

function stripXmlTextRuns(xml: string, runTag: string, blockClosingTags: string[]): string {
  let working = xml;
  for (const tag of blockClosingTags) {
    working = working.replace(new RegExp(`</${tag}>`, 'gi'), '\n');
  }
  working = working
    .replace(/<w:tab\b[^>]*\/>/gi, '\t')
    .replace(/<w:br\b[^>]*\/>/gi, '\n')
    .replace(/<\/w:tc>/gi, ' | ')
    .replace(/<\/w:tr>/gi, '\n');

  const lines: string[] = [];
  for (const rawLine of working.split('\n')) {
    const parts: string[] = [];
    const runRegex = new RegExp(`<${runTag}\\b[^>]*>([\\s\\S]*?)<\\/${runTag}>`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = runRegex.exec(rawLine)) !== null) {
      parts.push(decodeXmlEntities(match[1]));
    }
    const joined = parts.join('').replace(/[ \t]+/g, ' ').trim();
    if (joined) {
      lines.push(joined);
    }
  }
  return lines.join('\n');
}

function parseDocx(zipBuffer: Buffer): string {
  const entries = extractZipEntries(
    zipBuffer,
    (name) => name === 'word/document.xml' || /^word\/(header|footer)\d+\.xml$/i.test(name)
  );
  const sections: string[] = [];
  const docXml = entries.get('word/document.xml')?.toString('utf8');
  if (docXml) {
    const bodyText = stripXmlTextRuns(docXml, 'w:t', ['w:p', 'w:tr']);
    if (bodyText) sections.push(bodyText);
  }
  const extraNames = Array.from(entries.keys())
    .filter((k) => k !== 'word/document.xml')
    .sort();
  for (const name of extraNames) {
    const txt = entries.get(name)?.toString('utf8');
    if (!txt) continue;
    const extracted = stripXmlTextRuns(txt, 'w:t', ['w:p']);
    if (extracted) sections.push(`[${name}]\n${extracted}`);
  }
  return sections.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const tParts: string[] = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(siMatch[1])) !== null) {
      tParts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(tParts.join(''));
  }
  return strings;
}

function parseWorkbookSheetNames(xml: string | undefined): string[] {
  if (!xml) return [];
  const names: string[] = [];
  const sheetRegex = /<sheet\b[^>]*name="([^"]+)"[^>]*\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = sheetRegex.exec(xml)) !== null) {
    names.push(decodeXmlEntities(match[1]));
  }
  return names;
}

function parseXlsx(zipBuffer: Buffer): string {
  const entries = extractZipEntries(
    zipBuffer,
    (name) =>
      name === 'xl/sharedStrings.xml' ||
      name === 'xl/workbook.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(name)
  );
  const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml')?.toString('utf8'));
  const sheetNames = parseWorkbookSheetNames(entries.get('xl/workbook.xml')?.toString('utf8'));

  const sheetFiles = Array.from(entries.keys())
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/sheet(\d+)/i)?.[1] || 0);
      const nb = Number(b.match(/sheet(\d+)/i)?.[1] || 0);
      return na - nb;
    });

  const sections: string[] = [];
  for (let i = 0; i < sheetFiles.length; i++) {
    const sheetXml = entries.get(sheetFiles[i])?.toString('utf8');
    if (!sheetXml) continue;
    const sheetTitle = sheetNames[i] || `Sheet ${i + 1}`;
    const rows: string[] = [];
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
      const cells: string[] = [];
      const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
        const attrs = cellMatch[1];
        const inner = cellMatch[2];
        const refMatch = attrs.match(/\br="([^"]+)"/i);
        const typeMatch = attrs.match(/\bt="([^"]+)"/i);
        const cellType = typeMatch?.[1] || 'n';

        let value = '';
        if (cellType === 'inlineStr') {
          const tMatches = inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi);
          value = Array.from(tMatches, (m) => decodeXmlEntities(m[1])).join('');
        } else {
          const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
          const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
          if (cellType === 's') {
            const idx = Number.parseInt(rawVal, 10);
            value = Number.isFinite(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : rawVal;
          } else if (cellType === 'b') {
            value = rawVal === '1' ? 'TRUE' : 'FALSE';
          } else {
            value = rawVal;
          }
        }
        const trimmed = value.replace(/\s+/g, ' ').trim();
        if (trimmed) {
          cells.push(refMatch?.[1] ? `${refMatch[1]}: ${trimmed}` : trimmed);
        }
      }
      if (cells.length > 0) {
        rows.push(cells.join(' | '));
      }
    }
    if (rows.length > 0) {
      sections.push(`### ${sheetTitle}\n${rows.join('\n')}`);
    }
  }

  return sections.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
}

function parsePptx(zipBuffer: Buffer): string {
  const entries = extractZipEntries(
    zipBuffer,
    (name) =>
      /^ppt\/slides\/slide\d+\.xml$/i.test(name) ||
      /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(name)
  );

  const slideFiles = Array.from(entries.keys())
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)/i)?.[1] || 0);
      return na - nb;
    });

  const sections: string[] = [];
  for (const slidePath of slideFiles) {
    const slideNum = slidePath.match(/slide(\d+)/i)?.[1] || '?';
    const slideXml = entries.get(slidePath)?.toString('utf8');
    if (!slideXml) continue;
    const slideText = stripXmlTextRuns(slideXml, 'a:t', ['a:p']);

    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    const notesXml = entries.get(notesPath)?.toString('utf8');
    const notesText = notesXml ? stripXmlTextRuns(notesXml, 'a:t', ['a:p']) : '';

    if (slideText || notesText) {
      const block = [
        `### Slide ${slideNum}`,
        slideText || '(no body text)',
        notesText ? `Speaker Notes:\n${notesText}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      sections.push(block);
    }
  }

  return sections.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
}

export function isOfficeOpenXmlAttachment(mimeType: string, fileName?: string): boolean {
  if (OFFICE_MIMES.has(mimeType.toLowerCase())) return true;
  if (!fileName) return false;
  return /\.(docx|xlsx|pptx)$/i.test(fileName);
}

export function isTextCompatibleAttachment(mimeType: string, fileName?: string): boolean {
  const normalized = mimeType.toLowerCase();
  if (normalized.startsWith('text/') || TEXT_COMPATIBLE_MIMES.has(normalized)) {
    return true;
  }
  if (!fileName) return false;
  return /\.(txt|md|markdown|csv|json|xml|yaml|yml|py|js|ts|tsx|jsx|html|css|sql|sh)$/i.test(
    fileName
  );
}

export function extractAttachmentAsText(
  base64Data: string,
  mimeType: string,
  fileName?: string
): { kind: 'office' | 'text' | 'unsupported'; label: string; text: string } | null {
  const lowerName = (fileName || '').toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (isOfficeOpenXmlAttachment(lowerMime, lowerName)) {
    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64Data, 'base64');
    } catch {
      return {
        kind: 'office',
        label: fileName || 'document',
        text: '[Unable to decode base64 Office document payload]',
      };
    }

    let extracted = '';
    if (lowerMime.includes('wordprocessingml') || lowerName.endsWith('.docx')) {
      extracted = parseDocx(buffer);
      return {
        kind: 'office',
        label: fileName || 'document.docx',
        text: extracted
          ? `[Attached Word Document: ${fileName || 'document.docx'}]\n\n${extracted}`
          : `[Attached Word Document: ${fileName || 'document.docx'} — no readable text content extracted]`,
      };
    }
    if (lowerMime.includes('spreadsheetml') || lowerName.endsWith('.xlsx')) {
      extracted = parseXlsx(buffer);
      return {
        kind: 'office',
        label: fileName || 'spreadsheet.xlsx',
        text: extracted
          ? `[Attached Excel Workbook: ${fileName || 'spreadsheet.xlsx'}]\n\n${extracted}`
          : `[Attached Excel Workbook: ${fileName || 'spreadsheet.xlsx'} — no readable cell values extracted]`,
      };
    }
    if (lowerMime.includes('presentationml') || lowerName.endsWith('.pptx')) {
      extracted = parsePptx(buffer);
      return {
        kind: 'office',
        label: fileName || 'presentation.pptx',
        text: extracted
          ? `[Attached PowerPoint Presentation: ${fileName || 'presentation.pptx'}]\n\n${extracted}`
          : `[Attached PowerPoint Presentation: ${fileName || 'presentation.pptx'} — no readable slide text extracted]`,
      };
    }
  }

  if (/\.(doc|xls|ppt)$/i.test(lowerName) || [
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.ms-powerpoint',
  ].includes(lowerMime)) {
    return {
      kind: 'unsupported',
      label: fileName || 'legacy-office-file',
      text: `[Attached Legacy Office File: ${fileName || 'document'} (${mimeType}). Legacy binary .doc/.xls/.ppt files must be saved as .docx/.xlsx/.pptx or .pdf for full structural extraction.]`,
    };
  }

  if (isTextCompatibleAttachment(lowerMime, lowerName)) {
    try {
      const decoded = Buffer.from(base64Data, 'base64').toString('utf8').slice(0, MAX_EXTRACTED_CHARS);
      return {
        kind: 'text',
        label: fileName || mimeType,
        text: `[Attached File: ${fileName || mimeType}]\n\n${decoded}`,
      };
    } catch {
      return null;
    }
  }

  return null;
}

export type { ZipEntry };
