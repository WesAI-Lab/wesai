export const MAX_OPEN_TABS_COUNT = 12;
export const MAX_OPEN_TAB_FILE_CHARS = 40000;
export const MAX_OPEN_TABS_TOTAL_CHARS = 150000;

export interface OpenTabDescriptor {
  uri: string;
  fileName: string;
  languageId: string;
  isDirty: boolean;
  isActiveTab: boolean;
  excludedByFilter?: boolean;
  matchedPattern?: string;
}

export interface OpenTabFilePayload {
  uri: string;
  fileName: string;
  languageId: string;
  startLine: number;
  endLine: number;
  truncated: boolean;
  code: string;
  excludedByFilter?: boolean;
  matchedPattern?: string;
}

export function capOpenTabContent(
  rawText: string,
  remainingBudgetChars: number,
  perFileMaxChars: number = MAX_OPEN_TAB_FILE_CHARS
): { text: string; truncated: boolean } {
  const safeRemaining = Number.isFinite(remainingBudgetChars) ? Math.max(0, Math.floor(remainingBudgetChars)) : 0;
  const safePerFile = Number.isFinite(perFileMaxChars) ? Math.max(0, Math.floor(perFileMaxChars)) : 0;
  const effectiveCap = Math.min(safeRemaining, safePerFile);

  if (effectiveCap <= 0) {
    return { text: '', truncated: rawText.length > 0 };
  }
  if (rawText.length <= effectiveCap) {
    return { text: rawText, truncated: false };
  }
  return {
    text: rawText.slice(0, effectiveCap),
    truncated: true,
  };
}

export function formatOpenTabsPayloadBlock(tabs: OpenTabFilePayload[]): string {
  const safeTabs = tabs.filter((tab) => !tab.excludedByFilter);
  if (safeTabs.length === 0) return '';

  return safeTabs
    .map((tab, idx) => {
      const lang = tab.languageId || 'text';
      const truncSuffix = tab.truncated ? ', truncated' : '';
      return `Open tab file ${idx + 1}/${safeTabs.length} (${tab.fileName}, lines ${tab.startLine}-${tab.endLine}${truncSuffix}):\n\`\`\`${lang}\n${tab.code}\n\`\`\``;
    })
    .join('\n\n');
}

export function formatCombinedContextLabel(
  activeLabel: string | undefined,
  openTabs: OpenTabFilePayload[]
): string | undefined {
  const safeTabs = openTabs.filter((tab) => !tab.excludedByFilter);
  if (activeLabel && safeTabs.length > 0) {
    const noun = safeTabs.length === 1 ? 'tab' : 'tabs';
    return `${activeLabel} (+${safeTabs.length} open ${noun})`;
  }
  if (activeLabel) {
    return activeLabel;
  }
  if (safeTabs.length === 1) {
    const only = safeTabs[0];
    const baseName = only.fileName.split(/[\\/]/).pop() || only.fileName;
    return `${baseName} · ${only.endLine} lines`;
  }
  if (safeTabs.length > 1) {
    const firstBase = safeTabs[0].fileName.split(/[\\/]/).pop() || safeTabs[0].fileName;
    return `${safeTabs.length} open tabs (${firstBase} +${safeTabs.length - 1})`;
  }
  return undefined;
}
