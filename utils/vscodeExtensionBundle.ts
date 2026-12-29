import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buildZipArchive, sanitizeExtensionServerUrl } from './zipBuilder';

export interface ExtensionBundleFile {
  relativePath: string;
  content: string;
  bytes: number;
}

const IGNORED_DIRS = new Set(['node_modules', 'out', '.git', '.vscode-test']);

function walkDirectory(dirPath: string, prefix = ''): Array<{ relativePath: string; fullPath: string }> {
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const collected: Array<{ relativePath: string; fullPath: string }> = [];

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collected.push(...walkDirectory(full, rel));
    } else if (entry.isFile()) {
      collected.push({ relativePath: rel, fullPath: full });
    }
  }
  return collected;
}

export function collectExtensionBundleFiles(
  projectRootDir: string,
  serverUrl?: string
): { serverUrl: string; files: ExtensionBundleFile[] } {
  const extDir = path.join(projectRootDir, 'vscode-extension');
  if (!existsSync(extDir)) {
    throw new Error('VS Code extension starter directory not found.');
  }

  const resolvedServerUrl = sanitizeExtensionServerUrl(serverUrl);
  const rawEntries = walkDirectory(extDir);

  const files: ExtensionBundleFile[] = rawEntries.map(({ relativePath, fullPath }) => {
    let content = readFileSync(fullPath, 'utf8');
    if (relativePath === 'package.json') {
      try {
        const parsed = JSON.parse(content) as {
          contributes?: {
            configuration?: {
              properties?: {
                'wesai.serverUrl'?: { default?: string };
              };
            };
          };
        };
        const serverUrlProp = parsed?.contributes?.configuration?.properties?.['wesai.serverUrl'];
        if (serverUrlProp) {
          serverUrlProp.default = resolvedServerUrl;
        }
        content = `${JSON.stringify(parsed, null, 2)}\n`;
      } catch {
        // Keep original package.json text if parsing fails unexpectedly
      }
    }
    return {
      relativePath,
      content,
      bytes: Buffer.byteLength(content, 'utf8'),
    };
  });

  return { serverUrl: resolvedServerUrl, files };
}

export function buildExtensionBundleZip(
  projectRootDir: string,
  serverUrl?: string
): { serverUrl: string; archive: Buffer; fileCount: number } {
  const bundle = collectExtensionBundleFiles(projectRootDir, serverUrl);
  const archive = buildZipArchive(
    bundle.files.map((file) => ({
      path: `wesai-vscode-extension/${file.relativePath}`,
      content: file.content,
    }))
  );

  return {
    serverUrl: bundle.serverUrl,
    archive,
    fileCount: bundle.files.length,
  };
}
