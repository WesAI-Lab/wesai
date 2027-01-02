export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  template: string;
  placeholderLabel: string;
  autoEnableTools?: boolean;
  autopilot?: boolean;
}

export const SLASH_COMMANDS: readonly SlashCommandItem[] = [
  {
    id: 'autopilot',
    label: '/autopilot',
    description: 'Do it all, stage edits in Pending Changes & report',
    template:
      'Autopilot mode: inspect the relevant files, pick the safest recommended approach for any trade-offs without pausing for questions, stage every edit in Pending Changes using replace_in_file/write_file (do not claim saved to disk), check diagnostics if helpful, and finish with a concise report of every staged change.\nTask: ',
    placeholderLabel: 'Task',
    autoEnableTools: true,
    autopilot: true,
  },
  {
    id: 'grill',
    label: '/grill',
    description: 'Grill me with A–D options before coding',
    template: [
      'Grill me before writing any code on this feature/bugfix.',
      'Ask me 4 short, high-signal questions grounded in this repo.',
      'Format each question with 2-4 labeled options (A, B, C, D), mark your pick with (Recommended) (vary the recommended letter across options), and wait for my reply (e.g. 1A 2B 3C) before writing any code.',
      'Goal / context: ',
    ].join('\n'),
    placeholderLabel: 'Goal / context',
    autoEnableTools: true,
  },
  {
    id: 'grillmem',
    label: '/grillmem',
    description: 'Grill me with options before saving a rule to memory',
    template: [
      'Grill me before saving this rule/preference/workflow.',
      'Ask me 3-4 short, high-signal questions grounded in what you already remember.',
      'Format each question with 2-4 labeled options (A, B, C, D), mark your pick with (Recommended) (vary the recommended letter across options), and wait for my reply (e.g. 1A 2B 3C) before saving anything.',
      'Save candidate: ',
    ].join('\n'),
    placeholderLabel: 'Save candidate',
  },
  {
    id: 'fix',
    label: '/fix',
    description: 'Inspect and stage fixes in Pending Changes',
    template:
      'Read the relevant file(s), identify root causes, and stage minimal fixes using replace_in_file so I can review them in Pending Changes.\nTarget / issue: ',
    placeholderLabel: 'Target / issue',
    autoEnableTools: true,
  },
  {
    id: 'review',
    label: '/review',
    description: 'Review git changes for bugs & edge cases',
    template:
      'Check git_status and git_diff, then review my current changes for bugs, edge cases, security issues, and regressions. Focus: ',
    placeholderLabel: 'Focus',
    autoEnableTools: true,
  },
  {
    id: 'explain',
    label: '/explain',
    description: 'Explain the active selection or file',
    template:
      'Explain clearly what this code does, key control flow, assumptions, and any potential pitfalls. Specific question: ',
    placeholderLabel: 'Specific question',
  },
  {
    id: 'refactor',
    label: '/refactor',
    description: 'Propose a cleaner minimal refactor',
    template:
      'Suggest a cleaner, safer refactor while preserving behavior. When Code Tools are on, stage minimal edits with replace_in_file.\nTarget: ',
    placeholderLabel: 'Target',
    autoEnableTools: true,
  },
];

export function matchSlashCommands(rawInput: string): SlashCommandItem[] {
  const match = rawInput.match(/^\/([a-z0-9_-]*)$/i);
  if (!match) return [];
  const query = match[1].toLowerCase();
  if (!query) return [...SLASH_COMMANDS];
  return SLASH_COMMANDS.filter(
    (cmd) =>
      cmd.id.toLowerCase().startsWith(query) ||
      cmd.description.toLowerCase().includes(query)
  );
}

export function expandSlashCommand(rawInput: string): {
  matched: boolean;
  command?: SlashCommandItem;
  text: string;
  autoEnableTools?: boolean;
  autopilot?: boolean;
} {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/^\/([a-z0-9_-]+)(?:\s+([\s\S]*))?$/i);
  if (!match) {
    return { matched: false, text: trimmed };
  }

  const cmdId = match[1].toLowerCase();
  const tail = (match[2] ?? '').trim();
  const command = SLASH_COMMANDS.find((c) => c.id === cmdId);
  if (!command) {
    return { matched: false, text: trimmed };
  }

  const text = tail ? `${command.template}${tail}` : command.template.trimEnd();
  return {
    matched: true,
    command,
    text,
    autoEnableTools: Boolean(command.autoEnableTools),
    autopilot: Boolean(command.autopilot),
  };
}
