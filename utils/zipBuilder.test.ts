import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { buildZipArchive, computeCrc32, sanitizeExtensionServerUrl } from './zipBuilder';
import { buildExtensionBundleZip, collectExtensionBundleFiles } from './vscodeExtensionBundle';

test('computeCrc32 computes standard IEEE 802.3 CRC32', () => {
  const crc = computeCrc32(Buffer.from('123456789', 'utf8'));
  assert.equal(crc, 0xcbf43926);
});

test('buildZipArchive produces valid local headers, central directory, and EOCD', () => {
  const zip = buildZipArchive([
    { path: 'wesai-vscode-extension/README.md', content: '# WesAI\nHello VS Code!' },
    { path: 'wesai-vscode-extension/src/extension.ts', content: 'export function activate() {}' },
  ]);

  // Starts with PK local header signature
  assert.equal(zip.readUInt32LE(0), 0x04034b50);

  // Ends with 22-byte End of Central Directory record
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocdOffset + 8), 2);
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 2);

  const cdOffset = zip.readUInt32LE(eocdOffset + 16);
  assert.equal(zip.readUInt32LE(cdOffset), 0x02014b50);

  // Check first entry filename & CRC
  const firstNameLen = zip.readUInt16LE(26);
  const firstName = zip.subarray(30, 30 + firstNameLen).toString('utf8');
  assert.equal(firstName, 'wesai-vscode-extension/README.md');

  const firstDataLen = zip.readUInt32LE(18);
  const firstData = zip.subarray(30 + firstNameLen, 30 + firstNameLen + firstDataLen);
  assert.equal(firstData.toString('utf8'), '# WesAI\nHello VS Code!');
  assert.equal(zip.readUInt32LE(14), computeCrc32(firstData));
});

test('buildZipArchive strips unsafe traversal segments from entry paths', () => {
  const zip = buildZipArchive([
    { path: '../../evil/./file.txt', content: 'safe' },
  ]);
  const nameLen = zip.readUInt16LE(26);
  const entryName = zip.subarray(30, 30 + nameLen).toString('utf8');
  assert.equal(entryName, 'evil/file.txt');
});

test('sanitizeExtensionServerUrl keeps valid http/https origins and rejects unsafe schemes', () => {
  assert.equal(
    sanitizeExtensionServerUrl('https://wesai.example.com/some/path?foo=1#bar'),
    'https://wesai.example.com'
  );
  assert.equal(
    sanitizeExtensionServerUrl('http://localhost:3000/'),
    'http://localhost:3000'
  );
  assert.equal(
    sanitizeExtensionServerUrl('javascript:alert(1)', 'https://fallback.test'),
    'https://fallback.test'
  );
  assert.equal(
    sanitizeExtensionServerUrl('not a url', 'https://fallback.test'),
    'https://fallback.test'
  );
});

test('collectExtensionBundleFiles and buildExtensionBundleZip inject active server URL cleanly', () => {
  const rootDir = path.resolve(process.cwd());
  const customUrl = 'https://custom-wesai.example.com/workspace';
  const bundle = collectExtensionBundleFiles(rootDir, customUrl);

  assert.equal(bundle.serverUrl, 'https://custom-wesai.example.com');
  const pkgFile = bundle.files.find((f) => f.relativePath === 'package.json');
  assert.ok(pkgFile, 'package.json must exist in extension bundle');

  const pkgJson = JSON.parse(pkgFile.content);
  assert.equal(
    pkgJson.contributes.configuration.properties['wesai.serverUrl'].default,
    'https://custom-wesai.example.com'
  );

  const built = buildExtensionBundleZip(rootDir, customUrl);
  assert.equal(built.fileCount, bundle.files.length);
  assert.equal(built.archive.readUInt32LE(0), 0x04034b50);
  const eocdOffset = built.archive.length - 22;
  assert.equal(built.archive.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(built.archive.readUInt16LE(eocdOffset + 8), built.fileCount);
});

