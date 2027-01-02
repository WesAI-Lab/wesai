import * as path from 'node:path';
import * as vscode from 'vscode';
import { matchExcludedContextFile } from './contextFilter';
import { buildManifestScaffoldPlan } from './manifestScaffold';
import { resolveSnippetDiffReplacement } from './pendingChanges';

export const WESAI_PREVIEW_SCHEME = 'wesai-preview';

const previewContents = new Map<string, string>();
let previewSeq = 0;

class WesAIPreviewContentProvider implements vscode.TextDocumentContentProvider {
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  public readonly onDidChange = this.emitter.event;

  public provideTextDocumentContent(uri: vscode.Uri): string {
    return previewContents.get(uri.toString()) ?? '';
  }

  public setContent(uri: vscode.Uri, content: string): void {
    previewContents.set(uri.toString(), content);
    this.emitter.fire(uri);
  }
}

const previewProvider = new WesAIPreviewContentProvider();
let providerRegistered = false;

export function registerDiffPreviewProvider(context: vscode.ExtensionContext): void {
  if (providerRegistered) return;
  providerRegistered = true;
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(WESAI_PREVIEW_SCHEME, previewProvider)
  );
}

function makePreviewUri(labelPath: string, content: string, tag: string): vscode.Uri {
  previewSeq += 1;
  const safeName = path.basename(labelPath || 'file.txt').replace(/[^a-zA-Z0-9._-]/g, '_');
  const uri = vscode.Uri.from({
    scheme: WESAI_PREVIEW_SCHEME,
    path: `/${previewSeq}-${tag}-${safeName}`,
  });
  previewProvider.setContent(uri, content);
  return uri;
}

export interface PendingFileChange {
  relPath: string;
  targetUri: vscode.Uri;
  exists: boolean;
  originalContent: string;
  proposedContent: string;
  addedLines: number;
  removedLines: number;
}

const previewUrisByPath = new Map<string, vscode.Uri[]>();

function trackPreviewUri(displayPath: string, uri: vscode.Uri): void {
  const existing = previewUrisByPath.get(displayPath) ?? [];
  existing.push(uri);
  previewUrisByPath.set(displayPath, existing.slice(-6));
}

export async function closePreviewTabsForPath(displayPath: string): Promise<void> {
  const tracked = previewUrisByPath.get(displayPath);
  previewUrisByPath.delete(displayPath);
  if (!tracked || tracked.length === 0) return;

  const trackedSet = new Set(tracked.map((u) => u.toString()));
  const tabsToClose: vscode.Tab[] = [];
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      if (tab.input instanceof vscode.TabInputTextDiff) {
        if (
          trackedSet.has(tab.input.original.toString()) ||
          trackedSet.has(tab.input.modified.toString())
        ) {
          tabsToClose.push(tab);
        }
      } else if (tab.input instanceof vscode.TabInputText) {
        if (trackedSet.has(tab.input.uri.toString())) {
          tabsToClose.push(tab);
        }
      }
    }
  }
  if (tabsToClose.length > 0) {
    try {
      await vscode.window.tabGroups.close(tabsToClose, true);
    } catch {
      // Closing stale diff tabs is best-effort
    }
  }
}

export async function openDiffPreviewForContent(params: {
  targetUri: vscode.Uri;
  displayPath: string;
  exists: boolean;
  proposedContent: string;
  title?: string;
  preserveFocus?: boolean;
}): Promise<void> {
  const leftUri = params.exists
    ? params.targetUri
    : makePreviewUri(params.displayPath, '', 'empty');
  const rightUri = makePreviewUri(params.displayPath, params.proposedContent, 'proposed');
  if (!params.exists) {
    trackPreviewUri(params.displayPath, leftUri);
  }
  trackPreviewUri(params.displayPath, rightUri);

  const diffTitle =
    params.title ||
    (params.exists
      ? `WesAI Diff: ${params.displayPath}`
      : `WesAI New File: ${params.displayPath}`);

  await vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, diffTitle, {
    preview: true,
    preserveFocus: Boolean(params.preserveFocus),
  });
}

export async function applyPendingFileChangeToDisk(
  change: PendingFileChange,
  options: { focusEditor?: boolean } = {}
): Promise<{ applied: boolean; reason: string; created: boolean }> {
  const parentDir = vscode.Uri.file(path.dirname(change.targetUri.fsPath));
  await vscode.workspace.fs.createDirectory(parentDir);

  if (!change.exists) {
    const edit = new vscode.WorkspaceEdit();
    edit.createFile(change.targetUri, { ignoreIfExists: true });
    edit.insert(change.targetUri, new vscode.Position(0, 0), change.proposedContent);
    const ok = await vscode.workspace.applyEdit(edit);
    if (!ok) {
      return { applied: false, reason: 'VS Code could not apply file creation.', created: false };
    }
    const doc = await vscode.workspace.openTextDocument(change.targetUri);
    await doc.save();
    await closePreviewTabsForPath(change.relPath);
    if (options.focusEditor !== false) {
      await vscode.window.showTextDocument(doc, { preview: false });
    }
    return { applied: true, reason: `Created ${change.relPath}`, created: true };
  }

  const doc = await vscode.workspace.openTextDocument(change.targetUri);
  const fullRange = new vscode.Range(
    doc.positionAt(0),
    doc.positionAt(doc.getText().length || change.originalContent.length)
  );
  const edit = new vscode.WorkspaceEdit();
  edit.replace(change.targetUri, fullRange, change.proposedContent);
  const ok = await vscode.workspace.applyEdit(edit);
  if (!ok) {
    return { applied: false, reason: 'VS Code could not apply workspace edit.', created: false };
  }
  await doc.save();
  await closePreviewTabsForPath(change.relPath);
  if (options.focusEditor !== false) {
    await vscode.window.showTextDocument(doc, { preview: false });
  }
  return { applied: true, reason: `Updated ${change.relPath}`, created: false };
}

export async function previewAndApplyFileEdit(params: {
  targetUri: vscode.Uri;
  displayPath: string;
  proposedContent: string;
  title?: string;
}): Promise<{ applied: boolean; reason: string; created: boolean }> {
  let exists = false;
  let originalContent = '';
  try {
    const raw = await vscode.workspace.fs.readFile(params.targetUri);
    exists = true;
    originalContent = Buffer.from(raw).toString('utf8');
  } catch {
    exists = false;
  }

  await openDiffPreviewForContent({
    targetUri: params.targetUri,
    displayPath: params.displayPath,
    exists,
    proposedContent: params.proposedContent,
    title: params.title,
    preserveFocus: false,
  });

  const action = await vscode.window.showInformationMessage(
    exists
      ? `Review the diff and apply WesAI changes to "${params.displayPath}"?`
      : `Review the diff and create new file "${params.displayPath}" from WesAI?`,
    exists ? 'Apply Changes' : 'Create File',
    'Reject'
  );

  if (action !== 'Apply Changes' && action !== 'Create File') {
    await closePreviewTabsForPath(params.displayPath);
    return { applied: false, reason: 'User rejected the proposed edit.', created: false };
  }

  return applyPendingFileChangeToDisk({
    relPath: params.displayPath,
    targetUri: params.targetUri,
    exists,
    originalContent,
    proposedContent: params.proposedContent,
    addedLines: 0,
    removedLines: 0,
  });
}

export async function previewCodeBlockAgainstActiveEditor(
  code: string,
  excludedPatterns: string[],
  language?: string
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showInformationMessage('Open a file in the editor first to preview a diff.');
    return;
  }
  const relPath = vscode.workspace.asRelativePath(editor.document.uri, false);
  const match = matchExcludedContextFile(relPath, excludedPatterns);
  if (match.excluded) {
    vscode.window.showWarningMessage(
      `WesAI blocked diffing "${relPath}" because it matches excluded pattern (${match.matchedPattern || 'sensitive file'}).`
    );
    return;
  }

  const doc = editor.document;
  const selection = editor.selection;
  const full = doc.getText();
  let proposedFull = code;
  let title = `WesAI Diff: ${relPath}`;

  if (!selection.isEmpty) {
    const startOffset = doc.offsetAt(selection.start);
    const endOffset = doc.offsetAt(selection.end);
    proposedFull = full.slice(0, startOffset) + code + full.slice(endOffset);
    title = `WesAI Diff (Selection): ${relPath}`;
  } else {
    const resolved = resolveSnippetDiffReplacement(full, code, language);
    if (resolved.kind === 'already_present') {
      vscode.window.showInformationMessage(
        `This snippet is already present in "${relPath}".`
      );
      return;
    }
    if (resolved.kind === 'needs_selection') {
      vscode.window.showWarningMessage(
        `Select the lines you want to replace in "${relPath}" before clicking Preview Diff (prevented replacing the whole file).`
      );
      return;
    }
    proposedFull = resolved.proposedFull;
    if (resolved.kind === 'patch') {
      title =
        resolved.startLine === resolved.endLine
          ? `WesAI Diff (L${resolved.startLine}): ${relPath}`
          : `WesAI Diff (L${resolved.startLine}–L${resolved.endLine}): ${relPath}`;
    }
  }

  await previewAndApplyFileEdit({
    targetUri: doc.uri,
    displayPath: relPath,
    proposedContent: proposedFull,
    title,
  });
}

export async function scaffoldManifestIntoWorkspace(
  rawJson: string,
  excludedPatterns: string[],
  defaultTitle?: string
): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    vscode.window.showInformationMessage(
      'Open a folder or workspace in VS Code first to scaffold a React manifest.'
    );
    return;
  }

  const previewPlan = buildManifestScaffoldPlan({ rawJson, title: defaultTitle });
  if (!previewPlan) {
    vscode.window.showWarningMessage(
      'Could not parse a valid WesAI app.manifest.json ({ entry, files: [{ path, content }] }).'
    );
    return;
  }

  const targetFolder = await vscode.window.showInputBox({
    title: 'Scaffold WesAI React Manifest',
    prompt: 'Target subfolder relative to workspace root (leave blank to scaffold at root)',
    value: previewPlan.slug,
  });
  if (targetFolder === undefined) return;

  const plan = buildManifestScaffoldPlan({
    rawJson,
    title: defaultTitle,
    targetFolder: targetFolder.trim(),
  });
  if (!plan) {
    vscode.window.showWarningMessage('Invalid target folder path.');
    return;
  }

  const blocked = plan.files.find(
    (file) => matchExcludedContextFile(file.relativePath, excludedPatterns).excluded
  );
  if (blocked) {
    const rule = matchExcludedContextFile(blocked.relativePath, excludedPatterns).matchedPattern;
    vscode.window.showWarningMessage(
      `Scaffold blocked because "${blocked.relativePath}" matches excluded pattern (${rule || 'sensitive file'}).`
    );
    return;
  }

  let existingCount = 0;
  for (const file of plan.files) {
    const targetUri = vscode.Uri.joinPath(folder.uri, ...file.relativePath.split('/'));
    try {
      await vscode.workspace.fs.stat(targetUri);
      existingCount += 1;
    } catch {
      // File does not exist yet
    }
  }

  const overwriteNote =
    existingCount > 0 ? ` (${existingCount} existing file(s) will be overwritten)` : '';
  const confirm = await vscode.window.showInformationMessage(
    `Scaffold ${plan.files.length} file(s) into "${targetFolder.trim() || folder.name}"${overwriteNote}?`,
    { modal: true },
    'Scaffold Files',
    'Cancel'
  );
  if (confirm !== 'Scaffold Files') return;

  for (const file of plan.files) {
    const targetUri = vscode.Uri.joinPath(folder.uri, ...file.relativePath.split('/'));
    const parentUri = vscode.Uri.file(path.dirname(targetUri.fsPath));
    await vscode.workspace.fs.createDirectory(parentUri);
    await vscode.workspace.fs.writeFile(targetUri, Buffer.from(file.content, 'utf8'));
  }

  const entryUri = vscode.Uri.joinPath(folder.uri, ...plan.entry.split('/'));
  try {
    const entryDoc = await vscode.workspace.openTextDocument(entryUri);
    await vscode.window.showTextDocument(entryDoc, { preview: false });
  } catch {
    // Entry file opening is best-effort
  }

  const hasPackageJson = plan.files.some((f) => path.basename(f.relativePath) === 'package.json');
  if (hasPackageJson) {
    const runChoice = await vscode.window.showInformationMessage(
      `Scaffolded ${plan.files.length} files! Open a terminal to install & run dev server?`,
      'Run npm install && dev',
      'Done'
    );
    if (runChoice === 'Run npm install && dev') {
      const cwd = targetFolder.trim()
        ? path.join(folder.uri.fsPath, ...targetFolder.trim().split('/'))
        : folder.uri.fsPath;
      const terminal = vscode.window.createTerminal({ name: `WesAI: ${plan.slug}`, cwd });
      terminal.show();
      terminal.sendText('npm install && npm run dev', true);
    }
  } else {
    vscode.window.showInformationMessage(`Scaffolded ${plan.files.length} files from manifest.`);
  }
}
