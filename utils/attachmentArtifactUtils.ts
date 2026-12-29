import type { Attachment } from '../types';
import type { ArtifactItem, ArtifactKind } from '../contexts/ArtifactContext';
import { getExtensionMeta, sanitizeArtifactBaseName } from './artifactFileUtils';

const MAX_EXTRACTED_CHARS = 180_000;

export interface AttachmentArtifactConversionOptions {
  idPrefix?: string;
  sessionId?: string;
  sessionTitle?: string;
  messageId?: string;
  timestamp?: number;
  editMode?: boolean;
}

export interface AttachmentArtifactCapability {
  supported: boolean;
  isPdf: boolean;
  isOfficeBinary: boolean;
  isSpreadsheet: boolean;
  actionLabel: string;
}

function getLowerExtension(fileName?: string | null): string {
  const name = (fileName || '').trim().toLowerCase();
  const lastDot = name.lastIndexOf('.');
  if (lastDot < 0 || lastDot >= name.length - 1) return '';
  return name.slice(lastDot + 1);
}

function replaceFileExtension(fileName: string, nextExt: string): string {
  const trimmed = fileName.trim();
  const cleanExt = nextExt.replace(/^\.+/, '');
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot > 0 && lastDot < trimmed.length - 1) {
    return `${trimmed.slice(0, lastDot)}.${cleanExt}`;
  }
  const base = sanitizeArtifactBaseName(trimmed) || 'document';
  return `${base}.${cleanExt}`;
}

export function getAttachmentArtifactCapability(att: Pick<Attachment, 'mimeType' | 'fileName'>): AttachmentArtifactCapability {
  const mime = (att.mimeType || '').toLowerCase();
  const ext = getLowerExtension(att.fileName);

  const isSvg = mime === 'image/svg+xml' || ext === 'svg';
  if (!isSvg && (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/'))) {
    return {
      supported: false,
      isPdf: false,
      isOfficeBinary: false,
      isSpreadsheet: false,
      actionLabel: 'Preview',
    };
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    return {
      supported: true,
      isPdf: true,
      isOfficeBinary: false,
      isSpreadsheet: false,
      actionLabel: 'Preview PDF',
    };
  }

  if (
    mime.includes('spreadsheetml') ||
    mime.includes('ms-excel') ||
    mime.includes('csv') ||
    ext === 'csv' ||
    ext === 'tsv' ||
    ext === 'xlsx' ||
    ext === 'xls'
  ) {
    return {
      supported: true,
      isPdf: false,
      isOfficeBinary: ext === 'xlsx' || ext === 'xls' || mime.includes('spreadsheetml') || mime.includes('ms-excel'),
      isSpreadsheet: true,
      actionLabel: 'Open & Edit Sheet',
    };
  }

  if (
    mime.includes('wordprocessingml') ||
    mime.includes('msword') ||
    mime.includes('presentationml') ||
    mime.includes('ms-powerpoint') ||
    ext === 'docx' ||
    ext === 'doc' ||
    ext === 'pptx' ||
    ext === 'ppt'
  ) {
    return {
      supported: true,
      isPdf: false,
      isOfficeBinary: true,
      isSpreadsheet: false,
      actionLabel: 'Open & Edit Doc',
    };
  }

  if (ext === 'html' || ext === 'htm' || mime === 'text/html') {
    return {
      supported: true,
      isPdf: false,
      isOfficeBinary: false,
      isSpreadsheet: false,
      actionLabel: 'Open & Edit HTML',
    };
  }

  if (ext === 'svg' || mime === 'image/svg+xml') {
    return {
      supported: true,
      isPdf: false,
      isOfficeBinary: false,
      isSpreadsheet: false,
      actionLabel: 'Open & Edit SVG',
    };
  }

  if (ext === 'md' || ext === 'markdown' || ext === 'txt' || mime === 'text/markdown' || mime === 'text/plain') {
    return {
      supported: true,
      isPdf: false,
      isOfficeBinary: false,
      isSpreadsheet: false,
      actionLabel: 'Open & Edit Doc',
    };
  }

  // Fallback: treat remaining non-media files (JSON, code, YAML, XML, SQL, etc.) as editable artifacts
  return {
    supported: true,
    isPdf: false,
    isOfficeBinary: false,
    isSpreadsheet: false,
    actionLabel: 'Open & Edit',
  };
}

export function decodeBase64ToBytes(rawBase64: string): Uint8Array {
  const clean = rawBase64.includes(',') ? rawBase64.split(',').slice(1).join(',') : rawBase64;
  const normalized = clean.replace(/\s+/g, '');
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  // Node / SSR fallback
  return new Uint8Array(Buffer.from(normalized, 'base64'));
}

export function decodeBytesToUtf8(bytes: Uint8Array): string {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

async function inflateRawDeflate(slice: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser decompression stream is unavailable.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(slice.byteLength);
  copy.set(slice);
  await writer.write(copy);
  await writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

export async function extractZipEntriesBrowser(
  zipBytes: Uint8Array,
  wantedPredicate: (entryName: string) => boolean
): Promise<Map<string, Uint8Array>> {
  const result = new Map<string, Uint8Array>();
  if (zipBytes.length < 22) return result;

  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const minOffset = Math.max(0, zipBytes.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return result;

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  if (centralDirOffset >= zipBytes.length) return result;

  const decoder = new TextDecoder('utf-8', { fatal: false });
  let offset = centralDirOffset;

  for (let idx = 0; idx < totalEntries && offset + 46 <= zipBytes.length; idx++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;

    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const nameEnd = offset + 46 + fileNameLen;
    if (nameEnd > zipBytes.length) break;
    const entryName = decoder.decode(zipBytes.subarray(offset + 46, nameEnd));
    offset = nameEnd + extraLen + commentLen;

    if (!wantedPredicate(entryName)) continue;
    if (localHeaderOffset + 30 > zipBytes.length) continue;
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataStart < 0 || dataEnd > zipBytes.length) continue;

    const slice = zipBytes.subarray(dataStart, dataEnd);
    try {
      if (compressionMethod === 0) {
        result.set(entryName, new Uint8Array(slice));
      } else if (compressionMethod === 8) {
        const inflated = await inflateRawDeflate(slice);
        result.set(entryName, inflated);
      }
    } catch {
      // Skip malformed zip entry
    }
  }

  return result;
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

export function excelColRefToIndex(cellRef: string): number {
  const lettersMatch = cellRef.match(/^([A-Za-z]+)/);
  if (!lettersMatch) return -1;
  const letters = lettersMatch[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

export function escapeCsvCell(value: string): string {
  const text = String(value ?? '');
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function serializeRowsToCsv(rows: string[][]): string {
  if (rows.length === 0) return '';
  const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (maxCols === 0) return '';
  return rows
    .map((row) => {
      const padded = Array.from({ length: maxCols }, (_, idx) => escapeCsvCell(row[idx] ?? ''));
      return padded.join(',');
    })
    .join('\n');
}

function escapeMarkdownTableCell(value: string): string {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function rowsToMarkdownTable(rows: string[][]): string {
  if (rows.length === 0) return '';
  const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (maxCols === 0) return '';
  const headers = Array.from({ length: maxCols }, (_, idx) => {
    const val = escapeMarkdownTableCell(rows[0][idx] ?? '');
    return val || `Column ${idx + 1}`;
  });
  const separator = Array.from({ length: maxCols }, () => '---');
  const bodyRows = rows.slice(1).map((row) =>
    Array.from({ length: maxCols }, (_, idx) => escapeMarkdownTableCell(row[idx] ?? ''))
  );
  return [
    `| ${headers.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...bodyRows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

function parseSharedStringsXml(xml: string | undefined): string[] {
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

function parseWorkbookSheetNamesXml(xml: string | undefined): string[] {
  if (!xml) return [];
  const names: string[] = [];
  const sheetRegex = /<sheet\b[^>]*\bname="([^"]+)"[^>]*\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = sheetRegex.exec(xml)) !== null) {
    names.push(decodeXmlEntities(match[1]));
  }
  return names;
}

export async function parseXlsxToEditableContent(
  zipBytes: Uint8Array,
  originalFileName: string
): Promise<{
  kind: 'csv' | 'markdown';
  language: string;
  fileName: string;
  content: string;
  sheetCount: number;
}> {
  const entries = await extractZipEntriesBrowser(
    zipBytes,
    (name) =>
      name === 'xl/sharedStrings.xml' ||
      name === 'xl/workbook.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(name)
  );

  const sharedStringsXml = entries.get('xl/sharedStrings.xml');
  const workbookXml = entries.get('xl/workbook.xml');
  const sharedStrings = parseSharedStringsXml(
    sharedStringsXml ? decodeBytesToUtf8(sharedStringsXml) : undefined
  );
  const sheetNames = parseWorkbookSheetNamesXml(
    workbookXml ? decodeBytesToUtf8(workbookXml) : undefined
  );

  const sheetFiles = Array.from(entries.keys())
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/sheet(\d+)/i)?.[1] || 0);
      const nb = Number(b.match(/sheet(\d+)/i)?.[1] || 0);
      return na - nb;
    });

  const parsedSheets: Array<{ name: string; rows: string[][] }> = [];

  for (let i = 0; i < sheetFiles.length; i++) {
    const rawBytes = entries.get(sheetFiles[i]);
    if (!rawBytes) continue;
    const sheetXml = decodeBytesToUtf8(rawBytes);
    const sheetTitle = sheetNames[i] || `Sheet ${i + 1}`;
    const rows: string[][] = [];
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
    let rowMatch: RegExpExecArray | null;

    while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
      const rowCells: string[] = [];
      let fallbackColIdx = 0;
      const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
      let cellMatch: RegExpExecArray | null;

      while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
        const attrs = cellMatch[1];
        const inner = cellMatch[2];
        const refMatch = attrs.match(/\br="([^"]+)"/i);
        const typeMatch = attrs.match(/\bt="([^"]+)"/i);
        const cellType = typeMatch?.[1] || 'n';

        const parsedCol = refMatch?.[1] ? excelColRefToIndex(refMatch[1]) : -1;
        const targetCol = parsedCol >= 0 ? parsedCol : fallbackColIdx;
        fallbackColIdx = targetCol + 1;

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
          } else if (rawVal) {
            value = rawVal;
          } else {
            const fMatch = inner.match(/<f\b[^>]*>([\s\S]*?)<\/f>/i);
            if (fMatch) {
              value = `=${decodeXmlEntities(fMatch[1])}`;
            }
          }
        }

        while (rowCells.length <= targetCol) {
          rowCells.push('');
        }
        rowCells[targetCol] = value.replace(/\r?\n/g, ' ').trim();
      }

      if (rowCells.some((c) => c.length > 0)) {
        // Trim trailing empty cells per row; serializeRowsToCsv aligns widths cleanly
        while (rowCells.length > 0 && rowCells[rowCells.length - 1] === '') {
          rowCells.pop();
        }
        rows.push(rowCells);
      }
    }

    if (rows.length > 0) {
      parsedSheets.push({ name: sheetTitle, rows });
    }
  }

  if (parsedSheets.length === 0) {
    return {
      kind: 'csv',
      language: 'csv',
      fileName: replaceFileExtension(originalFileName, 'csv'),
      content: 'Column 1,Column 2\n',
      sheetCount: 0,
    };
  }

  if (parsedSheets.length === 1) {
    return {
      kind: 'csv',
      language: 'csv',
      fileName: replaceFileExtension(originalFileName, 'csv'),
      content: serializeRowsToCsv(parsedSheets[0].rows).slice(0, MAX_EXTRACTED_CHARS),
      sheetCount: 1,
    };
  }

  const sections = parsedSheets.map(
    (sheet) => `## ${sheet.name}\n\n${rowsToMarkdownTable(sheet.rows)}`
  );
  return {
    kind: 'markdown',
    language: 'markdown',
    fileName: replaceFileExtension(originalFileName, 'md'),
    content: `# ${originalFileName}\n\n${sections.join('\n\n')}`.slice(0, MAX_EXTRACTED_CHARS),
    sheetCount: parsedSheets.length,
  };
}

function extractParagraphTextFromWordXml(paragraphXml: string): string {
  const withBreaks = paragraphXml
    .replace(/<w:tab\b[^>]*\/>/gi, '\t')
    .replace(/<w:br\b[^>]*\/>/gi, '\n')
    .replace(/<w:cr\b[^>]*\/>/gi, '\n');

  const parts: string[] = [];
  const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi;
  let match: RegExpExecArray | null;
  while ((match = tRegex.exec(withBreaks)) !== null) {
    parts.push(decodeXmlEntities(match[1]));
  }
  const text = parts.join('').replace(/[ \t]+/g, ' ').trim();
  if (!text) return '';

  const styleMatch = paragraphXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
  const style = (styleMatch?.[1] || '').toLowerCase();
  if (style === 'title' || style === 'heading1' || style === 'heading 1') {
    return `# ${text}`;
  }
  if (style === 'subtitle' || style === 'heading2' || style === 'heading 2') {
    return `## ${text}`;
  }
  if (style === 'heading3' || style === 'heading 3') {
    return `### ${text}`;
  }
  if (style === 'heading4' || style === 'heading 4') {
    return `#### ${text}`;
  }

  if (/<w:numPr\b/i.test(paragraphXml)) {
    return `- ${text}`;
  }

  return text;
}

function extractTableFromWordXml(tableXml: string): string {
  const rows: string[][] = [];
  const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRegex.exec(tableXml)) !== null) {
    const row: string[] = [];
    const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/gi;
    let tcMatch: RegExpExecArray | null;
    while ((tcMatch = tcRegex.exec(trMatch[1])) !== null) {
      const cellLines: string[] = [];
      const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
      let pMatch: RegExpExecArray | null;
      while ((pMatch = pRegex.exec(tcMatch[1])) !== null) {
        const line = extractParagraphTextFromWordXml(pMatch[1]).replace(/^#+\s+|^- /, '').trim();
        if (line) cellLines.push(line);
      }
      row.push(cellLines.join(' '));
    }
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }
  return rowsToMarkdownTable(rows);
}

export async function parseDocxToMarkdown(zipBytes: Uint8Array, originalFileName: string): Promise<string> {
  const entries = await extractZipEntriesBrowser(
    zipBytes,
    (name) => name === 'word/document.xml' || /^word\/(header|footer)\d+\.xml$/i.test(name)
  );
  const docBytes = entries.get('word/document.xml');
  if (!docBytes) {
    return `# ${originalFileName}\n\n(No readable document content found.)`;
  }

  const docXml = decodeBytesToUtf8(docBytes);
  const blocks: string[] = [];

  // Process top-level tables and paragraphs in document order by masking tables first
  let cursor = 0;
  const tblRegex = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/gi;
  let tblMatch: RegExpExecArray | null;

  const pushParagraphsFromSlice = (slice: string) => {
    const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pRegex.exec(slice)) !== null) {
      const line = extractParagraphTextFromWordXml(pMatch[1]);
      if (line) blocks.push(line);
    }
  };

  while ((tblMatch = tblRegex.exec(docXml)) !== null) {
    if (tblMatch.index > cursor) {
      pushParagraphsFromSlice(docXml.slice(cursor, tblMatch.index));
    }
    const tableMd = extractTableFromWordXml(tblMatch[0]);
    if (tableMd) blocks.push(tableMd);
    cursor = tblMatch.index + tblMatch[0].length;
  }

  if (cursor < docXml.length) {
    pushParagraphsFromSlice(docXml.slice(cursor));
  }

  const extraNames = Array.from(entries.keys())
    .filter((k) => k !== 'word/document.xml')
    .sort();
  for (const name of extraNames) {
    const bytes = entries.get(name);
    if (!bytes) continue;
    const xml = decodeBytesToUtf8(bytes);
    const extraLines: string[] = [];
    const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pRegex.exec(xml)) !== null) {
      const line = extractParagraphTextFromWordXml(pMatch[1]);
      if (line) extraLines.push(line);
    }
    if (extraLines.length > 0) {
      blocks.push(`---\n\n${extraLines.join('\n\n')}`);
    }
  }

  const content = blocks.join('\n\n').trim();
  return (content || `# ${originalFileName}\n\n`).slice(0, MAX_EXTRACTED_CHARS);
}

function stripDrawingMlParagraphs(xml: string): string {
  const lines: string[] = [];
  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(xml)) !== null) {
    const parts: string[] = [];
    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(pMatch[1])) !== null) {
      parts.push(decodeXmlEntities(tMatch[1]));
    }
    const line = parts.join('').replace(/[ \t]+/g, ' ').trim();
    if (line) lines.push(line);
  }
  return lines.join('\n\n');
}

export async function parsePptxToMarkdown(zipBytes: Uint8Array, originalFileName: string): Promise<string> {
  const entries = await extractZipEntriesBrowser(
    zipBytes,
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
    const slideBytes = entries.get(slidePath);
    if (!slideBytes) continue;
    const slideText = stripDrawingMlParagraphs(decodeBytesToUtf8(slideBytes));
    const notesBytes = entries.get(`ppt/notesSlides/notesSlide${slideNum}.xml`);
    const notesText = notesBytes ? stripDrawingMlParagraphs(decodeBytesToUtf8(notesBytes)) : '';

    if (slideText || notesText) {
      const block = [
        `## Slide ${slideNum}`,
        slideText || '*(No body text)*',
        notesText ? `> **Speaker Notes:** ${notesText.replace(/\n+/g, ' ')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      sections.push(block);
    }
  }

  if (sections.length === 0) {
    return `# ${originalFileName}\n\n(No readable slide text extracted.)`;
  }
  return `# ${originalFileName}\n\n${sections.join('\n\n---\n\n')}`.slice(0, MAX_EXTRACTED_CHARS);
}

export function tsvToCsv(tsvText: string): string {
  const rows = tsvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line, idx, arr) => idx < arr.length - 1 || line.length > 0)
    .map((line) => line.split('\t'));
  return serializeRowsToCsv(rows);
}

function extractLegacyBinaryReadableLines(bytes: Uint8Array): string {
  const text = new TextDecoder('latin1').decode(bytes);
  const runs = text.match(/[\x20-\x7e]{6,}/g) || [];
  const filtered = runs
    .map((r) => r.trim())
    .filter((r) => /[a-zA-Z0-9]{3,}/.test(r) && !/^(Microsoft|Root Entry|WordDocument|Workbook|SummaryInformation)/i.test(r));
  return Array.from(new Set(filtered)).slice(0, 120).join('\n\n');
}

/**
 * Converts any uploaded Chat attachment (CSV, Excel, Word, PPT, PDF, Markdown, HTML, SVG, JSON, Code, Text)
 * into an ArtifactItem ready to preview and edit inside ArtifactPanel.
 */
export async function convertAttachmentToArtifact(
  att: Attachment,
  options: AttachmentArtifactConversionOptions = {}
): Promise<ArtifactItem | null> {
  if (!att?.data) return null;

  const mime = (att.mimeType || '').toLowerCase();
  const originalName = (att.fileName || '').trim() || 'document';
  const ext = getLowerExtension(originalName);
  const baseId = options.idPrefix || `att:${originalName}:${att.data.length}`;

  const isSvg = mime === 'image/svg+xml' || ext === 'svg';
  if (!isSvg && (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/'))) {
    return null;
  }

  // 1. PDF
  if (mime === 'application/pdf' || ext === 'pdf') {
    return {
      id: `${baseId}:pdf`,
      title: originalName || 'PDF Document',
      language: 'pdf',
      kind: 'pdf',
      content: att.data.startsWith('data:') ? att.data : `data:application/pdf;base64,${att.data}`,
      fileName: originalName.endsWith('.pdf') ? originalName : `${originalName}.pdf`,
      initialView: 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  const bytes = decodeBase64ToBytes(att.data);

  // 2. Excel (.xlsx)
  if (mime.includes('spreadsheetml') || ext === 'xlsx') {
    const parsed = await parseXlsxToEditableContent(bytes, originalName);
    return {
      id: `${baseId}:xlsx`,
      title: originalName,
      language: parsed.language,
      kind: parsed.kind,
      content: parsed.content,
      fileName: parsed.fileName,
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  // 3. Word (.docx)
  if (mime.includes('wordprocessingml') || ext === 'docx') {
    const md = await parseDocxToMarkdown(bytes, originalName);
    return {
      id: `${baseId}:docx`,
      title: originalName,
      language: 'markdown',
      kind: 'markdown',
      content: md,
      fileName: replaceFileExtension(originalName, 'md'),
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  // 4. PowerPoint (.pptx)
  if (mime.includes('presentationml') || ext === 'pptx') {
    const md = await parsePptxToMarkdown(bytes, originalName);
    return {
      id: `${baseId}:pptx`,
      title: originalName,
      language: 'markdown',
      kind: 'markdown',
      content: md,
      fileName: replaceFileExtension(originalName, 'md'),
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  // 5. Legacy binary Office (.doc, .xls, .ppt)
  if (
    ext === 'doc' ||
    ext === 'xls' ||
    ext === 'ppt' ||
    mime === 'application/msword' ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.ms-powerpoint'
  ) {
    const decoded = decodeBytesToUtf8(bytes);
    const looksTextTable = ext === 'xls' && decoded.includes('\t') && !decoded.includes('\uFFFD');
    if (looksTextTable) {
      return {
        id: `${baseId}:xls-tsv`,
        title: originalName,
        language: 'csv',
        kind: 'csv',
        content: tsvToCsv(decoded).slice(0, MAX_EXTRACTED_CHARS),
        fileName: replaceFileExtension(originalName, 'csv'),
        initialView: options.editMode ? 'code' : 'preview',
        sessionId: options.sessionId,
        sessionTitle: options.sessionTitle,
        messageId: options.messageId,
        timestamp: options.timestamp ?? Date.now(),
      };
    }

    const readable = extractLegacyBinaryReadableLines(bytes);
    const md = [
      `# ${originalName}`,
      readable
        ? readable
        : `Legacy binary \`.${ext || 'office'}\` files store proprietary binary streams. Re-save as \`.docx\`, \`.xlsx\`, \`.csv\`, or \`.md\` for full structured formatting, or edit your working notes below.`,
    ].join('\n\n');

    return {
      id: `${baseId}:legacy`,
      title: originalName,
      language: 'markdown',
      kind: 'markdown',
      content: md.slice(0, MAX_EXTRACTED_CHARS),
      fileName: replaceFileExtension(originalName, 'md'),
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  // 6. Plain-text / structured formats (.csv, .tsv, .md, .txt, .html, .svg, .json, code)
  const textContent = decodeBytesToUtf8(bytes).slice(0, MAX_EXTRACTED_CHARS);

  if (ext === 'csv' || mime === 'text/csv' || mime === 'application/csv') {
    return {
      id: `${baseId}:csv`,
      title: originalName,
      language: 'csv',
      kind: 'csv',
      content: textContent,
      fileName: originalName.toLowerCase().endsWith('.csv') ? originalName : replaceFileExtension(originalName, 'csv'),
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  if (ext === 'tsv' || mime === 'text/tab-separated-values') {
    return {
      id: `${baseId}:tsv`,
      title: originalName,
      language: 'csv',
      kind: 'csv',
      content: tsvToCsv(textContent),
      fileName: replaceFileExtension(originalName, 'csv'),
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  if (ext === 'html' || ext === 'htm' || mime === 'text/html') {
    return {
      id: `${baseId}:html`,
      title: originalName,
      language: 'html',
      kind: 'html',
      content: textContent,
      fileName: originalName,
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  if (ext === 'svg' || mime === 'image/svg+xml') {
    return {
      id: `${baseId}:svg`,
      title: originalName,
      language: 'svg',
      kind: 'svg',
      content: textContent,
      fileName: originalName,
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  if (ext === 'md' || ext === 'markdown' || mime === 'text/markdown') {
    return {
      id: `${baseId}:md`,
      title: originalName,
      language: 'markdown',
      kind: 'markdown',
      content: textContent,
      fileName: originalName,
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  if (ext === 'txt' || ext === 'text' || ext === 'log' || mime === 'text/plain') {
    // Open .txt documents as editable markdown docs while preserving original .txt filename
    return {
      id: `${baseId}:txt`,
      title: originalName,
      language: 'text',
      kind: 'markdown',
      content: textContent,
      fileName: originalName,
      initialView: options.editMode ? 'code' : 'preview',
      sessionId: options.sessionId,
      sessionTitle: options.sessionTitle,
      messageId: options.messageId,
      timestamp: options.timestamp ?? Date.now(),
    };
  }

  const extMeta = ext ? getExtensionMeta(ext) : null;
  const resolvedKind: ArtifactKind = extMeta?.kind || 'code';
  const resolvedLang = extMeta?.language || (mime.includes('json') ? 'json' : ext || 'text');

  return {
    id: `${baseId}:${resolvedLang}`,
    title: originalName,
    language: resolvedLang,
    kind: resolvedKind,
    content: textContent,
    fileName: originalName,
    initialView: options.editMode ? 'code' : resolvedKind === 'code' ? 'code' : 'preview',
    sessionId: options.sessionId,
    sessionTitle: options.sessionTitle,
    messageId: options.messageId,
    timestamp: options.timestamp ?? Date.now(),
  };
}
