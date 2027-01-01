import * as path from 'node:path';
import * as vscode from 'vscode';
import { matchExcludedContextFile } from './contextFilter';
import { buildManifestScaffoldPlan } from './manifestScaffold';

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

  const leftUri = exists
    ? params.targetUri
    : makePreviewUri(params.displayPath, '', 'empty');
  const rightUri = makePreviewUri(params.displayPath, params.proposedContent, 'proposed');
  const diffTitle =
    params.title ||
    (exists ? `WesAI Diff: ${params.displayPath}` : `WesAI New File: ${params.displayPath}`);

  await vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, diffTitle, {
    preview: true,
    preserveFocus: false,
  });

  const action = await vscode.window.showInformationMessage(
    exists
      ? `Apply WesAI changes to "${params.displayPath}"?`
      : `Create new file "${params.displayPath}" from WesAI?`,
    { modal: true },
    exists ? 'Apply Changes' : 'Create File',
    'Reject'
  );

  if (action !== 'Apply Changes' && action !== 'Create File') {
    return { applied: false, reason: 'User rejected the proposed edit.', created: false };
  }

  const parentDir = vscode.Uri.file(path.dirname(params.targetUri.fsPath));
  await vscode.workspace.fs.createDirectory(parentDir);

  if (!exists) {
    const edit = new vscode.WorkspaceEdit();
    edit.createFile(params.targetUri, { ignoreIfExists: true });
    edit.insert(params.targetUri, new vscode.Position(0, 0), params.proposedContent);
    const ok = await vscode.workspace.applyEdit(edit);
    if (!ok) {
      return { applied: false, reason: 'VS Code could not apply file creation.', created: false };
    }
    const doc = await vscode.workspace.openTextDocument(params.targetUri);
    await doc.save();
    await vscode.window.showTextDocument(doc, { preview: false });
    return { applied: true, reason: `Created ${params.displayPath}`, created: true };
  }

  const doc = await vscode.workspace.openTextDocument(params.targetUri);
  const fullRange = new vscode.Range(
    doc.positionAt(0),
    doc.positionAt(doc.getText().length || originalContent.length)
  );
  const edit = new vscode.WorkspaceEdit();
  edit.replace(params.targetUri, fullRange, params.proposedContent);
  const ok = await vscode.workspace.applyEdit(edit);
  if (!ok) {
    return { applied: false, reason: 'VS Code could not apply workspace edit.', created: false };
  }
  await doc.save();
  await vscode.window.showTextDocument(doc, { preview: false });
  return { applied: true, reason: `Updated ${params.displayPath}`, created: false };
}

export async function previewCodeBlockAgainstActiveEditor(
  code: string,
  excludedPatterns: string[]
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
  let proposedFull = code;
  if (!selection.isEmpty) {
    const startOffset = doc.offsetAt(selection.start);
    const endOffset = doc.offsetAt(selection.end);
    const full = doc.getText();
    proposedFull = full.slice(0, startOffset) + code + full.slice(endOffset);
  }

  await previewAndApplyFileEdit({
    targetUri: doc.uri,
    displayPath: relPath,
    proposedContent: proposedFull,
    title: selection.isEmpty
      ? `WesAI Diff: ${relPath}`
      : `WesAI Diff (Selection): ${relPath}`,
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
